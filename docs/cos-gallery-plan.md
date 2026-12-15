# Cos 画廊页签 · 实现计划

> 状态：**待确认**（第一阶段只输出计划，未开始写业务代码）
> 目标版本：娱乐页第三页签「Cos画廊」，数据对接 [YangZiyueZY/CosGallery](https://github.com/YangZiyueZY/CosGallery) v1 API。

---

## 1. 目标

在 `/entertainment/` 的「二游资讯」右侧新增「Cos画廊」页签：

1. 数据来自 CosGallery 公开只读 API（米游社 / 森空岛 / 库街区，8 款游戏）；
2. 瀑布流展示，**每个帖子一张卡片**；
3. 视觉沿用本站既有主题（黑底 + 酸性黄 #f1d801 + 绿 #6bbd00 + 斜切斜体 + `//` 标签）；
4. 图片加载动画**直接复用**「二游资讯」的 `zzz-loading` 雪碧图动画，不新增任何动画；
5. 不改变「游戏」「二游资讯」两个既有页签的功能与样式。

---

## 2. 现状勘查

### 2.1 技术栈

| 项 | 事实 |
|---|---|
| 框架 | Vue 3.5 + Vite 8 + vite-ssg（构建期预渲染） |
| 语言 | TypeScript（`vue-tsc --noEmit` 校验） |
| 样式 | Less（`src/styles/*.less`）+ Tailwind 少量原子类 |
| 组件库 | zenless-ui（当时为 1.0.7；2026-12-15 已升级为本地维护分支 `ZZZLibraryUI` 1.0.8-zzz.1，仍用 `ZButton/ZTag/ZDropdown/ZPattern/ZIcon/ZLink`） |
| 部署 | GitHub Pages（默认）/ CF Pages / Netlify / Vercel / Firebase，**纯静态**，无服务端 |

### 2.2 相关文件

| 文件 | 作用 | 本次动作 |
|---|---|---|
| `app/pages/EntertainmentPage.vue` | 娱乐页；`activeTab` + `v-show` 面板 + `?tab=news` 深链 | 修改（加第三面板） |
| `app/constants/nav.ts` | `EntertainmentTabKey` 与 `entertainmentTabs` | 修改（加 `cos`） |
| `app/components/EntTabs.vue` | 页签渲染（`v-for`，无键盘方向键） | **不改**（数组驱动自动扩展） |
| `app/components/news/NewsFeed.vue` | 二游资讯面板：骨架 / 错误 / 空态 / 懒加载 | 参考，不改 |
| `app/components/news/GameCard.vue` | 图片占位动画的实际用法 | 参考，不改 |
| `app/composables/useCardMasonry.ts` | 卡片瀑布流（`grid-auto-rows` + `ResizeObserver`） | **复用** |
| `src/styles/components.less:417-467` | `.cover-loading` / `.cover-loading-anim` / `@keyframes zzz-loading-loop` | **复用动画** |
| `app/layouts/DefaultLayout.vue:29-36` | 注入 `--icon-zzz-loading` CSS 变量 | **复用** |
| `src/styles/news.less` | 二游资讯样式（`.news-*` / `.game-*`） | 不改 |
| `src/styles/components.less:2363-2496` | `.ent-tabs` / `.ent-tab` 胶囊页签 | 微调（窄屏溢出） |
| `vite.config.ts` | dev/preview、PWA、SSG 配置 | 修改（加 dev 代理） |

### 2.3 既有可复用资产

- **图片加载动画（硬性要求）**：`.cover-loading` + `.cover-loading-anim`，
  背景图 `var(--icon-zzz-loading)`（`/icon/zzz-loading.webp` 雪碧图），
  关键帧 `zzz-loading-loop 0.5s steps(30) infinite`（`components.less:459`，**全局唯一一份**）。
  新卡片沿用同一套 class / 变量 / 关键帧，**绝不新写 keyframes**。
- **瀑布流**：`useCardMasonry(gridRef, source)`，二游资讯在用；新网格直接调用。
- **视觉语言**：`.news-toolbar` 工具条、`.news-vendors` 细线页签、`.news-state` 状态块、
  `.news-skeleton` 骨架、`ZTag` 胶囊、`//` kicker、斜体 900 标题。

---

## 3. 外部接口（已实测）

### 3.1 基址与鉴权

- 基址：`https://cos.ailian.kdns.fr`（Worker 同时托管前端与 `/api/*`）
- 鉴权：**无**。全 GET、只读、公开。
- 限流：`120 req / 60s / IP`（响应头 `X-RateLimit-*`，超限 429 + `Retry-After`）。
- 错误体：`{ detail, code, request_id }`；code 取值
  `bad_request / not_found / rate_limited / upstream_error / upstream_unavailable / internal_error`。

### 3.2 用到的两个接口

`GET /api/meta`（缓存 24h）：`providers[].games[].sources[]`，即「哪款游戏支持哪些来源」的唯一真源。

`GET /api/feed` 参数：`provider`（默认 miyoushe）、`game`、`source`（默认 hot）、`cursor`、`count`、`refresh`。

响应关键字段：

```jsonc
{
  "provider": "miyoushe", "game": "原神", "source": "hot",
  "next_cursor": "2", "has_more": true,
  "fetched_at": "2026-12-11T00:14:33+08:00", "cache": "HIT",
  "posts": [{
    "post_id": "80161514", "provider": "miyoushe",
    "post_url": "https://www.miyoushe.com/ys/article/80161514",
    "title": "…", "author": "…", "created_at": 1796907915,
    "cover": "https://upload-bbs.miyoushe.com/…jpg",
    "images": [{ "url": "…", "width": null, "height": null }],
    "image_count": 6
  }]
}
```

### 3.3 实测得到的关键事实（直接影响设计）

| 事实 | 实测值 | 设计结论 |
|---|---|---|
| 每页帖子数 | 米游社 20、库街区 20、森空岛 10 | 一页约 10–20 张卡；首屏 1 页 |
| 翻页 | `next_cursor` + `has_more`（米游社热门是页码 `"2"`，最新是长游标） | 只认 `cursor`/`has_more`，不自己推算页码 |
| 图片体积 | 原图 **5,642,969 B**；`?x-oss-process=image/resize,w_640/format,webp` 后 **54,588 B** | **必须走缩略图**，否则 20 张卡 = 上百 MB |
| 缩略图支持 | `upload-bbs.miyoushe.com` `upload-bbs.mihoyo.com` `prod-alicdn-community.kurobbs.com` 支持；`bbs.hycdn.cn`（森空岛）不支持 | 白名单主机才拼参数，其余原样 |
| 缺封面 | 库街区热门 20 帖中 5 帖 `cover` 为空且无 `images` | 必须有「无图文字卡」降级 |
| 图片 CORS | 米游社 `*`、库街区 `*`；森空岛无 | `<img>` 不需要 CORS，画廊不受影响；**不做** canvas/下载功能 |
| 来源可用性 | `崩坏3 curated` 当前返回 502 `upstream_error`（"精品接口暂不可用"） | 来源按 `/api/meta` 动态渲染；该源失败只提示该源，不拖垮整页 |
| 时间 | `created_at` 为秒级时间戳 | 前端格式化，展示「12-10」/「3 天前」 |

---

## 4. 关键约束：跨域（**需要你拍板**）

实测：CosGallery 的 CORS 是白名单，部署值只有自己的域名
（`worker/wrangler.toml`：`CORS_ORIGINS = "https://cos.ailian.kdns.fr"`）。
带其它 `Origin` 请求时响应**没有** `Access-Control-Allow-Origin`，浏览器会拦截 JSON 读取
（图片不受影响）。本站是纯静态站，没有自带服务端。

因此「怎么连」有三种形态：

| 方案 | 做法 | 代价 | 适用 |
|---|---|---|---|
| **A. 放行本站 origin**（推荐） | 在 CosGallery 的 `CORS_ORIGINS` 追加本站域名（如 `https://yangziyuezy.github.io,https://yangziyue.web.app`），重新部署 | 改另一个仓库的一行配置 + 重部署 | 全平台、数据实时、零中间层 |
| **B. 本站自建反代** | 加 `functions/api/cos/[[path]].ts`（CF Pages Functions） | 仅 CF Pages 部署生效；GitHub Pages / Netlify / Vercel 会 404 | 只在 CF Pages 上线时可用 |
| **C. 构建期快照** | `scripts/fetch-cosgallery.ts` 构建时抓前 N 页写入 `public/data/cos-gallery.json` | 数据固定在构建时刻，需定期重建 | 全平台可用，作为兜底 |

**推荐组合：A（主）+ C（兜底）**，再加本地 `vite` dev 代理（`/cos-api` → 官方 API），
这样开发/验收不依赖对方配置改动，线上优先实时、断网/被限流时回落快照并标注「离线快照」。

> 若你不希望动 CosGallery 的部署，则只能走 C（或 B + 只在 CF Pages 上线），实时性会打折。

---

## 5. UI 设计

### 5.1 面板结构（自上而下）

```
┌ 工具条 ─────────────────────────────────────────────┐
│ ● 共 N 帖 · 米游社/原神/热门 · 更新于 12-11 00:14  [刷新] │
└─────────────────────────────────────────────────────┘
┌ 筛选 ───────────────────────────────────────────────┐
│ 游戏 [原神 ▾]  来源  热门 最新 日榜 周榜 月榜 …       │  ← 来源按 meta 动态出
└─────────────────────────────────────────────────────┘
┌ 瀑布流（auto-fill + 卡片跨行） ───────────────────────┐
│ [卡] [卡] [卡]                                       │
│ [卡] [卡] [卡]     …                                 │
│            ↓ 自动加载更多                            │
└─────────────────────────────────────────────────────┘
```

- 工具条与 `.news-toolbar` 同一配方：小字灰、绿点、右侧细边框按钮，只是类名改为 `.cos-*`。
- 游戏用 `ZDropdown`（按厂商分组：米游社 5 款 / 森空岛 2 款 / 库街区 1 款），避免 8 个胶囊挤成两行。
- 来源用细线页签（`.news-vendors` 的骨架），支持 ←/→/Home/End 键盘切换；只渲染该游戏 `meta` 里真实支持的来源。
- 窄屏（≤767px）：工具条换行、筛选横向可滚（隐藏滚动条）、瀑布流两列。

### 5.2 卡片（每个帖子一张）

```
┌─────────────────────────┐
│  [zzz-loading 占位]      │  ← 竖版封面 3:4，加载完成淡入；失败/无图 → 纹理底 + 首字
│              [×6]       │  ← 图片张数角标（image_count）
├─────────────────────────┤
│ ● 米游社 · 原神          │  ← 来源色点 + 厂商 + 游戏
│ 奥黛塔～快来陪我堆个…     │  ← 标题 2 行截断，斜体 800
│ 魔法少女恰菌 · 12-10     │  ← 作者 + 时间
└─────────────────────────┘
```

- 整卡为 `<a target="_blank" rel="noopener noreferrer">` 指向 `post_url`（不做站内详情，避免二级接口又被 CORS 卡）。
- hover：描边点亮 `#f1d801` + 上移 2px + 封面轻微放大（与 `.more-card` 同手感），**不新增动画关键帧**。
- 来源色：米游社 `#f1d801` / 森空岛 `#6bbd00` / 库街区 `#4663fd`（取自站内已有色板）。
- 封面：`loading="lazy" decoding="async" referrerpolicy="no-referrer"`，缩略图 640w webp。
- 无封面帖：黑底 + 斜纹（`ZPattern type="stripes"`）+ 标题首字 + 「无配图」角标，仍是同尺寸卡片，瀑布流不断层。

### 5.3 状态

| 状态 | 呈现 |
|---|---|
| 首屏加载 | 6 张骨架卡（`.cos-skeleton`，灰块 + 顶部 zzz-loading），与 `.news-skeleton` 同风格 |
| 空数据 | 「这家厂商暂时没有作品」+ 建议换来源 |
| 请求失败 | 标题 + 原因（CORS/限流/上游不可用）+ `request_id` + [重试] |
| 429 | 「请求太频繁，N 秒后自动重试」+ `Retry-After` 倒计时 |
| 加载更多中 | 网格下方细条 + zzz-loading，不遮挡已有卡片 |
| 到底 | `// END OF FEED` + 「已展示 N 个帖子 · 去 CosGallery 看更多 ↗」 |
| 快照兜底 | 顶部细条：「接口暂不可用，展示的是构建时快照（YYYY-MM-DD）」 |

---

## 6. 交互与分页规则（填补「待补充」）

1. **分页**：首屏取 1 页（约 20 帖）；`next_cursor` 翻页，`has_more=false` 即到底。
2. **自动加载**：网格底部放 sentinel，`IntersectionObserver`（rootMargin 400px）触发下一页；
   带并发锁 + 错误熔断（失败后不再自动重试，只留 [加载更多] 按钮）。
3. **去重**：`${provider}:${post_id}` 集合去重（翻页游标可能重叠）。
4. **切换筛选**：清列表 + 重置游标 + 回到面板顶部；筛选写入 URL `?tab=cos&game=原神&source=hot`（`replaceState`，不产生历史记录），支持分享/刷新还原。
5. **刷新**：`refresh=1` 绕过服务端缓存（仍受 10s 客户端超时与 429 保护）。
6. **缓存**：首屏结果写 `localStorage`（键 `zzzblog:cos-gallery:v1`，TTL 30 分钟，按 `provider|game|source` 分桶）；
   过期先渲染旧值再后台刷新；失败回退旧值并标 stale。
7. **预热**：不做全站 idle 预热（避免和二游资讯抢请求）；改为**首次 hover/focus「Cos画廊」页签**时预取 `/api/meta`，点开即用。
8. **限制**：单页最多 20 帖，最多翻到 `has_more=false`；单次请求 10s 超时、最多 2 次自动重试（指数退避 400/900ms，仅网络错误）。

---

## 7. 数据层设计

```ts
// src/types/cosgallery.ts（契约）
export interface CosSourceMeta { id: string; label: string }
export interface CosGameMeta { id: string; name: string; aliases: string[]; sources: CosSourceMeta[] }
export interface CosProviderMeta { id: string; name: string; games: CosGameMeta[] }
export interface CosMeta { app: string; version: string; api_version: string; providers: CosProviderMeta[] }
export interface CosImage { url: string; width: number | null; height: number | null }
export interface CosPost {
  post_id: string; provider: string; post_url: string; title: string; author: string
  created_at: number; cover: string; images: CosImage[]; image_count: number
}
export interface CosFeed {
  provider: string; game: string; source: string; cursor: string | null
  next_cursor: string | null; has_more: boolean; fetched_at: string
  cache: string; posts: CosPost[]
}
```

`app/lib/cosgallery.ts`（纯函数 + 请求层，无 Vue 依赖，便于复用/测试）：

- `COS_API_BASE`：`DEV → '/cos-api'`（vite 代理）；`PROD → import.meta.env.VITE_COS_API_BASE || 'https://cos.ailian.kdns.fr'`
- `loadCosMeta()` / `loadCosFeed({ provider, game, source, cursor, refresh })`
- `CosApiError`：`status / code / detail / requestId / retryAfter`，`display` 拼中文说明
- `thumbUrl(url, 640)`：主机白名单 + `x-oss-process`
- `coverOf(post)`：`cover || images[0].url || ''`
- `formatCosTime(ts)`：今天/昨天/MM-DD
- `providerAccent(id)`：三个来源色
- 缓存读写：`readFeedCache / writeFeedCache`（localStorage + TTL + 结构校验，坏缓存自动丢弃）

---

## 8. 文件清单

### 新增

| 文件 | 职责 |
|---|---|
| `src/types/cosgallery.ts` | API 类型契约 |
| `app/lib/cosgallery.ts` | 请求层、错误模型、缩略图、时间/配色、本地缓存 |
| `app/components/cos/CosGallery.vue` | 面板：状态机、筛选、分页、URL 同步、状态展示 |
| `app/components/cos/CosFilters.vue` | 游戏下拉 + 来源细线页签 + 键盘导航 |
| `app/components/cos/CosCard.vue` | 单帖卡片（封面占位动画、角标、无图降级） |
| `src/styles/cos.less` | 全部 `.cos-*` 样式（复用 `.cover-loading` 与 `zzz-loading-loop`） |
| `scripts/fetch-cosgallery.ts`（方案 C 时） | 构建期抓取快照 |
| `public/data/cos-gallery.json`（方案 C 时） | 快照兜底数据 |
| `docs/cos-gallery-plan.md` | 本计划（留档） |

### 修改

| 文件 | 改动 |
|---|---|
| `app/constants/nav.ts` | `EntertainmentTabKey` 加 `'cos'`；`entertainmentTabs` 加 `{ key: 'cos', title: 'Cos画廊' }` |
| `app/pages/EntertainmentPage.vue` | `defineAsyncComponent` 懒加载 `CosGallery`；`cosMounted`；`?tab=cos` 深链；切页签时同步地址栏（保持 `?tab=news` 与 `#publisher=` 现有语义不变） |
| `src/styles/index.less` | `@import './cos.less'` |
| `src/styles/components.less` | `.ent-tabs` 加 `overflow-x: auto` + 隐藏滚动条（320px 窄屏容纳 3 个页签）；其余不动 |
| `vite.config.ts` | `server.proxy` / `preview.proxy`：`'/cos-api'` → `https://cos.ailian.kdns.fr`，`rewrite` 去掉前缀 |
| `README.md` | 「数据来源与自动同步」表加一行 CosGallery；娱乐页说明补第三页签 |
| `package.json`（方案 C 时） | 加 `sync:cos`，`build` 前执行 |

### 明确不动

`EntTabs.vue`（`v-for` 自动扩展）、`components/news/*`、`src/styles/news.less`、
`useCardMasonry.ts`、`imageCdn.ts`、二游资讯的缓存与深链逻辑。

---

## 9. 实施步骤（第二阶段）

1. **契约先行（我）**：写 `src/types/cosgallery.ts` + 空实现签名，作为两条并行线的接口基线。
2. **并行开发**：
   - 数据线：`app/lib/cosgallery.ts`（含缓存、错误、缩略图）。
   - 视图线：`CosGallery.vue / CosFilters.vue / CosCard.vue / cos.less`（用假数据/假接口先跑通视觉）。
3. **集成**：`nav.ts` → `EntertainmentPage.vue` → `index.less` → `vite.config.ts` → `README.md`。
4. **联调**：dev 代理拉真实数据，跑通首屏/翻页/切筛选/错误态。
5. **验收**：类型检查、lint、生产构建、1440/390 截图、二游资讯回归。
6. **交付**：改动清单 + 截图 + 已知限制。

---

## 10. 子智能体分工（确认后启用）

| 角色 | 名称 | 写入范围（互不重叠） | 任务 |
|---|---|---|---|
| 数据 | `cos-data` | `app/lib/cosgallery.ts` | 按契约实现请求层、错误映射、缩略图、缓存、格式化 |
| 视图 | `cos-ui` | `app/components/cos/**`、`src/styles/cos.less` | 面板/筛选/卡片/样式；复用 `useCardMasonry` 与 `.cover-loading` |
| 集成 | `cos-wire` | `app/constants/nav.ts`、`app/pages/EntertainmentPage.vue`、`src/styles/index.less`、`vite.config.ts`、`README.md` | 页签、面板挂载、深链、样式入口、dev 代理、文档；依赖前两人完成 |
| 验收 | 我（lead） | 只读 + 修 bug | 审 diff、`pnpm check/lint/build`、CDP 截图、回归 |

依赖：`cos-data` 与 `cos-ui` 并行 → `cos-wire`（blocked_by 前两者）→ 我验收。
每张任务卡写明写入范围与验收标准；出现交叉改动先回到我这里协调。

---

## 11. 验收与回归

| 项 | 方法 |
|---|---|
| 类型 | `pnpm check`（`vue-tsc --noEmit`）0 error |
| 规范 | `pnpm lint` 0 error |
| 构建 | `pnpm build` 成功；`dist/entertainment/index.html` 含「Cos画廊」页签且无 hydration 警告 |
| 视觉 | CDP 截图（`artifacts/tools-visual/cdp.mjs` 可复用）1440×900 / 390×844：三页签首屏、瀑布流、加载更多、空/错/限流态 |
| 动画 | 慢网（CDP 限速）下封面出现 zzz-loading 并淡入；卡片高度变化后瀑布流自动重排 |
| 性能 | 首屏 20 张卡走 640w webp；Network 面板确认单图 ≲ 80KB |
| 回归 | 「游戏」「二游资讯」两页签截图 before/after 对比无差异；`?tab=news`、`#publisher=xxx` 行为不变 |
| 控制台 | 无 error；CORS 失败时只有一条可读提示 |

---

## 12. 风险与不做的事

**风险**
1. CORS 未放行 → 面板报错（方案 A 未落地时的唯一硬阻塞）；已有明确文案 + 快照兜底。
2. 上游 502/429 → 局部提示、不拖垮整页；`Retry-After` 倒计时。
3. 库街区约 25% 帖子无图 → 文字卡降级，避免瀑布流断层。
4. 森空岛无 CORS → 只影响 canvas/下载，画廊不涉及。
5. 3 个页签在 320px 窄屏溢出 → `.ent-tabs` 横向滚动兜底。
6. SSG/hydration → 面板默认不渲染（`activeTab` 首屏固定 `games`），与现有二游资讯同一策略。

**本次不做**
- 站内灯箱 / 收藏 / 原图下载（需二级接口 + IndexedDB，列入 v2）
- 关键字搜索（`source=search`，v2）
- 修改 CosGallery 仓库代码（除非你确认改 `CORS_ORIGINS`）
- 任何对「游戏」「二游资讯」页签的重构

---

## 13. 待确认

1. **接入方式**：A（推荐，放行本站 origin + dev 代理）/ B（CF Pages 反代）/ C（构建快照兜底）——选哪个？是否同意 A + C 组合？
2. **卡片点击**：打开原帖新标签页（推荐）还是站内灯箱（v2）？
3. **默认筛选**：米游社 · 原神 · 热门（推荐）还是「最新」优先？
4. **加载更多**：自动无限滚动 + 按钮兜底（推荐）还是纯按钮？
5. 若选 A，需要你提供的**线上域名清单**（GitHub Pages / Firebase / 自定义域名），以及是否授权我改 CosGallery 的配置。
---

## 14. 最终实现（v2，已交付）

> 按验收反馈对 v1 做了重做，下面是最终形态，与前面计划的差异以此为准。

### 14.1 与计划的差异

| 项 | 计划 v1 | 最终 v2 |
|---|---|---|
| 游戏筛选 | ZDropdown 下拉（按厂商分组） | **三级胶囊子标签页**：数据源（米游社/森空岛/库街区）→ 游戏 → 榜单；整块可折叠；roving tabindex + ←/→/Home/End |
| 卡片 | 一帖一卡，只显示封面 | **一帖一卡，卡内展示帖子全部图片**：1 张整宽 3:4 / 2 张两列 3:4 / ≥3 张首图整宽 + 其余两列 1:1；每图独立收藏 + 下载 |
| 点击行为 | 整卡新标签打开原帖 | 点图开 **灯箱**；原帖链接只留在标题与灯箱里 |
| 新能力 | 无 | **灯箱**（原图、←/→、Esc、遮罩关闭、收藏、下载、原帖、原图、滚动锁、焦点还原）+ **收藏**（IndexedDB，主键=图片 URL，复用 CosGallery 逻辑）+ **下载**（米游社/库街区 blob 直下、森空岛 /api/download 中转）+ 轻量 toast |
| 图片加载动画 | 复用 zzz-loading | 不变；卡片首图 scale(.62)、小图 scale(.42)；灯箱 Teleport 后显式补 --icon-zzz-loading 变量 |

### 14.2 最终文件

新增：
- src/types/cosgallery.ts、app/lib/cosgallery.ts（API 客户端 / 缓存 / 缩略图 / 错误模型）
- app/lib/cosFavorites.ts（IndexedDB 库 zzzblog-cosgallery，表 favorites，主键=图片 URL）、app/lib/cosDownload.ts、app/lib/cosToast.ts
- app/components/cos/CosGallery.vue / CosFilters.vue / CosCard.vue / CosLightbox.vue
- src/styles/cos.less（面板骨架）/ cos-filters.less / cos-card.less / cos-lightbox.less

修改：
- app/constants/nav.ts（第三页签）、app/pages/EntertainmentPage.vue（懒加载 + ?tab=cos 深链）
- src/styles/index.less（样式入口）、src/styles/components.less（379px 以下收窄页签，避免 3 个页签溢出）
- vite.config.ts（dev/preview 代理 /cos-api）、app/env.d.ts（VITE_COS_API_BASE）、README.md
- CosGallery 仓库：worker/wrangler.toml（CORS 白名单，已部署）+ worker/pnpm-workspace.yaml（CI 依赖构建白名单，已推送并触发 Git 集成部署）

### 14.3 验证记录

- vue-tsc --noEmit、eslint .、pnpm build 全部通过；构建产物含 CosGallery-*.js 独立 chunk 与 ent-panel-cos 面板
- 真实浏览器（CDP）：首屏 20 帖、翻页到 END OF FEED（97 帖去重）、灯箱第 1/6 张 → 第 2/6 张、Esc/遮罩关闭与滚动锁、收藏写入 zzzblog-cosgallery 并刷新后保留、toast「已加入收藏」、筛选取舍与折叠、320px 三页签不溢出
- 加载态（限速 + 缓存穿透）确认卡片占位是站内同一只 zzz-loading 兔子
- 二游资讯 / 游戏页签截图与改动前一致
- 构建产物 vite preview 下 SSR/hydration 正常；localhost 未在 CORS 白名单内，所以 preview 会走错误态——这是预期（生产域名均已放行）

### 14.4 明确未做

- 收藏列表页 /「只看收藏」筛选、跨标签页同步（BroadcastChannel）
- 关键字搜索（source=search 已从 UI 隐藏，避免必然 400）
- 灯箱内图片缩放/手势
### 14.5 v3 追加（按钮改版 / 收藏页 / 筛选栏重构）

- 按钮：卡片图块右下角改为两枚圆形 SVG 图标按钮（收藏 / 下载，半透明黑底 + blur + 细边，已收藏实心黄）；灯箱底部改为图标 + 文字胶囊（收藏 / 下载 / 原帖 / 原图），关闭与翻页改为圆形图标按钮。
- 收藏页：Cos 画廊内新增「画廊 / 收藏 N」分段切换与 ?view=favorites 深链；收藏页为缩略图网格（取消收藏 / 下载 / 原帖 + 空态「去画廊逛逛」），灯箱在收藏列表内翻页；从收藏切回画廊时对瀑布流 relayout，避免 v-if 重建后卡片挤在 4px 行高里。
- 筛选栏：胶囊子页签改为「筛选面板」（1px 描边 + 分隔线 + 等宽 kicker「// 数据源 / 游戏 / 榜单」+ 文字页签，激活项白字 + 2px 酸性黄下划线），刻意与顶部「游戏 / 二游资讯 / Cos画廊」胶囊页签区分；折叠按钮改小号文字按钮。
- 验证：vue-tsc / eslint / pnpm build 全绿；真实浏览器验证收藏空态、收藏 2 张、灯箱内取消收藏后 2 → 1、收藏页 URL 同步、卡片图标按钮与灯箱图标胶囊、筛选面板视觉；二游资讯与游戏页签截图无差异。
