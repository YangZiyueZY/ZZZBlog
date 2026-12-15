<div align="center">

<img src="assets/readme/hero.svg" alt="Z-BLOG — 以《绝区零》绳网为视觉原型的静态博客" width="100%"/>

[![Vue](https://img.shields.io/badge/Vue-3-42b883?style=flat-square&logo=vue.js&logoColor=white)](https://vuejs.org)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)
[![vite-ssg](https://img.shields.io/badge/vite--ssg-静态预渲染-42b883?style=flat-square)](https://github.com/antfu/vite-ssg)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)](https://tailwindcss.com)
[![PWA](https://img.shields.io/badge/PWA-离线可用-5A0FC8?style=flat-square&logo=pwa&logoColor=white)](https://developer.mozilla.org/docs/Web/Progressive_web_apps)
[![License](https://img.shields.io/badge/License-Apache--2.0-6bbd00?style=flat-square)](LICENSE)

**在线预览 → [yangziyuezy.github.io/ZZZBlog](https://yangziyuezy.github.io/ZZZBlog/)**

</div>

## 这是什么

**Z-BLOG** 是一个以《绝区零》「绳网」为视觉原型的个人博客：卡片瀑布流、斜切导航高亮、胶囊按钮、大字水印背景等界面语言都来自绳网。

v2 使用 **Vue 3 + Vite + vite-ssg** 构建：页面在构建期预渲染为静态 HTML，客户端只加载必要的 Vue 运行时；文章正文、搜索索引、RSS、站点地图全部在构建期生成，部署产物是可直接托管的纯静态文件。

## 页面一览

| 路由 | 说明 |
| --- | --- |
| `/article/` | 文章瀑布流列表，封面懒加载 + 加载动画，可按分类筛选 |
| `/article/:id/` | 文章详情：目录联动、阅读进度、图片预览、代码复制、上下篇、评论区 |
| `/tools/` | 工具：实用工具 / AI 工具 / 二游工具 三个分类页签，展陈式工具条目带作者与开源仓库元信息 |
| `/entertainment/` | 娱乐：「游戏」「二游资讯」「Cos画廊」「Pixiv」四个标签页 |
| `/about/` | 更多：友链 |
| `/profile/` | 个人主页：名片横幅、项目、徽章、画廊；「关于」页签为技术栈 / 构建与部署 / 站点入口 |
| 独立后台 | <https://admin.sumuxi.cfd/>：评论审核 / 浏览统计（Cloudflare Pages，不收录） |
| `/404/` | 未找到 |

## 功能特性

### 内容与渲染

- Markdown 文章 + `src/content/schema.ts` 的 zod 校验（兼容 Pages CMS 写入的 YAML 日期）
- Shiki 构建期代码高亮（不向客户端下发高亮运行时）、KaTeX 数学公式、GFM 表格与任务列表
- 构建期读取本地图片尺寸写入 `width` / `height`，配合懒加载消除布局抖动
- 构建期统计字数与阅读时长（中文按字、英文按词），生成文章索引与站内搜索索引

### 阅读体验

- 绳网风格界面：斜切平行四边形导航高亮、胶囊按钮、大字水印背景
- 文章详情左侧正文、右侧目录，目录与正文滚动联动；移动端目录改为底部抽屉
- 顶部阅读进度条、图片点击放大、代码块一键复制、上一篇 / 下一篇
- 站内搜索：构建期注入标题与正文索引，前端即时过滤、关键词高亮、方向键选择
- PWA：可安装、预缓存产物、页面 NetworkFirst 运行时缓存，支持离线阅读；导航不再由预缓存应答（见下方「版本更新与客户端缓存」）
- 文章分类：frontmatter `categories` 自动汇总，文章页 / 列表页各有一块可折叠分类卡，列表页支持 `?category=` 筛选
- 浏览数：Cloudflare Worker + D1 实时统计，每次访问 +1；后台额外按访客/日期去重展示今日访客
- 文章底部评论区：Cloudflare Workers + D1 自托管，支持回复、点赞、排序、审核与站长标识，界面沿用深色 / 酸性黄主题
- 评论管理后台（`https://admin.sumuxi.cfd/`）：独立 Cloudflare Pages，统计、筛选、搜索、审核、置顶、站长回复、删除与浏览数修正；发表评论前需通过主题化的 Cloudflare Turnstile 验证条

### 娱乐 · 二游资讯

- 数据来自 [GameNewsPull](https://github.com/YangZiyueZY/GameNewsPull) 的静态 API：最新 50 条官方动态 + 游戏元信息 + 官方影像
- 固定 7 家厂商页签，默认「米哈游」，支持 `#publisher=<key>` 深链（如 `/entertainment/?tab=news#publisher=mihoyo`）
- 每个游戏一张卡片：当前 / 下一版本、卡池角色、当前活动、角色生日、最新动态（列表可滚动）、官方影像（最多 4 部）
- 卡池分区与 API 契约一一对应：角色池「限定卡池」、异环「协定卡池」、星布谷地「限定卡池（当季奇物）」（星海唤舟 / 奇兑，展示服饰套装、主题家具与奇兑外观，不是角色）；武器池按契约不展示
- 官方影像支持站内弹层预览（B 站播放器 iframe），并提供外链兜底
- 图片图床可切换：哔33 CDN（默认）/ jsd.onmicrosoft.cn / jsdmirror.com / jsdmirror.cn / 直连 GitHub，选择保存在 `localStorage`；下拉用 zenless-ui 的 `ZDropdown` + `ZButton`（hollow）+ `ZDropdownItem`
- 卡片使用瀑布流布局，长短卡片不再互相留白
- 「游戏」页签的三张游戏卡用 zenless-ui 重写：`ZPattern` 底纹、`ZTag` 信息 chips（类型 / 平台 / 性质 / 原作）、`ZButton` 开始游戏、`ZLink` 查看源码与原作者主页；闭源作品（《勇者请别攻略队友！》，作者 XplayerMY）不显示源码入口，用「闭源作品」虚线胶囊占位

### 娱乐 · Cos 画廊（第三页签）

- 数据来自 [CosGallery](https://github.com/YangZiyueZY/CosGallery) 的公开只读 API（`/api/meta` + `/api/feed`）：五家社区（米游社 / 森空岛 / 库街区 / HoYoLAB / X）× 各自游戏 × 热门 / 最新 / 日榜 / Cos 话题等来源
- 客户端直连：dev / preview 走 vite 代理 `/cos-api`（同源，绕开跨域），生产直连 `https://cos.ailian.kdns.fr`（可用 `VITE_COS_API_BASE` 覆盖）；接口无鉴权、只读
- 组件按需加载：`defineAsyncComponent`，首次 hover / focus / 点击「Cos画廊」页签才下载组件与数据
- 筛选栏（数据源 / 游戏 / 榜单，整块可折叠）：细边框面板 + 等宽 kicker + 文字页签（激活项白字 + 2px 酸性黄下划线），刻意与顶部「游戏 / 二游资讯 / Cos画廊」的胶囊页签区分；roving tabindex + 方向键 / Home / End；只列 `/api/meta` 里真实支持的来源，需要 keyword 的 `search` 本版不呈现
- 多图拼贴卡片：一个帖子一张卡，卡内铺开该帖全部图片（1 张整宽 3:4 / 2 张两列 3:4 / ≥3 张首图整宽 + 其余两列 1:1）；图块右下角是圆形 SVG 图标按钮（收藏 / 下载，半透明黑底 + 模糊 + 细边，已收藏实心黄），桌面 hover / focus 浮出、移动端常显
- 灯箱：点图块开全屏看**原图**（复用站内 zzz-loading 占位），Esc / ← → / 点遮罩关闭；底部是图标 + 文字胶囊「收藏 / 下载 / 原帖 / 原图」，顶部圆形关闭钮与左右圆形翻页钮；自带 `#app-scroll` 滚动锁与焦点还原（`components/cos/CosLightbox.vue`，接口是通用的 `CosViewerItem[]`，收藏页复用同一套）
- **视频帖**：库街区 / 米游社视频帖在列表显示「视频」角标；点开时先经 `GET /api/posts/{post_id}?provider=` 换播放直链（mp4 优先，只有 HLS 时给 m3u8），灯箱内用自绘播放器（播放 / 进度拖拽 / 时间 / 音量 / 全屏 / 键盘，不用浏览器默认 controls）；m3u8 懒加载 hls.js；直链解析失败时回退封面 + 原帖
- **搜索**：来源选「搜索」时出现搜索行，输入关键词回车（五家社区均支持，以 `/api/meta` 为准）；未填关键词不发请求，只显示提示
- **二步筛选**：筛选行输入关键词（逗号 / 中文逗号分隔）或点卡片标签，服务端 `/api/feed?keywords=` 按标题 / 正文 / 标签 / 作者做 AND 校验；chips 可单个移除或清空；关键词参与本地缓存键；深链 `?keyword=`（搜索词）与 `?keywords=`（筛选词）
- **标签**：卡片显示帖子标签（最多 6 个 + `+N`），点标签直接加入二步筛选；筛选无结果时给出「继续加载下一页 / 清除筛选」
- **画廊 / 收藏 两视图**：工具条右侧的分段切换（`?view=favorites` 可深链）。收藏页把收藏的图片铺成网格（缩略图 + hover 图标按钮「取消收藏 / 下载 / 原帖」，卡底标题 / 作者 / 厂商 · 游戏），点图在收藏列表内开灯箱；空态有「去画廊逛逛」；从收藏切回画廊会重算瀑布流行高，避免卡片挤在一起
- 收藏落 IndexedDB（库 `zzzblog-cosgallery` / 表 `favorites`，主键 = 原图 URL，按单张图收藏），表结构与 CosGallery 对齐但**不缓存图片 blob**；无需账号、不上传服务端，SSR / 隐私模式下静默降级成空收藏
- 首屏 feed 缓存 30 分钟（`localStorage`，键 `zzzblog:cos-gallery:v1:feed:*`），`/api/meta` 缓存 24 小时；「刷新」带 `refresh=1` 绕过服务端缓存，翻页结果不进缓存
- 失败文案统一为「Cos 画廊加载失败」+ 具体原因（超时 / 跨域 / HTTP 状态）+ `request_id`；429 按 `Retry-After` 倒计时后自动重试
- 支持 `?tab=cos` 深链；筛选同步到地址栏 `?game=` `?source=`；瀑布流 + 无限滚动，连续失败后熔断为「加载更多」按钮
- 娱乐页四个页签（游戏 / 二游资讯 / Cos画廊 / Pixiv）在移动端按比例收窄（≤767px 5.25rem、≤379px 4.5rem，320px 恰好装下 4 × 4.5rem），不靠 overflow 裁切活跃态高亮胶囊，也不撑破页面

### 娱乐 · Pixiv（第四页签）

- 入口 `/entertainment/?tab=pixiv`，深链 `?view=illust|manga&id=&q=`；只做插画 / 漫画，不做小说
- 数据链路：浏览器 → `papi.sumuxi.cfd/pixiv-app-api/*`（papi 在边缘注入 Bearer，token 不进前端）→ Pixiv；图片统一重写到 `pixiv.ailian.kdns.fr`
- 功能：插画日 / 周榜与推荐、漫画推荐、搜索、详情多页、相关作品；骨架 / 空态 / 错误态与 Cos 画廊同一套语言
- 详情：桌面 / 平板左图右信息、相关作品在下；移动端单列且大图随页面滚动；点击大图进入灯箱（← → 翻页、Esc 关闭）
- 作者与评论：详情右侧作者卡带头像 / 昵称，点击进用户主页；右侧「评论 N」按钮弹出只读评论弹窗（`/v3/illust/comments`，不能站内发布），评论者头像可点进用户主页
- 用户主页：资料（头像 / 简介 / 统计 / 主页背景）+ 插画 / 漫画作品网格；深链 `?tab=pixiv&user=<id>`，作品详情叠在其上
- 配置：admin <https://admin.sumuxi.cfd/> 的「Pixiv 配置」页（总开关 / API / 图片基址 / refresh token / R18），存在 comments Worker 的 D1
- 缓存：首屏 feed 30 分钟、详情与相关作品 6 小时（localStorage，键 `zzzblog:pixiv:v1:*`）

### 工具页

- 顶部导航新增「工具」（`/tools/`），工具从「更多」页独立成页；「更多」现在只保留友链
- 三个分类页签（实用工具 / AI 工具 / 二游工具）用 roving tabindex：方向键 / Home / End 切换，`?tab=ai` 可深链；首屏固定按「实用工具」预渲染，挂载后再按 query 切换，避免 SSG 与 hydration 属性不一致
- 卡片元数据集中在 `src/data/tools.ts`（类型 `src/types/tool.ts`）：名称、描述、外链、图标、作者 / 作者主页、开源仓库、开源协议（`license`，SPDX 标识，以仓库 LICENSE 为准）、闭源标记（`closedSource`，缺仓库时显示「未开源」、缺协议时显示「闭源」）；没有可靠依据的字段留空，卡片显示「待补充」且不可点击。`iconPixel` 标记小尺寸位图（如 32×32 favicon），按整数倍放大并保持像素清晰
- 版式：分类胶囊页签 + 卡片网格，每张卡是「图标 + 标题 / 域名 → 描述 → 作者 / 仓库 / 协议 chips → 打开工具 / 查看源码」，右上单切角、hover 时左侧黄绿竖条展开；组件只用 zenless-ui 的 `ZLink` / `ZTag` / `ZButton` / `ZIcon`，样式独立在 `src/styles/tools.less`，由该页 `<style>` 引入，不污染公共的 `components.less`
- 二游工具（`?tab=gacha`，2026-12-09 加回）：不限定单一作品 —— 现有《明日方舟：终末地》三个（风格 LOGO 生成器、Baker AI 聊天、文档生成器）、绝区零工具箱（`yangziyuezy.github.io/ZZZTools`，AGPL-3.0，本站自己的项目）与更好的原神（BetterGI）五个 B 站 Toy（提瓦特电台、提瓦特神之嘴、狛荷屋、丝袜模拟器、派蒙的表情手账，均为闭源，卡片显示「未开源 / 闭源」）；图标取自各站自身标识或 manifest 图标，放在 `public/img/tools/`

### 站点工程

- 站点信息集中配置（`src/config/site.ts`）：站点名、域名、子路径、作者信息一处修改全局生效
- 项目卡片的协议、更新时间、star、fork 在构建时自动同步 GitHub，失败时沿用上次快照
- 移动端顶部导航：右上角折叠按钮与菜单项全部用 zenless-ui 的 `ZButton` / `ZIcon`，展开时按钮变站点酸性黄，当前页高亮
- 全局滚动容器：文档本身不滚动，移动端浏览器地址栏不会随滚动收起，`100vh` 不再抖动
- 首屏加载动画（深色底 + 右下角角色动画），挂载完成后淡出
- RSS、sitemap、robots、canonical、JSON-LD 结构化数据开箱即用
- 支持 Pages CMS 在网页端管理文章与封面（配置与流程见 [docs/pagescms.md](docs/pagescms.md)）

## 快速开始

环境要求：Node.js 20+、pnpm 10。

> 本目录是**主博客的独立 Git 仓库**（GitHub 仓库根）。管理后台 `../admin WebUI/` 是另一个本地项目，**不进入本仓库 / 不上 GitHub**。
> 下面的命令都在本仓库根（即本目录）执行。
>
> **维护约定（强制）**：每次更新（含重大更新）都必须同步更新 `../长期记忆/` 中相关记忆；没有同步长期记忆的变更视为未完成。详见 [长期记忆/README.md](../长期记忆/README.md)。

```bash
# 1. 安装依赖
pnpm install

# 2. 本地开发（http://localhost:4321/，默认根路径）
pnpm dev

# 3. 构建与本地预览
pnpm build
pnpm preview
```

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 生成文章索引并启动 Vite 开发服务器 |
| `pnpm dev:lan` | 同上，但先打印局域网地址（手机/平板调试用） |
| `pnpm lan:urls` | 只打印局域网可访问地址，不启动服务 |
| `pnpm build` | 同步项目数据 → 生成内容 → SSG 构建 → 生成 RSS / sitemap |
| `pnpm preview` | 预览 `dist/` 构建产物 |
| `pnpm check` | 生成内容 + `vue-tsc` 类型检查 |
| `pnpm lint` | ESLint 检查 |
| `pnpm content` | 只重建文章索引（`.content/`） |
| `pnpm sync:projects` | 手动同步项目卡片的 GitHub 元信息 |
| `pnpm postbuild` | 重新生成 RSS / sitemap / robots / 404 静态页 |

> 开发环境下 `/rss.xml` 由 Vite 中间件实时生成，不会返回 SPA 的 `index.html`。

### 局域网调试（手机 / 平板）

```bash
pnpm dev:lan            # 终端里会列出 http://<局域网IP>:4321/ 等可用地址
PORT=4400 pnpm dev:lan  # 换端口
VITE_ALLOWED_HOSTS=kingdove-pc,blog.lan pnpm dev:lan   # 额外放行主机名
```

- Vite 6+ 默认只放行 `localhost` / `*.localhost` / IP 字面量，用**机器名或 `.local` 域名**访问会被 Host 校验挡成 403 白页。`vite.config.ts` 已按「本机机器名 + `.local` `.lan` `.home.arpa` `.internal` 后缀」显式放行（没有用 `allowedHosts: true`，仍保留 DNS rebinding 防护）。
- 端口被占用时 `strictPort` 会直接报错而不是悄悄顺延到 4322，避免分享出去的链接指向空端口。
- 用 IP 地址访问最稳：部分系统的 mDNS 会把机器名解析到 docker 网桥（`172.17.x.x`）而不是局域网 IP。

## 写文章

在 `src/content/articles/` 下新建 Markdown 文件，frontmatter 由 zod schema 校验。

> 也可以不改仓库直接用网页端 Pages CMS 管理文章与封面：配置在仓库根 `.pages.yml`，使用说明、媒体上传目录与常见坑见 [docs/pagescms.md](docs/pagescms.md)。

```markdown
---
id: 15
title: 文章标题
description: 文章摘要（用于列表卡片与搜索结果）
views: 0
createTime: '2026-08-29 12:00:00'
modifiedTime: '2026-08-29 12:00:00'
cover: ['/img/articles/cover.webp']
tags: ['标签']
categories: ['分类']
---

正文支持 GFM 全语法、Shiki 代码高亮与 KaTeX 数学公式（`$...$` 行内、`$$...$$` 独立公式块）。
```

- 日期建议加引号，避免 YAML 自动转成 Date；Pages CMS 保存的未加引号日期由 schema 统一兼容
- `cover` 使用 `public/img/articles/` 下的路径（以 `/img/articles/` 开头），构建时会自动补全站点子路径；静态资源目录规范见 [docs/static-assets.md](docs/static-assets.md)
- `id` 同时决定文章详情页地址 `/article/<id>/`，请不要与已有文章重复
- `views` 字段仅为兼容旧内容保留，不再直接展示；真实浏览数由 Worker 统计（见 [docs/comments.md](docs/comments.md)）
- `categories` 会汇总成「文章分类」卡：文章页 hero 下方一条、列表页顶部一块，**默认折叠**，点击展开；一篇可填多个分类，没填的归入「随笔」
- **文章页那条只列当前文章自己的分类**（顺序照 frontmatter 里填写的来，计数是全站同分类的文章数），文章写几个就显示几个，不读全站分类清单
- 列表页那块的候选分类按文章实际内容汇总；`src/config/site.ts` 的 `articleCategories` 只决定展示顺序（列出的分类即使没有文章也会出现、计数为 0、颜色变淡）
- 新增分类不需要改代码：在 Pages CMS 的「分类」字段里填上名字，构建后文章页与列表页都会自动出现

分类卡默认折叠，点击「展开」才显示分类 chips；列表页可按分类筛选（`/article/?category=随笔`）：

<img src="assets/readme/preview-categories.webp" alt="文章详情页分类卡（展开后只显示本文分类）" width="100%"/>

<img src="assets/readme/preview-categories-list.webp" alt="文章列表页分类卡（默认折叠）" width="100%"/>

## 站点配置与部署路径

`src/config/site.ts` 集中管理站点信息，**部署路径不再写死**，构建时按以下顺序解析：

1. 环境变量 `SITE_URL` / `SITE_BASE`（显式指定，优先级最高）
2. 平台自动注入的地址：Netlify（`URL` / `DEPLOY_PRIME_URL`）、Cloudflare Pages（`CF_PAGES_URL`）、Vercel（`VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_URL`）
3. 兜底：`https://yangziyuezy.github.io` + 根路径

`SITE_BASE` 不设置、而 `SITE_URL` 带子路径时（如 `https://example.com/blog`），会自动把 `/blog` 作为部署子路径。

| 部署位置 | 需要设置 |
| --- | --- |
| 根域名 / 平台默认域名（Netlify、Cloudflare Pages、Vercel） | 无需设置（自动识别为根路径） |
| GitHub Pages 项目站点 `/ZZZBlog` | `SITE_URL=https://yangziyuezy.github.io`、`SITE_BASE=/ZZZBlog`（工作流已内置） |
| 自定义域名的子路径 | `SITE_BASE=/子路径`，`SITE_URL` 填完整地址 |

站内链接统一通过 `withBase()` 拼接子路径；RSS、sitemap、canonical、PWA `start_url` 同步使用这两个值。

```ts
export const siteConfig = {
  site: '…',   // 由 SITE_URL / 平台环境变量解析
  base: '',    // 由 SITE_BASE / SITE_URL 的子路径解析；根路径为空串
  lang: 'zh-CN',
  blogName: 'KingDove的个人博客',
  // …
} as const
```

## 数据来源与自动同步

| 数据 | 来源 | 同步方式 |
| --- | --- | --- |
| 二游资讯 / 游戏卡片 | [GameNewsPull](https://github.com/YangZiyueZY/GameNewsPull) 静态 API | 客户端按需拉取，多镜像回退 + 18 小时本地缓存（localStorage，键 `zzzblog:gamenews:v6`，缺字段的旧缓存会被判废重拉） |
| Cos 画廊 | [CosGallery](https://github.com/YangZiyueZY/CosGallery) 公开只读 API | 客户端直连（dev / preview 走 vite 代理 `/cos-api`，生产直连 `cos.ailian.kdns.fr`），首屏 feed 30 分钟本地缓存（localStorage，键 `zzzblog:cos-gallery:v1:feed:*`）、`/api/meta` 24 小时；失败显示「Cos 画廊加载失败」+ 原因与 `request_id`，429 按 `Retry-After` 倒计时重试 |
| 项目卡片元信息 | 各仓库 GitHub API | `scripts/fetch-projects.ts` 构建时拉取，写入 `src/data/projects.remote.json` |
| 工具卡片元数据 | 手工维护 | `src/data/tools.ts`；作者 / 开源仓库无可靠依据时留空，卡片显示「待补充」 |
| 静态图片 | GameNewsPull 仓库图片 | 可在二游资讯页切换图床，默认 `cdn.bili33.top` |

项目卡片同步说明：

- 静态文案、标签、语言配色维护在 `src/data/project-sources.ts`，GitHub 字段作为兜底
- `pnpm sync:projects` 可单独刷新快照；`pnpm build` 会自动执行
- 单个仓库失败（限流 / 断网 / 改名）时沿用上次快照，不会中断构建
- CI 中通过 `GITHUB_TOKEN` 认证，避免匿名接口 60 次 / 小时限制

## 项目结构

> 以下路径相对于本仓库根。`.github/`、`.pages.yml`、`.gitignore`、`README.md` 都在仓库根；`admin WebUI/` 是本地兄弟目录，不属于本仓库。

```
├── app/                      # Vue 应用
│   ├── components/           # 头部、文章卡、资讯卡片、评论组件…
│   ├── composables/          # 搜索、目录、瀑布流、滚动、文章进度、评论…
│   ├── constants/nav.ts      # 顶部导航与娱乐页签
│   ├── layouts/              # DefaultLayout（SEO / 页头页脚 / 图标变量）
│   ├── lib/                  # 内容、图床、滚动、GameNewsPull 数据层、评论 API 客户端
│   ├── pages/                # 路由页面（文章 / 工具 / 娱乐 / 更多 / 主页 / 404）
│   └── router/
├── src/
│   ├── config/site.ts        # 站点集中配置
│   ├── content/              # Markdown 文章与 zod schema
│   ├── data/                 # 项目 / 工具卡片静态数据与自动快照
│   ├── styles/               # LESS 样式（Tailwind 管工具类）
│   └── types/
├── scripts/                  # 内容构建、RSS、项目同步、PWA 图标、评论 mock、构建版本号
├── （本地兄弟目录 admin WebUI/ 独立管理后台，不属于本仓库；GitHub 私有仓库 + Cloudflare Pages 项目 adminwebui）
├── （本地兄弟目录 ZZZBlogComments/ 评论 / 浏览统计 Worker + D1，不属于本仓库）
├── public/                   # 静态资源（img/ 目录规范见 docs/static-assets.md、图标、加载动画、comments-config.json）
├── assets/readme/            # README 演示图
├── vite.config.ts            # Vite / SSG / PWA / RSS 开发中间件
└── （.github/workflows/  # GitHub Pages 部署，在仓库根；.pages.yml 为 Pages CMS 配置）
```

## 部署

构建指令与产物对所有静态平台一致：

- 构建命令：`pnpm build`
- 产物目录：`dist/`
- 项目目录：**本仓库根**——各平台面板里的 Root / Base directory 留空（或填 `/`）；GitHub 仓库根就是主博客项目，平台 dashboard 设置不在代码里，需手动确认
- Node：20.19+（CI 使用 24）

### GitHub Pages（默认）

1. Settings → Pages → Source 选择 **GitHub Actions**
2. 推送 `main` / `master` 自动构建并部署
3. 工作流内置环境变量：`SITE_URL=https://yangziyuezy.github.io`、`SITE_BASE=/ZZZBlog`、`GITHUB_TOKEN`

### Netlify / Vercel / Cloudflare Pages

导入仓库后 **Root / Base directory 留空（仓库根）**，构建命令 `pnpm build`、产物目录 `dist`；配置已随源码放在仓库根（[`netlify.toml`](netlify.toml)、[`vercel.json`](vercel.json)、[`wrangler.toml`](wrangler.toml) 的 `pages_build_output_dir = "./dist"`）。这些平台的默认域名是根路径，`SITE_URL` 会从平台环境变量自动识别，**无需额外配置**。

> **Cloudflare Pages 注意**：Git 集成时 **Root directory 留空（仓库根）**，Build command 填 `pnpm build`，Build output directory 填 `dist`；不要把「构建输出目录」留空或设为 `/`——那样部署出去的是源码里的 `index.html`（入口是 `/app/main.ts`），页面会白屏。
>
> - **Git 集成**：连仓库后，Root directory = 空，Build command = `pnpm build`，Build output = `dist`；
> - **本地直传**：在仓库根执行 `pnpm deploy:cf`（等同 `pnpm build && npx wrangler pages deploy`，由 `wrangler.toml` 指定上传 `dist`）。

### 部署在其它子路径

设置环境变量后重新构建：

```bash
SITE_URL=https://example.com SITE_BASE=/blog pnpm build
```

> 从 GitHub Pages 迁移到根域名平台后，旧的 `/ZZZBlog/...` 链接会在根路径构建的 `404.html` 里自动去掉前缀并跳转一次，无需平台重定向规则。

### 版本更新与客户端缓存

**要解决的问题**：托管方已经构建完新版本，但之前打开过站点的客户端一直显示旧内容（不清缓存就不更新）。

根因是 Service Worker 的预缓存：vite-plugin-pwa 默认把 `index.html`、`article/index.html` 等 HTML 也放进预缓存，并按 `directoryIndex='index.html'` 把 `/article/` 这类目录式 URL 改写成它，于是导航请求变成 **cache-first** —— 服务端换了、SW 没换，页面就永远拿旧 HTML。GitHub Pages 还会对所有文件固定下发 `cache-control: max-age=600`（且不接受仓库内的响应头配置），叠加成「部署后仍看到旧页面」。

**当前方案（三层配合）**：

1. **导航不吃预缓存**：`vite.config.ts` 里 `workbox.directoryIndex: null`，目录式 URL 不再命中预缓存里的 HTML，落到 `navigate` 的 NetworkFirst 上，普通刷新即可拿到服务端最新 HTML（HTML 仍留在预缓存里作离线兜底）。
2. **版本号探测**：构建时 `scripts/build-version.ts` 产出唯一版本号（CI 取 `GITHUB_SHA` 前 12 位，本地取 git 短 SHA），一路注入编译期常量 `__APP_VERSION__`，另一路写成 `dist/version.json`。客户端（`app/lib/version.ts`）在首屏、切回标签页、bfcache 恢复与每 30 分钟拉取一次 `version.json?t=<时间戳>`（`?t=` 打穿 CDN 边缘缓存），不一致就弹出底部提示条。
3. **确认刷新**：点「立即刷新」→ 注销所有 Service Worker → 清空 Cache Storage → 带 `?v=<版本号>` 重载，绕开 HTTP / CDN 缓存。`sessionStorage` 记录已处理版本，避免重载后再次判定不一致造成死循环。

**注意**：这套逻辑跑在旧版本 JS 里，所以**第一次发布本机制时，已打开过站点的客户端仍需手动刷新一次**才会进入新逻辑。

**本地怎么验**：

```bash
# 提示条样式 / 交互（dev 无 SW，验证不了缓存层）
VERSION_OVERRIDE=demo pnpm dev:lan        # /version.json 返回 demo → 页面弹提示条

# 真实的 SW + 缓存链路（必须用构建产物）
SITE_BASE=/ZZZBlog SITE_URL=https://yangziyuezy.github.io pnpm build && pnpm preview   # :4174/ZZZBlog/
```

改一篇文章 → 重新构建 → 不硬刷，等提示条出现 → 点「立即刷新」→ 内容变新，地址栏带 `?v=`（版本对上后会自动抹掉）。

## 评论系统（Cloudflare Workers + D1）

文章详情页底部的评论区参考 [anghunk/cwd](https://github.com/anghunk/cwd) 的思路，后端自托管在 Cloudflare。

<img src="assets/readme/preview-comments.webp" alt="文章详情页底部的评论区（桌面端）" width="100%"/>

<img src="assets/readme/preview-turnstile.webp" alt="主题化 Cloudflare Turnstile 验证条" width="100%"/>

<img src="assets/readme/preview-admin.webp" alt="独立评论管理后台 admin.sumuxi.cfd" width="100%"/>


- `../ZZZBlogComments/`：独立子项目，零依赖 Worker + D1，存评论 / 点赞 / 限流；接口契约见 [docs/comments-api.md](docs/comments-api.md)
- 前台：`app/components/comments/` + `src/styles/comments.less`，与文章页同一套深色 / 酸性黄视觉
- 功能：嵌套回复、点赞、最新 / 最热排序、分页、站长标识、待审核开关、蜜罐与频率限制、Turnstile 人机验证
- 后台：独立 Pages 站点 `https://admin.sumuxi.cfd/`（项目 `adminwebui`，已关联 GitHub 私有仓库 `YangZiyueZY/adminWebUI`，源码在本地兄弟目录 `../admin WebUI/`，**不在本仓库**；推送到该仓库 `main` 即自动部署），用 `ADMIN_TOKEN` 登录，支持评论审核与浏览统计修正
- 配置：`public/comments-config.json` 可覆盖 Worker 域名（默认评论 `https://comments.ailian.kdns.fr`、浏览 `https://views.ailian.kdns.fr`），改完重新部署静态站即可

本地不部署 Worker 也能看 UI：`pnpm comments:mock` 起一个内存 mock，再 `pnpm dev`。
完整部署步骤、管理员接口与排障见 [docs/comments.md](docs/comments.md)。

## 技术栈

- [Vue 3](https://vuejs.org) + [vue-router](https://router.vuejs.org) — 页面与路由
- [Vite 8](https://vite.dev) + [vite-ssg](https://github.com/antfu/vite-ssg) — 构建期预渲染
- [TypeScript 5](https://www.typescriptlang.org) + `vue-tsc` — 全量类型检查
- [Tailwind CSS 3](https://tailwindcss.com) + [Less](https://lesscss.org) — 工具类与定制样式
- [Shiki](https://shiki.style) / [KaTeX](https://katex.org) / [remark](https://remark.js.org) — Markdown 渲染
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app) — PWA 与离线缓存
- [feed](https://github.com/jpmonette/feed) — RSS 生成
- [zod](https://zod.dev) — frontmatter 校验
- [Zenless UI](https://chrischan13.github.io/zenless-ui/) — 仿绝区零 Vue 3 组件库（全局注册；本站使用本地维护分支 `ZZZLibraryUI` 的 `1.0.8-zzz.1` vendor tarball，已含 SSR 修复、类型与主题 preset，用法见 [docs/zenless-ui.md](docs/zenless-ui.md)）
- [sharp](https://sharp.pixelplumbing.com) — 构建期图片处理
- [Cloudflare Workers](https://workers.cloudflare.com) + [D1](https://developers.cloudflare.com/d1/) — 评论后端与数据库

## 参考与致谢

- [Yang-ZhiHang/z-blog](https://github.com/Yang-ZhiHang/z-blog) — 本项目的前身（v1，Vue3 + Nuxt）
- [YunYouJun/valaxy](https://github.com/YunYouJun/valaxy) — 站点集中配置（`site.ts`）的设计参考
- [KawaYiLab/InterKnot-Web](https://github.com/KawaYiLab/InterKnot-Web) — 绳网界面风格的参考来源
- [YangZiyueZY/GameNewsPull](https://github.com/YangZiyueZY/GameNewsPull) — 二游资讯数据与影像资源
- [interk.net](https://interk.net) — 首屏加载画面与下拉框样式的参考
- [anghunk/cwd](https://github.com/anghunk/cwd) — 评论区功能与接口设计的参考
- [oil-oil/beautify-github-readme](https://github.com/oil-oil/beautify-github-readme) — README 的编写方法论来源

## License

[Apache-2.0](LICENSE)
