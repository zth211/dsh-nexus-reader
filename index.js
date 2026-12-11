import { execFile } from 'node:child_process'
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const name = 'nexus-reader'
export const inject = ['tools', 'webServer', 'attachments']

const API_BASE = 'https://api.nexusmods.com/v1'
const REQUEST_TIMEOUT_MS = 20000
const MAX_BODY_BYTES = 16384

const routeToken = randomBytes(32).toString('hex')

function storageFile() {
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  return join(home, '.dsh-nexus-reader', 'credential.json')
}

function fingerprintOf(key) {
  return createHash('sha256').update(key).digest('hex').slice(0, 12)
}

async function readStore() {
  try {
    const text = await readFile(storageFile(), 'utf8')
    const data = JSON.parse(text)
    if (data === null || typeof data !== 'object' || data.version !== 1 || typeof data.ciphertext !== 'string') {
      throw new Error('Nexus reader credential file is invalid')
    }
    return data
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined
    throw error
  }
}

async function writeStore(payload) {
  const file = storageFile()
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const temp = `${file}.${process.pid}.tmp`
  await writeFile(temp, JSON.stringify(payload), { mode: 0o600 })
  await rename(temp, file)
}

async function clearStore() {
  for (const file of [storageFile(), localKeyFile()]) {
    try {
      await unlink(file)
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error
    }
  }
}

function settingsFile() {
  return join(dirname(storageFile()), 'settings.json')
}

async function readSettings() {
  try {
    const text = await readFile(settingsFile(), 'utf8')
    const data = JSON.parse(text)
    return {
      previewEnabled: data?.previewEnabled === true,
      forceSimpleEncryption: data?.forceSimpleEncryption === true,
    }
  } catch (error) {
    if (error?.code === 'ENOENT') return { previewEnabled: false, forceSimpleEncryption: false }
    throw error
  }
}

async function writeSettings(next) {
  const file = settingsFile()
  await mkdir(dirname(file), { recursive: true, mode: 0o700 })
  const temp = `${file}.${process.pid}.tmp`
  const payload = {
    version: 3,
    previewEnabled: next.previewEnabled === true,
    forceSimpleEncryption: next.forceSimpleEncryption === true,
  }
  await writeFile(temp, JSON.stringify(payload), { mode: 0o600 })
  await rename(temp, file)
}

function localKeyFile() {
  return join(dirname(storageFile()), 'local.key')
}

function runCommand(file, args, input) {
  return new Promise((resolve, reject) => {
    const child = execFile(file, args, {
      windowsHide: true,
      maxBuffer: 1024 * 1024,
      timeout: 15000,
    }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(String(stderr ?? '').trim() || error.message))
        return
      }
      resolve(stdout.trim())
    })
    child.stdin.end(input ?? '', 'utf8')
  })
}

const POWERSHELL_ARGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command']

const PROTECT_SCRIPT = `
Add-Type -AssemblyName System.Security
$plain = [Console]::In.ReadToEnd()
$bytes = [Text.Encoding]::UTF8.GetBytes($plain)
$protected = [Security.Cryptography.ProtectedData]::Protect($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
[Convert]::ToBase64String($protected)
`

const UNPROTECT_SCRIPT = `
Add-Type -AssemblyName System.Security
$b64 = [Console]::In.ReadToEnd()
$bytes = [Convert]::FromBase64String($b64)
$plain = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
[Text.Encoding]::UTF8.GetString($plain)
`

async function readLocalKey() {
  try {
    const raw = await readFile(localKeyFile())
    if (raw.length !== 32) throw new Error('本机密钥文件长度异常，请删除后重新保存 API Key')
    return raw
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
    const key = randomBytes(32)
    const file = localKeyFile()
    await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    const temp = `${file}.${process.pid}.tmp`
    await writeFile(temp, key, { mode: 0o600 })
    await rename(temp, file)
    return key
  }
}

function aesGcmEncrypt(key, text) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
}

function aesGcmDecrypt(key, payload) {
  const raw = Buffer.from(payload, 'base64')
  if (raw.length < 29) throw new Error('密文长度异常，无法解密')
  const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
  decipher.setAuthTag(raw.subarray(12, 28))
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
}

const BACKENDS = {
  'windows-dpapi': {
    label: 'Windows DPAPI（当前用户）',
    strong: true,
    simple: false,
    platform: 'win32',
    async probe() {
      try {
        const sealed = await runCommand('powershell.exe', [...POWERSHELL_ARGS, PROTECT_SCRIPT], 'dsh-nexus-reader-probe')
        const opened = await runCommand('powershell.exe', [...POWERSHELL_ARGS, UNPROTECT_SCRIPT], sealed)
        return opened === 'dsh-nexus-reader-probe'
      } catch {
        return false
      }
    },
    encrypt(text) {
      return runCommand('powershell.exe', [...POWERSHELL_ARGS, PROTECT_SCRIPT], text)
    },
    decrypt(payload) {
      return runCommand('powershell.exe', [...POWERSHELL_ARGS, UNPROTECT_SCRIPT], payload)
    },
  },
  'aes-gcm-local-key': {
    label: 'AES-256-GCM（本机密钥文件）',
    strong: false,
    simple: true,
    platform: '*',
    async probe() {
      return true
    },
    async encrypt(text) {
      return aesGcmEncrypt(await readLocalKey(), text)
    },
    async decrypt(payload) {
      return aesGcmDecrypt(await readLocalKey(), payload)
    },
  },
}

const BACKEND_ORDER = ['windows-dpapi', 'aes-gcm-local-key']

const probeCache = new Map()

async function backendAvailable(id) {
  const backend = BACKENDS[id]
  if (backend === undefined) return false
  if (probeCache.has(id)) return probeCache.get(id)
  let ok = false
  if (backend.platform === '*' || backend.platform === process.platform) {
    try {
      ok = await backend.probe()
    } catch {
      ok = false
    }
  }
  probeCache.set(id, ok)
  return ok
}

async function availableBackends() {
  const list = []
  for (const id of BACKEND_ORDER) {
    if (await backendAvailable(id)) {
      const backend = BACKENDS[id]
      list.push({ id, label: backend.label, strong: backend.strong, simple: backend.simple })
    }
  }
  return list
}

async function chooseBackend(settings) {
  if (settings.forceSimpleEncryption === true) {
    return (await backendAvailable('aes-gcm-local-key')) ? 'aes-gcm-local-key' : undefined
  }
  for (const id of BACKEND_ORDER) {
    if (BACKENDS[id].simple) continue
    if (await backendAvailable(id)) return id
  }
  return undefined
}

async function describeStore(ctx) {
  const data = await readStore()
  let clientRegistry = false
  let clientModule = null
  let clientPath = ''
  try {
    const registry = ctx.get('clientModules')
    if (registry !== undefined) {
      clientRegistry = true
      clientModule = registry.graph?.()?.entries?.find?.(entry => entry.id === 'dsh-nexus-reader') ?? null
      clientPath = registry.clientPath?.('dsh-nexus-reader') ?? ''
    }
  } catch {
    // The client module registry is optional in non-Web compositions.
  }
  const settings = await readSettings()
  const chosen = await chooseBackend(settings)
  const storedFormat = data === undefined ? '' : (asString(data.format) || 'windows-dpapi')
  return {
    configured: data !== undefined,
    fingerprint: data?.fingerprint ?? '',
    encryptionAvailable: chosen !== undefined,
    encryptionMethod: storedFormat,
    encryptionLabel: storedFormat === '' ? '' : (BACKENDS[storedFormat]?.label ?? storedFormat),
    nextEncryptionMethod: chosen ?? '',
    forceSimpleEncryption: settings.forceSimpleEncryption === true,
    availableBackends: await availableBackends(),
    clientRegistry,
    clientModule,
    clientPath,
  }
}

async function encryptKey(key) {
  const settings = await readSettings()
  const backendId = await chooseBackend(settings)
  if (backendId === undefined) {
    throw new Error('当前环境没有可用的加密方式，无法保存 API Key。请开启「强制简单加密」后重试。')
  }
  const backend = BACKENDS[backendId]
  const ciphertext = await backend.encrypt(key)
  await writeStore({
    version: 1,
    format: backendId,
    ciphertext,
    fingerprint: fingerprintOf(key),
  })
  return backendId
}

async function decryptKey() {
  const data = await readStore()
  if (data === undefined) {
    throw new Error('Nexus API Key 尚未配置。请在 Plugins → Nexus Mods reader 的配置页填写并加密保存。')
  }
  const format = asString(data.format) || 'windows-dpapi'
  const backend = BACKENDS[format]
  if (backend === undefined) {
    throw new Error(`无法读取已保存的 API Key：不认识的加密格式「${format}」。请重新填写并保存一次。`)
  }
  if (!(await backendAvailable(format))) {
    throw new Error(`无法读取已保存的 API Key：当前环境不支持「${backend.label}」。请重新填写并保存一次。`)
  }
  return backend.decrypt(data.ciphertext)
}

function asString(value) {
  return typeof value === 'string' ? value : ''
}

function asNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function textBlock(text) {
  return [{ type: 'text', text }]
}

const GAME_ALIASES = new Map([
  ['ff7re', 'finalfantasy7remake'],
  ['ff7r', 'finalfantasy7remake'],
  ['ff7', 'finalfantasy7remake'],
  ['ff7remake', 'finalfantasy7remake'],
  ['ff7 remake', 'finalfantasy7remake'],
  ['final fantasy vii remake', 'finalfantasy7remake'],
  ['最终幻想7重制版', 'finalfantasy7remake'],
  ['最终幻想7', 'finalfantasy7remake'],
  ['ff7rebirth', 'finalfantasy7rebirth'],
  ['ff7 rebirth', 'finalfantasy7rebirth'],
  ['最终幻想7重生', 'finalfantasy7rebirth'],
  ['skyrim se', 'skyrimspecialedition'],
  ['skyrimse', 'skyrimspecialedition'],
  ['skyrim special edition', 'skyrimspecialedition'],
  ['上古卷轴5', 'skyrimspecialedition'],
  ['上古卷轴5特别版', 'skyrimspecialedition'],
  ['cyberpunk', 'cyberpunk2077'],
  ['cyberpunk 2077', 'cyberpunk2077'],
  ['赛博朋克2077', 'cyberpunk2077'],
])

function normalizeGame(value) {
  const raw = value.trim()
  const key = raw.toLowerCase().replace(/\s+/g, ' ')
  return GAME_ALIASES.get(key) ?? raw
}

function parseTarget(args) {
  if (typeof args.url === 'string' && args.url.trim() !== '') {
    const match = args.url.trim().match(/nexusmods\.com\/([^/?#]+)\/mods\/(\d+)/i)
    if (match === null) {
      throw new Error('url must be a full Nexus Mods mod page URL in the form https://www.nexusmods.com/<game>/mods/<modId>')
    }
    const game = match[1]
    const modId = Number(match[2])
    return { game, modId, url: `https://www.nexusmods.com/${game}/mods/${modId}` }
  }
  if (typeof args.game === 'string' && args.game.trim() !== '' && Number.isInteger(args.modId)) {
    const game = normalizeGame(args.game)
    return { game, modId: args.modId, url: `https://www.nexusmods.com/${game}/mods/${args.modId}` }
  }
  throw new Error('provide a mod page url, or game together with modId')
}

async function requestJson(url, apiKey, signal) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('Nexus API request timed out')), REQUEST_TIMEOUT_MS)
  const abort = () => controller.abort(new Error('Nexus API request aborted'))
  if (signal !== undefined) {
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
  }
  try {
    const response = await fetch(url, {
      headers: {
        apikey: apiKey,
        'Application-Name': 'DSH Nexus Reader',
        'Application-Version': '1.0.0',
        'Protocol-Version': '1.0',
        'User-Agent': 'DSH-NexusReader/1.0.0',
        Accept: 'application/json',
      },
      signal: controller.signal,
    })
    if (!response.ok) {
      if (response.status === 401) {
        throw new Error('Nexus API rejected the API key (HTTP 401). Replace it in the plugin configuration page, then retry.')
      }
      if (response.status === 403) {
        throw new Error('Nexus 上查不到该 mod（HTTP 403），通常是被作者删除、隐藏或限制访问。请直接把这条结果告诉用户，不要继续推测或改用其他方式查找。')
      }
      if (response.status === 404) {
        throw new Error('Nexus 上不存在该 mod（HTTP 404），请确认游戏域名和 mod 编号。请直接把这条结果告诉用户，不要继续推测或改用其他方式查找。')
      }
      if (response.status === 429) {
        throw new Error('Nexus API rate limit reached (HTTP 429). Wait a little and retry.')
      }
      throw new Error(`Nexus API request failed with HTTP ${response.status}.`)
    }
    return await response.json()
  } finally {
    clearTimeout(timer)
    if (signal !== undefined) signal.removeEventListener('abort', abort)
  }
}

function sendJson(res, status, body) {
  const data = Buffer.from(JSON.stringify(body))
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': data.length,
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, x-nexus-reader-token',
  })
  res.end(data)
}

function authorized(req, allowedOrigin) {
  const provided = req.headers['x-nexus-reader-token']
  if (typeof provided === 'string') {
    const left = Buffer.from(provided)
    const right = Buffer.from(routeToken)
    if (left.length === right.length && timingSafeEqual(left, right)) return true
  }
  if (typeof allowedOrigin !== 'string' || allowedOrigin === '') return false
  const origin = req.headers.origin
  if (typeof origin === 'string' && origin === allowedOrigin) return true
  const referer = req.headers.referer
  return typeof referer === 'string' && referer.startsWith(`${allowedOrigin}/`)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', chunk => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'))
      } catch {
        reject(new Error('invalid JSON body'))
      }
    })
    req.on('error', reject)
  })
}

const modTool = {
  name: 'nexus_mod',
  description: 'Read a Nexus Mods mod page through the official Nexus API. Use this tool whenever the user asks to search, find, inspect, or test a Nexus Mods ("N网"/"Nexus") mod for any game, gives a Nexus Mods link (any URL in the form https://www.nexusmods.com/<game>/mods/<modId>), or mentions a game with a mod number/id (for example 「搜索 n 网某游戏的 mod 标号」). Always prefer this tool over web_fetch or web search for any nexusmods.com content; it bypasses the Cloudflare challenge that blocks those tools. Accepts a full mod page URL, or a game domain plus numeric modId. Map common abbreviations to Nexus game domains, for example ff7re / ff7 remake / 最终幻想7重制版 → finalfantasy7remake, ff7 rebirth → finalfantasy7rebirth, skyrim se → skyrimspecialedition, cyberpunk → cyberpunk2077. Returns the mod name, version, author, summary, BBCode description, timestamps, endorsement count, and optionally the file list. Always put the mod page link at the beginning of the response and remind the user that the comments section on the mod page may contain installation or usage tips, especially when the description is short or lacks installation instructions; do not construct a separate comments URL. The personal API key is configured by the user in the Plugins page and stored encrypted; this tool never asks for or returns the key. 当用户要求搜索或查询 N 网（Nexus Mods）上某游戏的 mod、给出 Nexus Mods 链接、或说「mod 标号/编号」时，优先使用本工具，不要用 web_fetch 或搜索。每次返回都把 mod 主页链接放在开头，并提醒用户评论区可能有安装/使用教程（尤其是描述较少或缺少安装说明时）；不要专门构造评论区链接。Preview image output follows the plugin setting "预览图" (default off); when enabled, the official main picture is attached as one preview and adds model context size and network traffic. Set includePreview=false to skip it for one call. If the mod does not exist, was removed, hidden, or is otherwise unavailable, the tool returns a short unavailable error: report that result to the user in one sentence and stop. Do not retry with other ids, do not fall back to web search or web_fetch, do not speculate about why it is missing, and do not keep reasoning about it. 如果 mod 不存在、已下架或被隐藏，工具会返回一句不可用的说明：直接用一句话把结果告诉用户即可，不要换编号重试，不要改用网页搜索或抓取，不要猜测原因，也不要继续分析。 预览图由插件设置「预览图」控制，默认关闭；开启后只附加一张官方主图，会增加模型上下文和网络流量，单次调用可设 includePreview=false 跳过。 When the result includes a preview, the final reply must include it using the Markdown image line returned in the result (the `预览图 Markdown` line) so the user sees the image in the answer text, not only in the tool card.',
  parameters: {
    type: 'object',
    properties: {
      url: {
        type: 'string',
        description: 'Full Nexus Mods mod page URL in the form https://www.nexusmods.com/<game>/mods/<modId>. Use instead of game and modId.',
      },
      game: {
        type: 'string',
        description: 'Nexus game domain, the first path segment of a mod URL. Examples: finalfantasy7remake (FF7RE / FF7 Remake / 最终幻想7重制版), finalfantasy7rebirth (FF7 Rebirth), skyrimspecialedition (Skyrim SE), cyberpunk2077. Pair with modId.',
      },
      modId: {
        type: 'integer',
        description: 'Numeric mod id: the number after /mods/ in a Nexus URL, or the mod number/标号 the user gives. Pair with game.',
      },
      includeFiles: {
        type: 'boolean',
        default: false,
        description: 'Also read the file list (file names, versions, categories, sizes, upload times).',
      },
      includeDescription: {
        type: 'boolean',
        default: true,
        description: 'Include the full mod description in BBCode. Set false for metadata only.',
      },
      includePreview: {
        type: 'boolean',
        default: true,
        description: 'Attach the mod preview image when the plugin setting "预览图" is on (default off). Set false to skip it for this call. Enabling the preview adds model context size and network traffic.',
      },
    },
    additionalProperties: false,
  },
  output: {
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        mod: {
          type: 'object',
          additionalProperties: false,
          properties: {
            id: { type: 'integer' },
            name: { type: 'string' },
            version: { type: 'string' },
            author: { type: 'string' },
            uploadedBy: { type: 'string' },
            game: { type: 'string' },
            categoryId: { type: 'integer' },
            status: { type: 'string' },
            available: { type: 'boolean' },
            adultContent: { type: 'boolean' },
            endorsementCount: { type: 'integer' },
            createdAt: { type: 'string' },
            updatedAt: { type: 'string' },
            summary: { type: 'string' },
            description: { type: 'string' },
            pictureUrl: { type: 'string' },
            url: { type: 'string' },
          },
          required: ['id', 'name', 'version', 'author', 'uploadedBy', 'game', 'categoryId', 'status', 'available', 'adultContent', 'endorsementCount', 'createdAt', 'updatedAt', 'summary', 'description', 'pictureUrl', 'url'],
        },
        files: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              id: { type: 'integer' },
              name: { type: 'string' },
              version: { type: 'string' },
              category: { type: 'string' },
              sizeKb: { type: 'number' },
              uploadedTime: { type: 'string' },
            },
            required: ['id', 'name', 'version', 'category', 'sizeKb', 'uploadedTime'],
          },
        },
        preview: {
          type: 'object',
          additionalProperties: false,
          properties: {
            attachmentId: { type: 'string' },
            mediaType: { type: 'string' },
            bytes: { type: 'integer' },
            width: { type: 'integer' },
            height: { type: 'integer' },
            name: { type: 'string' },
            hostPath: { type: 'string' },
          },
          required: ['attachmentId', 'mediaType', 'bytes', 'width', 'height'],
        },
      },
      required: ['mod'],
    },
    render(_args, value) {
      const blocks = textBlock(renderMod(value))
      if (value.preview !== undefined) {
        blocks.push({
          type: 'image',
          attachment: {
            attachmentId: value.preview.attachmentId,
            mediaType: value.preview.mediaType,
            bytes: value.preview.bytes,
            width: value.preview.width,
            height: value.preview.height,
            ...(value.preview.name === undefined ? {} : { name: value.preview.name }),
          },
        })
      }
      return blocks
    },
  },
  timeoutMs: 60000,
}

function renderMod(value) {
  const mod = value.mod
  const lines = [
    `链接: ${mod.url}`,
    `提示: mod 主页的评论区可能有安装/使用教程（尤其描述较少或缺少安装说明时）。`,
    `Nexus Mod: ${mod.name}`,
    `版本: ${mod.version}    作者: ${mod.author}    上传者: ${mod.uploadedBy}`,
    `游戏: ${mod.game}    Mod ID: ${mod.id}    分类 ID: ${mod.categoryId}`,
    `状态: ${mod.status}    可用: ${mod.available}    成人内容: ${mod.adultContent}`,
    `点赞: ${mod.endorsementCount}    创建: ${mod.createdAt}    更新: ${mod.updatedAt}`,
    `摘要: ${mod.summary}`,
  ]
  if (value.preview !== undefined) {
    lines.push(`预览图: 已附加（${value.preview.width}x${value.preview.height}, ${(value.preview.bytes / 1024).toFixed(1)} KB）`)
    if (value.preview.hostPath !== undefined) {
      lines.push('预览图 Markdown（请在最终回复中原样引用）:', `![预览图](<${value.preview.hostPath.replaceAll('\\', '/')}>)`)
    }
  }
  if (mod.description.trim() !== '') {
    lines.push('', '--- 描述（BBCode 原文）---', mod.description)
  }
  if (value.files !== undefined) {
    lines.push('', `--- 文件列表（${value.files.length}）---`)
    for (const file of value.files) {
      lines.push(`[${file.id}] ${file.name}  v${file.version}  ${file.category}  ${(file.sizeKb / 1024).toFixed(1)} MB  上传: ${file.uploadedTime}`)
    }
  }
  return lines.join('\n')
}

async function loadPreview(ctx, mod, exec) {
  if (ctx.attachments === undefined) return undefined
  const url = asString(mod.picture_url)
  if (url === '') return undefined
  try {
    const response = await fetch(url, { signal: exec.signal })
    if (!response.ok) return undefined
    const mediaType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mediaType)) return undefined
    const data = Buffer.from(await response.arrayBuffer())
    if (data.byteLength > ctx.attachments.imageLimits.maxImageBytes) return undefined
    const ref = await ctx.attachments.saveImage({ data, mediaType, name: `nexus-mod-${asNumber(mod.mod_id)}` })
    let hostPath
    try {
      hostPath = ctx.attachments.imageHostPath(ref)
    } catch {
      hostPath = undefined
    }
    return { ...ref, hostPath }
  } catch {
    return undefined
  }
}

async function executeMod(args, exec, ctx) {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) {
    throw new Error('invalid arguments: expected an object')
  }
  const target = parseTarget(args)
  const apiKey = await decryptKey()
  const mod = await requestJson(`${API_BASE}/games/${encodeURIComponent(target.game)}/mods/${target.modId}.json`, apiKey, exec.signal)
  const modStatus = asString(mod.status).toLowerCase()
  if (mod.available === false || modStatus === 'removed') {
    throw new Error(`Nexus 上查不到 ${target.game}/${target.modId}：该 mod 已不可用（状态: ${asString(mod.status) || 'unavailable'}，可能已被作者删除或隐藏）。请直接把这条结果告诉用户，不要继续推测或改用其他方式查找。`)
  }
  const result = {
    mod: {
      id: asNumber(mod.mod_id),
      name: asString(mod.name),
      version: asString(mod.version),
      author: asString(mod.author),
      uploadedBy: asString(mod.uploaded_by),
      game: asString(mod.domain_name) || target.game,
      categoryId: asNumber(mod.category_id),
      status: asString(mod.status),
      available: mod.available === true,
      adultContent: mod.contains_adult_content === true,
      endorsementCount: asNumber(mod.endorsement_count),
      createdAt: asString(mod.created_time),
      updatedAt: asString(mod.updated_time),
      summary: asString(mod.summary),
      description: args.includeDescription === false ? '' : asString(mod.description),
      pictureUrl: asString(mod.picture_url),
      url: target.url,
    },
  }
  if (args.includeFiles === true) {
    const listing = await requestJson(`${API_BASE}/games/${encodeURIComponent(target.game)}/mods/${target.modId}/files.json`, apiKey, exec.signal)
    result.files = Array.isArray(listing?.files)
      ? listing.files.map(file => ({
          id: asNumber(file.file_id),
          name: asString(file.name),
          version: asString(file.version),
          category: asString(file.category_name),
          sizeKb: asNumber(file.size_kb),
          uploadedTime: asString(file.uploaded_time),
        }))
      : []
  }
  if (args.includePreview !== false) {
    let previewEnabled = false
    try {
      previewEnabled = (await readSettings()).previewEnabled
    } catch {
      previewEnabled = false
    }
    if (previewEnabled) {
      const preview = await loadPreview(ctx, mod, exec)
      if (preview !== undefined) {
        result.preview = {
          attachmentId: String(preview.attachmentId),
          mediaType: preview.mediaType,
          bytes: preview.bytes,
          width: preview.width,
          height: preview.height,
          ...(preview.name === undefined ? {} : { name: preview.name }),
          ...(preview.hostPath === undefined ? {} : { hostPath: preview.hostPath }),
        }
      }
    }
  }
  return result
}

export async function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/api/nexus-reader/status',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendJson(res, 204, {})
        return
      }
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'method not allowed' })
        return
      }
      try {
        sendJson(res, 200, await describeStore(ctx))
      } catch (error) {
        sendJson(res, 500, { error: String(error?.message ?? error) })
      }
    },
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/api/nexus-reader/settings',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendJson(res, 204, {})
        return
      }
      if (!authorized(req, ctx.webServer.getOrigin())) {
        sendJson(res, 403, { error: 'forbidden' })
        return
      }
      try {
        if (req.method === 'GET') {
          sendJson(res, 200, await readSettings())
          return
        }
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'method not allowed' })
          return
        }
        const body = await readBody(req)
        const current = await readSettings()
        const next = {
          previewEnabled: current.previewEnabled,
          forceSimpleEncryption: current.forceSimpleEncryption,
        }
        if (body?.previewEnabled !== undefined) {
          if (typeof body.previewEnabled !== 'boolean') {
            sendJson(res, 400, { error: 'previewEnabled must be a boolean' })
            return
          }
          next.previewEnabled = body.previewEnabled
        }
        if (body?.forceSimpleEncryption !== undefined) {
          if (typeof body.forceSimpleEncryption !== 'boolean') {
            sendJson(res, 400, { error: 'forceSimpleEncryption must be a boolean' })
            return
          }
          next.forceSimpleEncryption = body.forceSimpleEncryption
        }
        await writeSettings(next)
        sendJson(res, 200, next)
      } catch (error) {
        sendJson(res, 500, { error: String(error?.message ?? error) })
      }
    },
  }))

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/api/nexus-reader/key',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        sendJson(res, 204, {})
        return
      }
      if (!authorized(req, ctx.webServer.getOrigin())) {
        sendJson(res, 403, { error: 'forbidden' })
        return
      }
      try {
        if (req.method === 'GET') {
          sendJson(res, 200, await describeStore(ctx))
          return
        }
        if (req.method === 'DELETE') {
          await clearStore()
          sendJson(res, 200, { configured: false })
          return
        }
        if (req.method !== 'POST') {
          sendJson(res, 405, { error: 'method not allowed' })
          return
        }
        const body = await readBody(req)
        const apiKey = asString(body?.apiKey).trim()
        if (apiKey === '') {
          sendJson(res, 400, { error: 'API Key 不能为空' })
          return
        }
        if (apiKey.length > 512) {
          sendJson(res, 400, { error: 'API Key 过长' })
          return
        }
        await encryptKey(apiKey)
        sendJson(res, 200, await describeStore(ctx))
      } catch (error) {
        sendJson(res, 500, { error: String(error?.message ?? error) })
      }
    },
  }))

  ctx.on('webserver/index-inject', table => {
    table.push({
      kind: 'global',
      name: '__NEXUS_READER_CONFIG__',
      value: { base: ctx.webServer.getOrigin(), token: routeToken },
    })
  })

  ctx.tools.register({
    ...modTool,
    execute: (args, exec) => executeMod(args, exec, ctx),
  })
}
