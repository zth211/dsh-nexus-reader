# Nexus Mods 读取器

中文 | [English](README.en.md)

通过 Nexus Mods 官方 API 读取 mod 页面，绕过网页端的 Cloudflare 验证，让 DSH 中的 AI 助手直接查询 mod 名称、版本、作者、描述、文件列表和官方预览图。

> 本项目是本地 DSH 插件，不隶属于 Nexus Mods。

## AI 声明

本项目的代码、文档和测试在维护者指导下借助 AI 辅助完成；所有内容均经人工审阅和修改。AI 仅用于开发辅助，不参与插件运行时的数据收集、上传或账号操作。

## 功能

- 支持完整 mod 链接，或游戏域名 + Mod ID
- 返回名称、版本、作者、上传者、分类、状态、点赞数、创建/更新时间、摘要、完整 BBCode 描述
- 可选返回文件列表（文件名、版本、分类、大小、上传时间）
- 可选附加官方主图预览
- 自动把 mod 主页链接放在返回内容开头
- 描述较少或缺少安装说明时，提示评论区可能有安装/使用教程
- 支持常见游戏简称映射，例如 `ff7re` → `finalfantasy7remake`
- API Key 使用 Windows DPAPI 加密保存，插件不会向模型返回 Key

## 环境要求

- DSH（DeepSeek Harness）
- Windows（API Key 加密依赖 Windows DPAPI）
- Nexus Mods 账号及个人 API Key

## 兼容性

本项目面向当前 DSH 的 Web / Desktop profile，通过标准 Cordis bundle 和客户端 slot 工作。不同 DSH 版本之间可能存在接口差异；如果插件无法加载，先确认 DSH 与插件版本是否匹配。

## 安装

1. 通过 DSH 的 **Plugins** 页面安装或启用本插件。
2. 本地开发时，也可以把本目录链接到当前 profile 的 `node_modules`，并在 `dsh.profile.bundles` 中加入对应的包名。
3. 安装或更新后刷新一次 DSH Web 页面；必要时重启 DSH。

## 配置 API Key

1. 登录 Nexus Mods，在账户设置中生成个人 API Key。
2. 在插件详情页的配置区域输入 Key，点击 **加密保存**。
3. 保存后只显示指纹，不显示原文。

API Key 使用 Windows DPAPI（当前用户范围）加密后保存在 DSH 主目录的插件数据文件中，只保存密文；不会写入 `cordis.patch.yml`、工作区文件或任何日志，也不会返回给模型。

## 使用

工具名：`nexus_mod`

完整链接：

```json
{ "url": "https://www.nexusmods.com/<game>/mods/<modId>" }
```

游戏域名 + Mod ID：

```json
{ "game": "<game-domain>", "modId": 123, "includeFiles": true }
```

| 参数 | 说明 |
|---|---|
| `url` | 完整 mod 页面链接，格式为 `https://www.nexusmods.com/<game>/mods/<modId>` |
| `game` | Nexus 游戏域名，例如 `finalfantasy7remake`、`finalfantasy7rebirth`、`skyrimspecialedition` |
| `modId` | 数字 Mod ID，即 URL 中 `/mods/` 后面的数字 |
| `includeFiles` | 是否返回文件列表，默认 `false` |
| `includeDescription` | 是否返回完整 BBCode 描述，默认 `true` |
| `includePreview` | 是否允许附加预览图，默认 `true`；实际是否输出还取决于插件设置 |

常见游戏简称会自动映射，例如：

- `ff7re` / `ff7 remake` / `最终幻想7重制版` → `finalfantasy7remake`
- `ff7 rebirth` → `finalfantasy7rebirth`
- `skyrim se` → `skyrimspecialedition`

## 预览图

预览图由插件设置页的 **「预览图」** 开关控制，默认关闭。

- 开启后只附加一张官方主图（`picture_url`）
- Nexus 官方 API 没有 mod 图集接口，因此无法输出多张预览图
- 预览图会增加模型上下文和网络流量
- 单次调用可用 `includePreview=false` 跳过预览
- 工具结果同时包含本地 Markdown 引用，便于在最终回复中直接展示图片

## 安全与隐私

- 插件本身不包含任何账号、密钥或个人信息
- API Key 只保存为 DPAPI 密文，页面和模型都看不到原文
- 插件不会把 Key 写入配置文件、工作区或日志
- 预览图仅从 Nexus 官方图片地址下载

## 限制

- 需要 Nexus Mods 账号及个人 API Key；API 有速率限制，连续大量请求会返回 HTTP 429
- 只读取公开的 mod 元数据、文件列表和官方主图，不下载 mod 文件，不访问评论区或图片画廊
- 官方 API 只提供一张 mod 主图，没有图集接口
- 加密存储依赖 Windows DPAPI；如果运行环境不支持，插件会拒绝保存 Key，而不是退回明文保存
- 已删除、隐藏或未发布的 mod 会返回不可用状态

## 许可

本项目采用 [MIT 许可证](LICENSE)。

## 开发

- 仓库：<https://github.com/zth211/dsh-nexus-reader>
- 版本：`1.3.0`
- 主要文件：
  - `index.js`：Host 端工具、API Key 存储和 Nexus API 调用
  - `client.js`：插件设置页和 `nexus_mod` 工具视图
  - `cordis.patch.yml`：DSH 插件入口
  - `locale/`：插件页面文案

修改后同步：

```powershell
git add .
git commit -m "描述本次修改"
git push
```
