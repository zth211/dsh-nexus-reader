# Nexus Mods 读取器 v1.3.3

中文 | [English](README.en.md)

通过 Nexus Mods 官方 API 查询 mod 信息，绕过网页端的 Cloudflare 验证，让 DSH 中的 AI 助手直接读取 mod 的名称、版本、作者、描述、文件列表和官方预览图。

> **只能查询，不能下载。** 本插件只读取 mod 的公开信息，不会下载 mod 文件，也不能替代 Nexus Mods 客户端或 Vortex 等管理工具。
>
> **首次安装后必须重启 DSH。** 只刷新页面不够，API Key 和「预览图」开关要等重启后才生效。
>
> 本项目是本地 DSH 插件，不隶属于 Nexus Mods。

## AI 声明

本项目的代码、文档和测试在维护者指导下借助 AI 辅助完成；所有内容均经人工审阅和修改。AI 仅用于开发辅助，不参与插件运行时的数据收集、上传或账号操作。

## 环境要求

- DSH（DeepSeek Harness）
- Windows（API Key 加密依赖 Windows DPAPI）
- Nexus Mods 账号及个人 API Key

## 安装

**首次安装**

任选一种方式安装：

**方式一：DSH Plugins 页面**

在 DSH 的 **Plugins** 页面搜索 `dsh-nexus-reader`，点安装或启用。

**方式二：npm**

```powershell
npm install dsh-nexus-reader
```

**方式三：让 AI 助手自动安装**

把下面这句话直接发给 DSH 里的助手：

> 帮我把 https://github.com/zth211/dsh-nexus-reader 这个 DSH 插件安装到当前 profile：克隆仓库到本地目录，然后用 plugin_manager 的 install_bundle 指向该目录，装好后告诉我需要重启 DSH。

助手会自己拉取仓库、完成安装，最后提示你重启。

**安装完必须重启 DSH。** 不重启的话，API Key 填了不生效，「预览图」开关也点不动。

**更新插件**：更新后同样重启一次，新版本代码才会加载。

## 配置 API Key

1. 打开 <https://www.nexusmods.com/settings/api-keys> 生成个人 API Key。
2. 在插件详情页的配置区域输入 Key，点击 **加密保存**（首次安装需先重启 DSH）。
3. 保存后只显示指纹，不显示原文。

API Key 使用 Windows DPAPI（当前用户范围）加密，保存在 DSH 主目录的插件数据文件中，只存密文；不会写入配置文件、工作区或日志，也不会返回给模型。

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

常见游戏简称会自动映射，如 `ff7re` → `finalfantasy7remake`、`skyrim se` → `skyrimspecialedition`。

## 功能

- 返回名称、版本、作者、上传者、分类、状态、点赞数、创建/更新时间、摘要和完整描述
- 可选返回文件列表（文件名、版本、分类、大小、上传时间）
- 可选附加官方主图预览，由设置页的 **「预览图」** 开关控制，默认关闭
- 自动把 mod 主页链接放在返回内容开头
- 描述较少或缺少安装说明时，提示评论区可能有安装/使用教程
- API Key 使用 Windows DPAPI 加密保存，不会返回给模型

## 限制

- **只能查询，不能下载 mod 文件**，也不访问评论区或图片画廊
- 官方 API 只提供一张 mod 主图，没有图集接口
- API 有速率限制，连续大量请求会返回 HTTP 429
- 加密存储依赖 Windows DPAPI；环境不支持时会拒绝保存 Key，而不是退回明文
- 已删除、隐藏或未发布的 mod 会返回不可用状态

## 安全与隐私

- 插件本身不包含任何账号、密钥或个人信息
- API Key 只保存为 DPAPI 密文，页面和模型都看不到原文
- 预览图仅从 Nexus 官方图片地址下载

## 许可

本项目采用 [MIT 许可证](LICENSE)。

## 开发

- 仓库：<https://github.com/zth211/dsh-nexus-reader>
- 版本：`1.3.3`
- 主要文件：`index.js`（Host 端工具与 API 调用）、`client.js`（设置页与工具视图）、`cordis.patch.yml`（插件入口）、`locale/`（页面文案）

```powershell
git add .
git commit -m "描述本次修改"
git push
```
