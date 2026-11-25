# 映造 Yingzao

映造是一个可扩展的 AI 内容创作服务。它负责组织视频、公众号内容、提示词、AI 工具和本地模型服务；Codex 或模型服务负责生成结构化数据与媒体产物，映造负责展示、修改、版本化和串联。

## 当前能力

| 模块 | 路由 | 当前状态 |
| --- | --- | --- |
| 首页 | `/` | 跨模块总览、最近内容、继续处理和快捷入口 |
| 视频 | `/videos`、`/videos/[id]` | 项目列表与三栏专注工作区；工作区不显示一级导航 |
| 文章 | `/wechat` | 文章编辑、图文轮播、图片归档与发布页填充；平台提交由用户确认 |
| 提示词 | `/prompts`、`/prompts/inbox`、`/prompts/[id]` | 本地资料库、网页文字与媒体采集、Codex 一键整理入库、正文搜索、筛选、新建、编辑、版本记录与图片生成/归档；组合器位于 `/prompts/combinations` |
| AI 工具 | `/tools`、`/tools/video-narration` | Qwen 配音、音色与克隆参考、生成任务、试听及下载 |
| 动作 | `/poses` | 动作档案、版本对比、逐图审片、主要参考、提示词复用和发布准备 |
| 数字资产 | `/digital-assets` | 人物、服饰、产品与建筑档案、参考图、穿搭套组及项目关联 |
| 选题雷达 | `/topic-radar` | 检索结果、来源依据、候选简报及反馈记录 |
| 系统 | `/system` | 任务、服务和设置入口；真实状态检测尚未接入 |
| 每周回顾 | `/weekly-reviews`、`/weekly-reviews/[week]` | 只读展示 Codex 自动任务写入的本地 Markdown |

页面不得把演示数据描述为实时任务或在线服务。已有模块按自己的任务契约接入 Codex 或模型服务；系统页尚未提供统一任务执行器和实时服务监控。发布准备、平台填充、用户提交及公开可见是不同状态；当前未接入微信公众号授权直发。

## 本地运行

环境要求：Node.js 版本须满足 `package.json` 的 engines（含测试依赖要求）。首次运行复制 `.env.example` 为 `.env.local`。

```bash
cp .env.example .env.local
npm ci
npm run dev
```

开发地址为 [http://localhost:3000](http://localhost:3000)。验证生产构建时使用：

```bash
npm run build
npm run start
```

## 登录与访问保护

云端运行配置、更新与回退见 [studio.example.org 部署说明](docs/deployment.md)。

显式设置 `YINGZAO_DEPLOYMENT_TARGET=local` 后，本机模式直接访问，无需登录，页面不显示退出登录。所有 npm 启动入口只允许本机模式监听回环地址；默认 `127.0.0.1`。`server` 模式或未配置模式时强制登录，不依据请求 Host 或转发头关闭认证。

需要登录的部署首次运行先执行 `npm run auth:setup`。默认创建单用户账号 `admin` 和随机密码；密码写入仅当前用户可读、已忽略的 `.runtime/initial-login.txt`，请转存密码管理器后移除。账号可用 `--username=名字` 指定。服务端 `.env.local` 只保存 scrypt 密码哈希和随机会话密钥，不保存明文密码。

- 会话通过 HttpOnly、SameSite=Lax、仅当前域名的 Cookie 保存，有效期 12 小时；切换账号、密码哈希或密钥后，旧会话失效。退出清除当前浏览器 Cookie，并通知同源其他标签页退出。
- 需要登录的部署中，未配置或配置无效时拒绝内容访问。登录限制为单进程 15 分钟最多 10 次尝试，并串行校验密码；长期部署仍应在反向代理设置限流。
- HTTPS 部署设置 `YINGZAO_AUTH_COOKIE_SECURE=true`，并配置完整 `YINGZAO_TRUSTED_ORIGINS`、保留原始 Host。仅本机 HTTP 使用时保留默认值。
- 私有图片直接读取受保护的原图接口，不经过 Next Image 的共享优化缓存；`/_next/image` 不提供内容。内容响应使用 `private, no-store`。
- 映造助手需要重新加载扩展；连接云端时，先在同一个 Chrome 浏览器中登录映造。本机模式无需登录。助手携带登录 Cookie；发布图片由扩展后台读取，继续校验对应平台、标签页和发布短时令牌。浏览器阻止扩展 Cookie 时会拒绝访问，不降低认证要求。

更换密码执行 `npm run auth:setup -- --reset`，随后在沙箱外重启服务。可加 `--password-stdin` 从标准输入提供至少 12 个字符的自选密码，避免密码进入命令行参数和日志。环境配置与初始密码不包含在 `backup:data` 中，需要单独安全保管。

需要长期后台运行时，先完成生产构建，再使用服务管理命令：

```bash
npm run start:bg
npm run status
npm run restart
npm run stop
```

后台服务默认监听 `127.0.0.1:3000`，PID 与日志保存在未纳入 Git 的 `.runtime/`。可通过 `YINGZAO_HOSTNAME` 和 `YINGZAO_PORT` 调整监听地址与端口。`start:bg` 不会接管或停止占用同一端口的其他进程。

通过自定义域名访问本地服务时，在 `.env.local` 中设置 `YINGZAO_TRUSTED_ORIGINS=http://yingzao.me:3000`，然后重启服务，允许该域名页面保存数据。多个可信地址用逗号分隔，填写完整协议、域名和端口，不加末尾斜杠，不支持通配符；换域名或端口时需同步更新。请求的 Host 必须与该来源一致，反向代理应保留原始 Host，仅设置 `X-Forwarded-Host` 不会获得写入权限。

## 验证命令

```bash
npm run test:prompts
npm run test:captures
npm run test:capture-api
npm run test:capture-extension
npm run test:capture-organizer
npm run test:capture-import
npm run test:codex-organizer
npm run test:navigation
npm run test:videos
npm run test:home
npm run test:sections
npm run test:weekly-reviews
npm run test:service-manager
npm run test:capture-popup
npm run test:hls-inspector
npm run test:ffmpeg-media
npm run test:media-downloader
npm run lint
npm run build
npm run verify:home-runtime
YINGZAO_FFMPEG_BIN=/opt/homebrew/bin/ffmpeg npm run verify:media-runtime
```

`verify:home-runtime` 必须在生产构建完成后运行。它会自行生成临时提示词夹具，通过 `YINGZAO_PROMPTS_PATH` 启动隔离服务，不会读取或改写真实的 `data/prompts.json`。

## 数据边界

- 提示词资料默认保存在 `data/prompts.json`，由同源 API 原子写入。
- 正式提示词同时保留采集原文、语义分区和最终提示词；原文内部换行不因整理或保存而丢失。旧数据读取时会在内存中补齐空分区，不会自动改写文件。
- 网页采集内容默认保存在 `data/captures.json`，缺失时自动初始化；该文件和提示词资料都属于本地运行数据，不纳入 Git。
- Chrome 选中文字采集只保存原文和来源网址，不保存网页标题。既有 `sourceTitle` 数据继续兼容读取，但采集卡不再显示。
- 浏览器扩展只向本机 `127.0.0.1:3000` 或 `localhost:3000` 写入。采集 API 拒绝普通跨站网页来源和非 JSON 写入。
- Chrome 媒体弹窗显示前 5 张大图和前 3 组视频；视频可在卡片内预览并选择 HLS 清晰度，同一时间只播放一个。用户主动下载的图片、直链视频和非 DRM HLS 保存到 `data/media/source-assets/<promptId>/` 或 `_inbox/`，作为独立“网页示例”关联采集与提示词，不混入模型生成结果。
- HLS 下载会在隔离目录暂存分片、fMP4 初始化片段和可选独立音轨，再由 FFmpeg 从本地清单合并为 MP4。签名地址过期后需刷新来源页、播放视频并重新采集。
- 采集箱的“整理并入库”只在用户主动点击时运行一次本机 Codex CLI，生成标题、类型、分类、标签和结构化提示词，再保存为草稿。相同 `captureId` 重试只恢复或复用既有提示词，不重复消耗调用。
- 详情页的“Codex 整理”继续只更新结构化分区，不自动保存。两条流程都使用临时会话、只读沙箱，关闭 shell、子代理和网页搜索，只返回固定结构的 JSON。
- `YINGZAO_CODEX_BIN` 可显式指定 Codex CLI 路径；默认先从服务的 `PATH` 查找，macOS 上找不到时会回退到 ChatGPT 应用内置的 Codex。`YINGZAO_CODEX_TIMEOUT_MS` 可调整单次整理超时，默认 120000 毫秒。
- `YINGZAO_MEDIA_PATH` 可显式指定媒体根目录；默认 `data/media/`。`YINGZAO_FFMPEG_BIN` 可指定 FFmpeg 路径，默认从服务的 `PATH` 查找。
- Codex 任务文件临时写入已忽略的 `data/.codex-tasks/`，任务结束后删除；同一服务进程一次只执行一个整理任务。
- `YINGZAO_PROMPTS_PATH` 只用于显式指定另一份提示词资料，例如隔离测试；未设置时仍使用默认文件。
- `YINGZAO_CAPTURES_PATH` 可显式指定隔离的采集箱文件。
- 视频项目元数据存于 `data/video-projects.json`，镜头关键帧快照存于 `data/media/generated/video-projects/`；两者都是本地运行数据，不纳入 Git。`YINGZAO_VIDEO_PROJECTS_PATH` 可显式指定隔离的项目数据文件。
- 每周回顾存于 `data/weekly-reviews/YYYY-Www.md`，必须包含周次、状态、摘要、亮点和下一步等已定义的 front matter；映造只读，不运行或伪造 Codex 自动任务。`YINGZAO_WEEKLY_REVIEWS_PATH` 可显式指定隔离读取目录。
- 模型在线状态、任务进度和生成结果必须来自真实数据源，不能根据文件存在或静态常量推断。

## 资料库性能与恢复

- 提示词列表使用 `GET /api/prompts?view=summary`：保留当前正文搜索，只返回卡片字段、结果数量和选定封面。原 `GET /api/prompts` 完整契约继续保留。受控本地图片通过 Next Image 缓存缩略图，列表图片懒加载；详情仍读取原图。
- 动作和数字资产与提示词共用 JSON 仓储：跨进程文件锁、原子替换、写入前备份、损坏文件隔离和备份恢复。旧文件只读时不改写，首次成功保存时写入 schema 元数据。自动恢复使用最近可用的旧版本，并保留损坏文件；不能视为恢复了最后一次修改。
- 动作与数字资产的档案/归档接口接受 `expectedRevision`；网页编辑器发送其读取时的修订号。过期提交返回 `409` 并保留编辑内容。旧脚本可省略此字段；建议同步传入以获得冲突保护。
- JSON 自动备份不包含图片，也不能撤销已删除的图片。完整资料副本使用下面的独立备份命令。

```bash
npm run backup:data -- --out ../yingzao-backups/2026-10-02
npm run verify:backup -- --snapshot ../yingzao-backups/2026-10-02
npm run restore:backup -- --snapshot ../yingzao-backups/2026-10-02 --out ../yingzao-restored-data
npm run verify:backup -- --snapshot ../yingzao-backups/2026-10-02 --target ../yingzao-restored-data
```

备份覆盖默认 `data/` 中的元数据、媒体、选题雷达和回顾，逐文件记录大小与 SHA-256；排除自动备份历史、临时写入文件和 Codex 临时任务。请在没有生成、上传或编辑操作时执行；检测到文件锁或复制期间数据变化会报错，不发布有效清单。自定义数据目录用 `--source` 指定；目录外的环境配置、模型和任务运行目录不在此备份中。

备份目录和恢复目标必须是**不存在的新目录**，不会覆盖运行中的资料。恢复后先校验副本，再由维护者停服并切换数据目录。此命令不自动替换生产目录。失败的副本目录会保留供检查，只有带有效清单并通过校验的目录才算成功备份。

## 目录

```text
src/app/                 页面、路由和界面组件
src/lib/                 数据契约、聚合逻辑和测试
data/                    本地提示词、采集箱、回顾和生成资产（运行数据）
extensions/              随项目提供的本地浏览器扩展
scripts/                 本地验证脚本
docs/product/            当前产品边界与候选能力
```

业务工作流见 docs/agent-workflows/，部署步骤见 docs/deployment.md。

## 许可证与代码快照

项目代码采用 [MIT](LICENSE)，第三方组件与用户素材范围见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。安全边界见 [SECURITY.md](SECURITY.md)。公开准备副本只含审核过的代码，不复制旧 Git 历史、运行资料、环境配置或登录信息。

此仓库从审核过的代码快照建立，未导入原开发仓库历史或运行资料。当前只在本地准备，尚未发布。后续通用代码在此开发；个人资料、密钥和专属部署配置独立保管。

## 模块范围

此仓库仅包含公开核心。内部业务模块由独立私有集成仓库在构建时组合，同一界面使用，但代码和制品不进入公开发布。新增文件必须显式加入 public-files.json，发布前执行 npm run check:public。见 [模块边界](docs/module-boundaries.md)。
