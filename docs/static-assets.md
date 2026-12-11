# 静态资源规范（public/img）

> 适用范围：`public/` 下的图片与其他静态文件。
> 相关配置：仓库根 `.pages.yml`（Pages CMS，`articles` 媒体库指向 `public/img/articles`；**该文件由 PageCMS 配置任务维护，本规范只描述约定，不改它**）、`scripts/build-content.ts`（构建期扫描个人主页图片）。
> 配套文档：Pages CMS 端的完整使用流程见 [pagescms.md](pagescms.md)。
> 最近整理日期：2026-12-04。

## 1. 目录职责

```
public/
├── img/
│   ├── articles/     # 文章封面 + 文章正文配图（角色立绘、活动图、截图）
│   ├── site/         # 站点级图片（头像、通用装饰图标等全站共用素材）
│   ├── profile/      # 个人主页图片，构建期自动扫描
│   │   ├── badges/   #   圆形徽章，1:1，最多取 6 张（按文件名升序）
│   │   ├── cg/       #   矩形 CG，建议 4:3，最多取 6 张
│   │   └── banner.webp
│   ├── friends/      # 友链图标
│   ├── icons/        # 技术栈 / 品牌 / 站点入口图标（SVG 为主，品牌位图用 PNG）
│   ├── tools/        # 工具页 / 娱乐页的工具与游戏图标
│   └── comments/     # 评论默认头像（default-avatars/，由 scripts/fetch-default-avatars.ts 生成）
├── icon/             # UI 交互资源（返回、关闭、引用、加载动画等界面元素）
├── pwa-192.png / pwa-512.png / apple-touch-icon.png / favicon.ico   # PWA 与站点图标
└── comments-config.json
```

| 目录 | 职责 | 谁在用 | 路径前缀 | 允许新增 |
| --- | --- | --- | --- | --- |
| `img/articles/` | 文章封面、正文插图、角色图 | `src/content/articles/*.md` 的 `cover` 与正文 Markdown | `/img/articles/...` | ✅ 主要上传入口 |
| `img/site/` | 全站级图片（头像 `avatar-gugu.webp`、备用头像 `avatar.jpg`、通用图标 `globe-white.png`） | `src/config/site.ts`、`src/data/*.ts`、`app/pages/*.vue` | `/img/site/...` | ✅ 低频 |
| `img/profile/` | 个人主页横幅、徽章、CG | `scripts/build-content.ts` 构建期扫描 → `ProfilePage.vue` | `/img/profile/...` | ✅ 有数量上限（每子目录 6 张） |
| `img/friends/` | 友链头像/图标 | `src/data/about.ts` | `/img/friends/...` | ✅ |
| `img/icons/` | 技术栈 / 构建部署 / 站点入口图标（SVG；品牌位图用 PNG） | `src/data/about.ts`、`src/data/site-links.ts`、`app/pages/ProfilePage.vue`、`app/pages/AboutPage.vue` | `/img/icons/...` | ✅ |
| `img/tools/` | 工具 / 小游戏图标 | `src/data/tools.ts`（工具页）、`app/pages/EntertainmentPage.vue` | `/img/tools/...` | ✅ |
| `img/comments/default-avatars/` | 评论默认头像（11 张 256×256 WebP） | `ZZZBlogComments/src/avatars.ts` 的文件名列表 → `CommentDTO.defaultAvatar` | `/img/comments/default-avatars/...` | ⚠️ 只由脚本生成，不要手改 |
| `public/icon/` | UI 交互资源（`back.webp`、`close.webp`、`quote.webp`、`*-loading.gif` 等） | `src/styles/components.less`、`app/` 组件 | `/icon/...` | 仅替换，不新增分类 |
| `assets/readme/` | README 演示图（**不参与站点构建**） | `README.md` | 相对路径 `assets/readme/...` | ✅ |

要点：

- `public/` 下的文件会原样复制到 `dist/` 根目录，所以 `public/img/articles/x.webp` 的访问地址是 `/img/articles/x.webp`（部署在子路径时由 `withBase()` / `rehype-image-attrs` 自动补前缀）。
- `public/img/` 的**根目录不再直接放图片**：新图必须进 `articles/` 或 `site/`，保持一级分类可枚举。

## 2. 命名规则

- **新上传**：英文小写 + 短横线，只允许 `a-z0-9-`，例如 `vivian-banshee.webp`、`yanagi-promo-01.webp`；必要时用两位数字前缀控制顺序（`01-anbi.webp`）。
- 扩展名统一小写，优先 `.webp`（体积小、当前站点全部采用）；透明位图用 `.png`，矢量图标用 `.svg`；`.ico` 仅限 favicon 类。
- **已有图片一律不重命名**：历史中文名（`薇薇安·班希.webp` 等）保留原文件名，避免破坏已发布文章、外部引用与历史链接。URL 中的中文会被浏览器百分号编码，站点已能正确处理。
- 路径里不要出现空格、`#`、`?`、`%`——这些字符会破坏 Markdown/HTML 里的 URL。
- Pages CMS 若在 `.pages.yml` 里启用 `rename: safe`，上传时文件名会被“URL 安全化”：中文等非 ASCII 字符可能退化成 `file.webp`（多张同名会互相加后缀）。因此**新上传请直接用英文命名**，不要依赖自动改名。

## 3. 各场景图片归到哪里

| 场景 | 位置 | 引用写法 |
| --- | --- | --- |
| 文章封面 | `public/img/articles/<name>.webp` | frontmatter `cover:` 列表里写 `/img/articles/<name>.webp` |
| 文章正文图 | `public/img/articles/<name>.webp` | 正文 Markdown `![说明](/img/articles/<name>.webp)` |
| 站点头像 / 全站通用图 | `public/img/site/<name>.webp` | `src/config/site.ts` 等 TS 配置里写 `/img/site/<name>.webp`，渲染处经 `withBase()` |
| 个人主页横幅 / 徽章 / CG | `public/img/profile/`、`profile/badges/`、`profile/cg/` | 构建期扫描后自动生成 `/img/profile/...`，**不要手写引用** |
| 友链图标 | `public/img/friends/` | `/img/friends/<name>.png` |
| 技术栈 / 构建部署 / 站点入口图标 | `public/img/icons/` | `/img/icons/<name>.svg`（品牌位图用 `.png`，如 `zenless-ui.png`） |
| 工具 / 小游戏图标 | `public/img/tools/` | `/img/tools/<name>.webp`（工具页图标写在 `src/data/tools.ts` 的 `icon` 字段） |

> 工具页新增图标（2026-12-09）：`tools/endfield-logo-maker.webp`、`endfield-baker-chat.webp`、`endfield-docmaker.webp` 均为 96×96 透明底白色标识，分别取自对应站点的 `favicon_light` / `favicon-white` / header 内联 logo；卡片图标框是 `#050505` 深色底，**必须用白色版**（黑色版在深底上看不见）。
> 另有 `tools/zzz-toolbox.webp`（绝区零工具箱，白色对话气泡，源为项目内 `site/images/icons/Chat-Icon-Small.webp`，51×50 → 96×96）。
> 同日新增 5 张 B 站 Toy 图标：`tools/teyvat-radio.webp`、`teyvat-tts.webp`、`komaniya.webp`、`hosiery-sim.webp`、`paimon-notes.webp`，来源是各 Toy 页面 `apple-touch-icon` 指向的 `i0.hdslb.com/bfs/static/toy/app/<toy>/icon_*_upload.png`（自带底色，非透明），sharp 按 `cover` 裁成 96×96 webp。
| UI 交互资源（返回、关闭、加载） | `public/icon/` | `/icon/<name>.webp`（样式或组件里引用） |
| 评论默认头像 | `public/img/comments/default-avatars/` | 由 `pnpm avatars:fetch` 生成；前台按 `comments-config.json` 的 `defaultAvatarBaseUrl` 拼接 |
| README 演示图 | `assets/readme/` | `<img src="assets/readme/<name>.webp" …>`（相对 README 的路径，不经过构建） |
| 默认头像原图 | `assets/comments/default-avatars/source/` | `pnpm avatars:fetch` 的下载缓存 + `manifest.json`，不参与构建 |

## 4. 新增图片流程

**方式 A：Pages CMS 上传（推荐，无需本地环境）**

1. Pages CMS → 文章 → 打开/新建文章；
2. 在「封面图」字段点“媒体库/上传”；
3. 该字段直接绑定 **「文章配图」媒体库（`articles`）**，落点就是 `public/img/articles`——**直接把图拖进媒体库即可，不需要再进子文件夹**；
4. 上传后选中该图，字段值应为 `/img/articles/<name>.webp`；
5. 正文插图在富文本编辑器里用同一媒体库插入，路径同理；
6. 保存 → 触发 `deploy` action（或等 `deploy.yml` 自动跑）。

> 媒体库内部仍支持文件夹浏览 / 新建 / 移动 / 重命名（需要归档时可建 `articles/2026/` 这类子目录）；但**移动 / 重命名 / 删除图片不会自动改文章里的引用**，必须在仓库里 grep 并同步修改引用后再提交。

**方式 B：本地提交**

1. 图片放进 `public/img/articles/`（或 `site/` 等对应目录）；
2. 用 grep 确认没有落在 `public/img/` 根目录；
3. 更新 Markdown / TS 里的路径引用；
4. 在仓库根执行 `pnpm check && pnpm build`；
5. 确认 `dist/img/articles/<name>.webp` 存在后再提交。

**加图后的自检清单**

- [ ] 文件在正确的分类目录，且 `public/img/` 根目录没有新图
- [ ] 文件名符合英文小写短横线规范
- [ ] 引用路径是 `/img/articles/...`、`/img/site/...` 等完整分类前缀
- [ ] `grep -rn "/img/旧文件名"` 无残留
- [ ] `pnpm build` 通过，`ls dist/img/...` 能看到文件

## 5. Pages CMS 上传规范（摘要）

- 媒体库：仓库根 `.pages.yml` 里定义了名为 `articles` 的媒体库，`input: public/img/articles`（相对仓库根）、`output: /img/articles`，因此 CMS 里上传的图会落在本目录，写入 frontmatter / 正文的路径就是 `/img/articles/<name>`。
- 文章图片只往 `public/img/articles` 传，**不要**传到 `profile/`、`friends/`、`icons/`、`tools/`、`public/icon/`（这些分类有构建期扫描或样式引用，且不在 CMS 媒体库里）。
- 单文件上限 20 MB；`media.extensions` 白名单同时限制上传与浏览，图片字段的扩展名取“库 ∩ 字段”的交集，新增格式（如 `avif`）需在 `.pages.yml` 里补全（该文件由 PageCMS 配置任务维护）。
- `rename`：取值 `false`（保留原名）/ `safe`（URL 安全化）/ `random`。**当前配置是 `rename: false`**，为的是保留历史中文封面名；若改成 `rename: safe`，中文文件名会被压成 `file.webp`（多张同名再互相加后缀）。**所以新上传一律用英文小写短横线命名，这样无论哪种 rename 模式都不会出问题。**
- 同名上传会提示 Keep Both / Skip / Stop；`Apply to All` 可批量处理。
- 在 CMS 里移动 / 重命名 / 删除媒体**不会**自动更新文章引用：操作后要回仓库 grep 旧路径并手动改引用。
- 媒体库的操作只覆盖 `articles/`，其它分类目录需要本地提交（见第 4 节方式 B）。

## 6. 本次整理记录（2026-12-04）

从 `public/img/` 根目录下沉到分类目录，**只移动、不改名、不改内容**：

| 原路径 | 新路径 |
| --- | --- |
| `/img/薇薇安·班希.webp` | `/img/articles/薇薇安·班希.webp` |
| `/img/薇薇安·班希-你瞅啥.webp` | `/img/articles/薇薇安·班希-你瞅啥.webp` |
| `/img/星见·雅.webp` | `/img/articles/星见·雅.webp` |
| `/img/星见·雅代言.webp` | `/img/articles/星见·雅代言.webp` |
| `/img/安比·德玛拉.webp` | `/img/articles/安比·德玛拉.webp` |
| `/img/安比的电钻.webp` | `/img/articles/安比的电钻.webp` |
| `/img/橘福福.webp` | `/img/articles/橘福福.webp` |
| `/img/浮波·柚叶.webp` | `/img/articles/浮波·柚叶.webp` |
| `/img/玲.webp` | `/img/articles/玲.webp` |
| `/img/简·杜.webp` | `/img/articles/简·杜.webp` |
| `/img/青衣.webp` | `/img/articles/青衣.webp` |
| `/img/avatar-gugu.webp` | `/img/site/avatar-gugu.webp` |
| `/img/avatar.jpg`（备用头像，当前无引用） | `/img/site/avatar.jpg` |
| `/img/globe-white.png` | `/img/site/globe-white.png` |

同步更新的引用：

- `src/content/articles/4.md`、`10.md` 的 `cover`
- `src/config/site.ts` 的 `authorInfo.avatar`
- `src/data/about.ts` 中「绳网」友链的 `icon`
- `README.md` 的 `cover` 示例与说明，并链接到本文档

未移动：`img/profile`、`img/friends`、`img/icons`、`img/tools`、`public/icon`、`assets/readme`。
