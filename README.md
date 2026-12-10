# Nexus Mods 读取器

通过 Nexus Mods 官方 API 读取 mod 页面，绕过网页端的 Cloudflare 安全验证。插件本身不包含任何账号、密钥或个人信息。

## 填写 API Key

1. 安装或更新插件后，刷新一次 DSH Web 页面。
2. 打开 DSH 左侧的 **Plugins** 页面。
3. 在 **Installed plugins** 中找到 **Nexus Mods 读取器**，打开它的详情页。
4. 在配置区域输入你的 Nexus Mods 个人 API Key，点击 **加密保存**。

API Key 使用 Windows DPAPI（当前用户范围）加密后保存在 DSH 主目录的插件数据文件中，只保存密文。保存后页面只显示指纹，不显示原文；插件不会把 Key 写入 `cordis.patch.yml`、工作区文件或任何日志。

个人 API Key 可在 Nexus Mods 登录后打开账户设置的 API 页面免费生成。

## 工具

`nexus_mod`：当用户要求搜索/查询 N 网（Nexus Mods）上某游戏的 mod、给出 Nexus Mods 链接、或说「mod 标号/编号」时使用。传入完整 mod 链接（格式 `https://www.nexusmods.com/<game>/mods/<modId>`），或 `game` 加 `modId`（`game: <游戏域名>, modId: <数字>`；FF7RE / FF7 Remake / 最终幻想7重制版 → `finalfantasy7remake`）。返回名称、版本、作者、上传者、分类、状态、点赞数、创建/更新时间、摘要、完整 BBCode 描述；`includeFiles=true` 时还返回文件列表。每次返回都会把 mod 主页链接放在开头，并提示评论区可能有安装/使用教程（尤其是描述较少或缺少安装说明时）。预览图由插件设置页的「预览图」开关控制：默认关闭，开启后只附加一张官方主图（`picture_url`）。结果同时给出本地 Markdown 引用，工具说明要求最终回复原样引用，使图片出现在回答正文中。单次调用可用 `includePreview=false` 跳过。插件不会向模型返回 API Key。

## 限制

- 需要 Nexus Mods 账号及个人 API Key；API 有速率限制，连续大量请求会返回 HTTP 429。
- 只读取公开的 mod 元数据与文件列表，不下载 mod 文件（预览图除外），不访问评论区或图片画廊。
- 官方 API 只提供一张 mod 主图（`picture_url`），没有 mod 图集接口；预览图固定为这一张。
- 加密存储依赖 Windows DPAPI；如果运行环境不支持，插件会拒绝保存 Key，而不是退回明文保存。
