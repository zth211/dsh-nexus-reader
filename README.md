# Nexus Mods 读取器 v2.0.3

中文 | [English](README.en.md)

通过 Nexus Mods 官方 API 查询 mod 信息，不受网页端 Cloudflare 验证影响，让 DSH 中的 AI 助手直接读取 mod 的名称、版本、作者、描述、文件列表和官方预览图。

> **只能查询，不能下载。** 本插件只读取 mod 的公开信息，不会下载 mod 文件，也不能替代 Nexus Mods 客户端或 Vortex 等管理工具。
>
> **首次安装后必须重启 DSH。** 只刷新页面不够，API Key 和「预览图」开关要等重启后才生效。
>
> 本项目是第三方 DSH 插件，不隶属于 Nexus Mods。

## AI 声明

本项目的代码、文档和测试在维护者指导下借助 AI 辅助完成；所有内容均经人工审阅和修改。AI 仅用于开发辅助，不参与插件运行时的数据收集、上传或账号操作。

## 环境要求

- DSH（DeepSeek Harness）
- Nexus Mods 账号及个人 API Key
- Windows / macOS / Linux 均可运行；加密方式见下方「配置 API Key」

> **兼容性说明**：本项目只在 **Windows 11** 上做过完整测试。macOS 和 Linux 的代码路径已实现，但没有在真机上验证过，请自行测试后再用于重要场景。遇到问题欢迎提 issue。

## 安装

**方式一：DSH 插件页面（推荐）**

打开 DSH 的 **设置 → 插件 → 添加插件**，输入下面任意一项：

```text
dsh-nexus-reader
```

```text
https://github.com/zth211/dsh-nexus-reader
```

包名走 npm，仓库地址走 GitHub。点安装，装完重启 DSH。

**方式二：命令行**

```bash
dsh plugin --profile desktop add dsh-nexus-reader
```

`--profile` 按你实际用的写，桌面端一般是 `desktop`。装完到插件页面确认它已启用。

**方式三：网络不通时用 tarball**

npm 抽风、或者想固定某一次代码快照时，可以绕过 registry 直连 GitHub：

```bash
dsh plugin --profile desktop add https://codeload.github.com/zth211/dsh-nexus-reader/tar.gz/refs/heads/main
```

**方式四：交给 AI 助手**

把仓库地址发给 DSH 里的助手，说「帮我装这个插件」，它会读仓库里的说明自己完成安装。

**装完必须重启 DSH。** 不重启的话，API Key 填了不生效，「预览图」开关也点不动。

**更新插件**：在 DSH 插件页面点「刷新」检查更新，有新版直接点更新，装完重启一次。

> 插件更新或热重载后，已经打开的 DSH 页面需要刷新一次。鉴权 token 会在插件重新加载时更新，旧页面持有的旧 token 会被拒绝。

## 配置 API Key

1. 打开 <https://www.nexusmods.com/settings/api-keys> 生成个人 API Key。
2. 在插件详情页的配置区域输入 Key，点击 **加密保存**（首次安装需先重启 DSH）。
3. 保存后只显示指纹，不显示原文。

API Key 加密后保存在 DSH 主目录的插件数据文件中，只存密文；不会写入配置文件、工作区或日志，也不会返回给模型。

加密方式：

| 平台 | 默认加密 | 说明 |
|---|---|---|
| Windows | Windows DPAPI（当前用户） | 系统级加密，密钥由 Windows 托管 |
| macOS / Linux | 无 | 当前版本未接入该平台的系统加密，需开启「强制简单加密」才能保存 Key |

**关于「强制简单加密」**：默认关闭。开启后一律用本机密钥文件做 AES-256-GCM 加密。当前版本只接入了 Windows DPAPI，macOS 和 Linux 需要开启这个开关才能保存 Key。

简单加密的密钥文件和密文存放在同一台机器的用户目录下。

## 使用

工具名：`nexus_mod`，接受完整链接或游戏域名 + Mod ID。

```json
{ "url": "https://www.nexusmods.com/<game>/mods/<modId>" }
```

```json
{ "game": "<game-domain>", "modId": 123 }
```

| 参数 | 说明 |
|---|---|
| `url` | 完整 mod 页面链接 |
| `game` | Nexus 游戏域名，如 `skyrimspecialedition`、`finalfantasy7remake` |
| `modId` | `/mods/` 后面的数字 |
| `includeFiles` | 是否返回文件列表，默认 `false` |
| `includeDescription` | 是否返回完整 BBCode 描述，默认 `true` |
| `includePreview` | 是否允许附加预览图，默认 `true`；还取决于插件设置 |

游戏名由 AI 自行转换成 Nexus 域名后再查询，例如 `ff7re` → `finalfantasy7remake`、`skyrim se` → `skyrimspecialedition`。插件本身不做简称映射，传错会返回 404。

## 功能

- 返回名称、版本、作者、上传者、分类、状态、点赞数、创建/更新时间、摘要和完整描述
- 可选返回文件列表（文件名、版本、分类、大小、上传时间）
- 可选附加官方主图预览，由设置页的 **「预览图」** 开关控制，默认关闭
- 自动把 mod 主页链接放在返回内容开头
- 描述较少或缺少安装说明时，提示评论区可能有安装/使用教程
- API Key 加密保存，支持多种加密后端，不会返回给模型

## 限制

- **只能查询，不能下载 mod 文件**，也不访问评论区或图片画廊
- 官方 API 只提供一张 mod 主图，没有图集接口
- API 有速率限制，连续大量请求会返回 HTTP 429
- 加密方式见「配置 API Key」一节；macOS 和 Linux 需开启「强制简单加密」才能保存 Key
- 只在 Windows 11 上完整测试过，macOS / Linux 未经实测
- 已删除、隐藏或未发布的 mod 会返回不可用状态

## 安全与隐私

- 插件本身不包含任何账号、密钥或个人信息
- API Key 只保存为密文，页面和模型都看不到原文
- 预览图仅从 Nexus 官方图片地址下载

## 数据位置与卸载清理

插件只在一个位置写数据，不会散落到其他地方：

```text
<DSH 主目录>/.dsh-nexus-reader/
├── credential.json   # API Key 密文（清除 Key 时自动删除）
├── local.key         # 简单加密用的本机密钥（清除 Key 时自动删除）
└── settings.json     # 预览图、强制简单加密等开关
```

- **清除 API Key**：点配置页的「清除 Key」，`credential.json` 和 `local.key` 会一起删掉，不留残渣
- **卸载插件**：DSH 会删掉插件代码目录，但上面的数据目录会保留（这是 DSH 插件的通用行为，插件卸载后无法自己删数据）。需要彻底清理时，手动删除 `.dsh-nexus-reader` 目录即可

插件自身只写上面这一个目录。预览图由 DSH 的附件系统保存，不在插件自己的数据目录里。

## 许可

本项目采用 [MIT 许可证](LICENSE)。

## 开发

- 仓库：<https://github.com/zth211/dsh-nexus-reader>
- 版本：`2.0.3`
- 主要文件：`index.js`（Host 端工具与 API 调用）、`client.js`（设置页与工具视图）、`cordis.patch.yml`（插件入口）、`locale/`（页面文案）

### 版本命名规则

- **major**（如 `2.0.0`）：重构或不兼容变更
- **minor**（如 `2.1.0`）：新增功能
- **patch**（如 `2.0.1`）：修复问题，或改动用户能在 DSH 里看到的文案、描述、样式

只要用户在 DSH 里能看到变化，就要递增版本号并发布。
