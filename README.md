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
| `/article/` | 文章瀑布流列表，封面懒加载 + 加载动画 |
| `/article/:id/` | 文章详情：目录联动、阅读进度、图片预览、代码复制、上下篇 |
| `/entertainment/` | 娱乐：「游戏」与「二游资讯」两个标签页 |
| `/about/` | 更多：友链、工具、站点入口 |
| `/profile/` | 个人主页：名片横幅、项目、徽章、画廊、工具 |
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
- PWA：可安装、预缓存产物、页面 NetworkFirst 运行时缓存，支持离线阅读

### 娱乐 · 二游资讯

- 数据来自 [GameNewsPull](https://github.com/YangZiyueZY/GameNewsPull) 的静态 API：最新 50 条官方动态 + 游戏元信息 + 官方影像
- 固定 7 家厂商页签，默认「米哈游」，支持 `#publisher=<key>` 深链（如 `/entertainment/?tab=news#publisher=mihoyo`）
- 每个游戏一张卡片：当前 / 下一版本、卡池角色、当前活动、角色生日、最新动态（列表可滚动）、官方影像（最多 4 部）
- 官方影像支持站内弹层预览（B 站播放器 iframe），并提供外链兜底
- 图片图床可切换：哔33 CDN（默认）/ jsd.onmicrosoft.cn / jsdmirror.com / jsdmirror.cn / 直连 GitHub，选择保存在 `localStorage`
- 卡片使用瀑布流布局，长短卡片不再互相留白

### 站点工程

- 站点信息集中配置（`src/config/site.ts`）：站点名、域名、子路径、作者信息一处修改全局生效
- 项目卡片的协议、更新时间、star、fork 在构建时自动同步 GitHub，失败时沿用上次快照
- 全局滚动容器：文档本身不滚动，移动端浏览器地址栏不会随滚动收起，`100vh` 不再抖动
- 首屏加载动画（深色底 + 右下角角色动画），挂载完成后淡出
- RSS、sitemap、robots、canonical、JSON-LD 结构化数据开箱即用
- 支持 Pages CMS 在网页端管理文章与封面

## 快速开始

环境要求：Node.js 20+、pnpm 10。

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

在 `src/content/articles/` 下新建 Markdown 文件，frontmatter 由 zod schema 校验：

```markdown
---
id: 15
title: 文章标题
description: 文章摘要（用于列表卡片与搜索结果）
views: 0
createTime: '2026-08-29 12:00:00'
modifiedTime: '2026-08-29 12:00:00'
cover: ['/img/cover.webp']
tags: ['标签']
categories: ['分类']
---

正文支持 GFM 全语法、Shiki 代码高亮与 KaTeX 数学公式（`$...$` 行内、`$$...$$` 独立公式块）。
```

- 日期建议加引号，避免 YAML 自动转成 Date；Pages CMS 保存的未加引号日期由 schema 统一兼容
- `cover` 使用 `public/img/` 下的路径（以 `/img` 开头），构建时会自动补全站点子路径
- `id` 同时决定文章详情页地址 `/article/<id>/`，请不要与已有文章重复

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
| 二游资讯 / 游戏卡片 | [GameNewsPull](https://github.com/YangZiyueZY/GameNewsPull) 静态 API | 客户端按需拉取，多镜像回退 + 15 分钟会话缓存 |
| 项目卡片元信息 | 各仓库 GitHub API | `scripts/fetch-projects.ts` 构建时拉取，写入 `src/data/projects.remote.json` |
| 静态图片 | GameNewsPull 仓库图片 | 可在二游资讯页切换图床，默认 `cdn.bili33.top` |

项目卡片同步说明：

- 静态文案、标签、语言配色维护在 `src/data/project-sources.ts`，GitHub 字段作为兜底
- `pnpm sync:projects` 可单独刷新快照；`pnpm build` 会自动执行
- 单个仓库失败（限流 / 断网 / 改名）时沿用上次快照，不会中断构建
- CI 中通过 `GITHUB_TOKEN` 认证，避免匿名接口 60 次 / 小时限制

## 项目结构

```
├── app/                      # Vue 应用
│   ├── components/           # 头部、文章卡、资讯卡片、影像播放层…
│   ├── composables/          # 搜索、目录、瀑布流、滚动、文章进度…
│   ├── constants/nav.ts      # 顶部导航与娱乐页签
│   ├── layouts/              # DefaultLayout（SEO / 页头页脚 / 图标变量）
│   ├── lib/                  # 内容、图床、滚动、GameNewsPull 数据层
│   ├── pages/                # 路由页面（文章 / 娱乐 / 更多 / 主页 / 404）
│   └── router/
├── src/
│   ├── config/site.ts        # 站点集中配置
│   ├── content/              # Markdown 文章与 zod schema
│   ├── data/                 # 项目卡片静态数据与自动快照
│   ├── styles/               # LESS 样式（Tailwind 管工具类）
│   └── types/
├── scripts/                  # 内容构建、RSS、项目同步、PWA 图标
├── public/                   # 静态资源（图片、图标、加载动画）
├── assets/readme/            # README 演示图
├── vite.config.ts            # Vite / SSG / PWA / RSS 开发中间件
└── .github/workflows/        # GitHub Pages 部署
```

## 部署

构建指令与产物对所有静态平台一致：

- 构建命令：`pnpm build`
- 产物目录：`dist/`
- Node：20.19+（CI 使用 24）

### GitHub Pages（默认）

1. Settings → Pages → Source 选择 **GitHub Actions**
2. 推送 `main` / `master` 自动构建并部署
3. 工作流内置环境变量：`SITE_URL=https://yangziyuezy.github.io`、`SITE_BASE=/ZZZBlog`、`GITHUB_TOKEN`

### Netlify / Vercel / Cloudflare Pages

导入仓库即可，构建命令 `pnpm build`、产物目录 `dist`；仓库已附带 [`netlify.toml`](netlify.toml)、[`vercel.json`](vercel.json)，Cloudflare Pages 可直接使用根目录的 [`wrangler.toml`](wrangler.toml)（`pages_build_output_dir = "./dist"`）。这些平台的默认域名是根路径，`SITE_URL` 会从平台环境变量自动识别，**无需额外配置**。

> **Cloudflare Pages 注意**：不要直接上传仓库根目录，也不要把「构建输出目录」留空或设为 `/`——那样部署出去的是源码里的 `index.html`（入口是 `/app/main.ts`），页面会白屏。正确做法二选一：
>
> - **Git 集成**：连仓库后，Build command 填 `pnpm build`，Build output directory 填 `dist`，Root directory 留空；
> - **本地直传**：`pnpm deploy:cf`（等同 `pnpm build && npx wrangler pages deploy`，由 `wrangler.toml` 指定上传 `dist`）。

### 部署在其它子路径

设置环境变量后重新构建：

```bash
SITE_URL=https://example.com SITE_BASE=/blog pnpm build
```

> 从 GitHub Pages 迁移到根域名平台后，旧的 `/ZZZBlog/...` 链接会在根路径构建的 `404.html` 里自动去掉前缀并跳转一次，无需平台重定向规则。

## 技术栈

- [Vue 3](https://vuejs.org) + [vue-router](https://router.vuejs.org) — 页面与路由
- [Vite 8](https://vite.dev) + [vite-ssg](https://github.com/antfu/vite-ssg) — 构建期预渲染
- [TypeScript 5](https://www.typescriptlang.org) + `vue-tsc` — 全量类型检查
- [Tailwind CSS 3](https://tailwindcss.com) + [Less](https://lesscss.org) — 工具类与定制样式
- [Shiki](https://shiki.style) / [KaTeX](https://katex.org) / [remark](https://remark.js.org) — Markdown 渲染
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app) — PWA 与离线缓存
- [feed](https://github.com/jpmonette/feed) — RSS 生成
- [zod](https://zod.dev) — frontmatter 校验
- [sharp](https://sharp.pixelplumbing.com) — 构建期图片处理

## 参考与致谢

- [Yang-ZhiHang/z-blog](https://github.com/Yang-ZhiHang/z-blog) — 本项目的前身（v1，Vue3 + Nuxt）
- [YunYouJun/valaxy](https://github.com/YunYouJun/valaxy) — 站点集中配置（`site.ts`）的设计参考
- [KawaYiLab/InterKnot-Web](https://github.com/KawaYiLab/InterKnot-Web) — 绳网界面风格的参考来源
- [YangZiyueZY/GameNewsPull](https://github.com/YangZiyueZY/GameNewsPull) — 二游资讯数据与影像资源
- [interk.net](https://interk.net) — 首屏加载画面与下拉框样式的参考
- [oil-oil/beautify-github-readme](https://github.com/oil-oil/beautify-github-readme) — README 的编写方法论来源

## License

[Apache-2.0](LICENSE)
