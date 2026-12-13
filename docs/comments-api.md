# 评论系统 API 契约（Worker + D1）

> 参考 [anghunk/cwd](https://github.com/anghunk/cwd)（Cloudflare Workers + D1 评论系统）的整体思路，
> 针对本站做了收敛：单 Worker、零运行时依赖、评论/回复/点赞/审核，前台由 Vue 组件渲染。

## 基本约定

- Base URL：`https://<worker 域名>`，所有接口返回 JSON，`Content-Type: application/json; charset=utf-8`。
- 错误统一为 `{ "code": string, "message": string }`，HTTP 状态码语义化。
- 时间字段为 ISO 8601 UTC 字符串（`2026-12-03T00:00:00.000Z`）。
- 文章标识 `postSlug`：前台使用 `article-<id>`（例如 `article-4`），不随域名/部署子路径变化。
- 点赞匿名用户标识由前台生成 UUID，放在 `X-Comment-User` 请求头。

## 数据结构

```ts
interface CommentDTO {
  id: number
  parentId: number | null
  replyTo: string | null      // 被回复者昵称，仅回复存在
  name: string
  url: string | null
  avatarHash: string | null   // md5(lowercase(trim(email)))，绝不返回原始邮箱
  defaultAvatar: string | null // 默认头像文件名（如 "07.webp"）；仅未设置自定义头像时有值
  contentHtml: string         // 服务端净化后的 HTML（仅允许白名单标签）
  contentText: string         // 纯文本，用于摘要 / meta
  isAdmin: boolean
  isPinned: boolean
  likes: number
  liked: boolean
  createdAt: string
  replies: CommentDTO[]
}
```

## 公开接口

### GET /api/config
```json
{
  "siteName": "KingDove 的个人博客",
  "requireReview": false,
  "likeEnabled": true,
  "commentMaxLength": 2000,
  "turnstileSiteKey": null
}
```

### GET /api/comments
Query：`post_slug`（必填）、`page`（默认 1）、`limit`（默认 10，1~50）、`sort`（`new` | `hot`，默认 `new`）。

- 仅返回 `status = 'approved'` 的评论。
- 顶层评论分页；置顶（`is_pinned`）优先，其余 `sort=new` 按时间倒序、`sort=hot` 按点赞数倒序再按时间。
- 每个顶层评论携带其全部已审核后代（`replies` 嵌套，服务端组树）。
- `total` = 全部已审核评论数（含回复），`pages` 按顶层评论分页计算；`liked` 依据 `X-Comment-User`。

```json
{ "data": [CommentDTO], "total": 12, "page": 1, "limit": 10, "pages": 2, "sort": "new" }
```

### POST /api/comments
```json
{
  "postSlug": "article-4",
  "postTitle": "文章标题",
  "postUrl": "https://example.com/article/4/",
  "name": "昵称",
  "email": "a@b.com",
  "url": "https://a.com",
  "content": "**你好**",
  "parentId": 3,
  "website": "",
  "turnstileToken": ""
}
```

- `email` / `url` / `parentId` / `turnstileToken` 可选；`website` 为蜜罐，非空直接 400 且不入库。
- 头像规则：**填了 `email`** 视为已设置自定义头像，前台用邮箱 MD5 取 Cravatar；**未填 `email`** 时，服务端从默认头像池（米游社绳网头像 11 张，见下文）随机取一张写入 `default_avatar`，之后随评论固定不变。已设置自定义头像的评论不受影响。
- 命中 `ADMIN_EMAILS` 的评论自动 `is_admin = 1` 并直接 `approved`（不受审核限制）。
- 成功 201：

```json
{ "data": CommentDTO, "pending": false, "message": "评论成功" }
```
- 需审核时 201：`{ "data": null, "pending": true, "message": "评论已提交，审核后展示" }`。
- 校验失败 400：`code` 为 `invalid_name | invalid_email | invalid_url | invalid_content | invalid_slug | invalid_parent`。
- 来源被拒 403：`origin_denied`；Turnstile 失败 403：`turnstile_failed`。
- 触发限流 429：`{ "code": "rate_limited", "message": "...", "retryAfter": 600 }`。
- 请求体超过 8KB → 413 `payload_too_large`。

校验规则：
- `name`：trim 后 1~24 字符，去掉控制字符。
- `email`：可选，合法邮箱格式，最长 120。
- `url`：可选，仅 http/https，最长 200。
- `content`：trim 后 1~COMMENT_MAX_LENGTH（默认 2000）。
- `postSlug`：`^[A-Za-z0-9._\/-]{1,120}$`。
- `parentId`：正整数且属于同一 `postSlug`。

#### 默认头像池

- 来源：米游社帖子 [《【绝区零】绝区零绳网头像无水印版》](https://www.miyoushe.com/sr/article/56199085) 发帖人发布的 11 张图片，原图与抓取脚本见 `Blog/scripts/fetch-default-avatars.ts`。
- 压缩文件：`Blog/public/img/comments/default-avatars/01.webp` ~ `11.webp`（256×256 WebP）。
- Worker 只存文件名（`src/avatars.ts` 的 `DEFAULT_AVATAR_FILES`），前台按 `comments-config.json` 的 `defaultAvatarBaseUrl` 拼地址。
- 回退：池为空 / 未配置时返回 `null`，前台显示昵称首字；图片 404 时 `CommentAvatar` 同样回落到首字。

### POST / DELETE /api/comments/:id/like
请求头 `X-Comment-User` 必填（1~64 字符），否则 401 `missing_user`。
响应 200：`{ "liked": true, "likes": 3 }`，幂等；只允许已审核评论。

### GET /api/comments/count?post_slug=a,b
最多 50 个 slug，响应 `{ "counts": { "a": 3 } }`（含已审核的回复数）。

### GET /api/health
`{ "ok": true, "version": "1.0.0", "time": "..." }`

## 浏览统计

### GET /api/views?post_slug=a,b
最多 100 个 slug，响应 `{ "counts": { "article-1": 3 } }`；没有记录的 slug 返回 0。

### POST /api/views
```json
{ "postSlug": "article-1", "visitorId": "匿名访客 UUID" }
```
响应 `{ "views": 4 }`。每次 POST 都会让总浏览数 +1（PV 口径）；
`visitorId` 只用于管理后台的「今日访客」去重，为 1~64 位 `[A-Za-z0-9._:-]`。
非法 slug / visitorId 返回 400 `invalid_slug` / `invalid_visitor`。

## 管理接口（`Authorization: Bearer <ADMIN_TOKEN>`）

- `GET /api/admin/stats` → `{ total, pending, approved, spam, today }`，`today` 按 Asia/Shanghai 日界统计。
- `GET /api/admin/comments?status=pending|approved|spam|all&page=1&limit=20&q=关键词` →
  `{ data: AdminCommentDTO[], total, page, pages }`，`AdminCommentDTO = CommentDTO + email + ipHash + ua + status + postSlug + postTitle + postUrl`（按平铺时间倒序，不含 replies）。
  `q` 匹配昵称 / 邮箱 / 正文 / 文章标识，最长 100 字符。
- `PUT /api/admin/comments/:id`，body `{ status?: "approved" | "pending" | "spam", isPinned?: boolean }` → `{ data: AdminCommentDTO }`。
- `DELETE /api/admin/comments/:id` → `{ ok: true, deleted: 2 }`（同时删除全部后代与点赞记录）。
- `POST /api/admin/comments/:id/reply`，body `{ content, name? }` → `{ data: CommentDTO }`，以管理员身份直接发布回复（默认名 `ADMIN_NAME`）。
- `GET /api/admin/views` → `{ rows: [{ postSlug, views, updatedAt }], totals: { articles, views, today } }`。
- `PUT /api/admin/views`，body `{ postSlug, views }` → `{ data: { postSlug, views, updatedAt } }`；用于修正浏览数（不存在则创建）。
- `DELETE /api/admin/views?post_slug=article-1` → `{ ok: true, deleted: 1 }`，同时清除该文章的访客去重记录。
- 鉴权失败 401 `unauthorized`，使用常量时间比较。

### Pixiv 配置（2026-12-13）

- `GET /api/pixiv/config` → `{ enabled, apiBase, imageBase, allowR18 }`，公开、无 token。
- `GET/PUT /api/admin/pixiv-config`（Bearer）：GET 返回 `{ enabled, apiBase, imageBase, allowR18, hasRefreshToken, refreshTokenHint, updatedAt }`；
  PUT 接受 `{ enabled?, apiBase?, imageBase?, allowR18?, refreshToken?, clearRefreshToken? }`，`refreshToken` 留空表示不修改，明文永不返回。
- `GET /api/internal/pixiv-config`（`X-Internal-Key`）：仅供 papi 拉取，含明文 token；未配置密钥 503，密钥错误 401。

## CORS

- 允许来源来自 `ALLOWED_ORIGINS`（逗号分隔，支持 `*`）；请求带 `Origin` 且不在白名单 → 403 `origin_denied`。
- 允许方法 `GET, POST, PUT, DELETE, OPTIONS`；允许头 `Content-Type, X-Comment-User, Authorization`；`Access-Control-Max-Age: 86400`。
- 预检 `OPTIONS` 返回 204。

## 安全与限流

- 内容渲染：先 HTML 转义，再套白名单 Markdown（粗体/斜体/删除线/行内代码/代码块/引用/链接/换行），**禁止原始 HTML 与图片**。
- 限流：同一 `ipHash + postSlug` 10 分钟内最多 5 条评论，超出 429；点赞按 `(comment_id, user_id)` 去重。
- `ipHash = sha256(IP + IP_SALT)`，只存哈希；不存原始 IP，不返回邮箱。
- Turnstile：当前线上已启用。配置 `TURNSTILE_SECRET_KEY` 时校验 `turnstileToken`（`https://challenges.cloudflare.com/turnstile/v0/siteverify`），`/api/config` 返回 `TURNSTILE_SITE_KEY`；未配置则跳过。

## 环境变量 / 绑定

| 名称 | 类型 | 说明 |
| --- | --- | --- |
| `DB` | D1 binding | 评论库 |
| `ADMIN_TOKEN` | secret | 管理接口令牌 |
| `ADMIN_EMAILS` | var | 站长邮箱（逗号分隔），命中即管理员 |
| `ADMIN_NAME` | var | 管理员回复默认昵称 |
| `SITE_NAME` | var | /api/config 返回 |
| `ALLOWED_ORIGINS` | var | CORS 白名单 |
| `IP_SALT` | var/secret | IP 哈希盐 |
| `COMMENT_MAX_LENGTH` | var | 默认 2000 |
| `LIKE_ENABLED` | var | 默认 true |
| `REQUIRE_REVIEW` | var | 默认 false |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | var/secret | 已配置；新增站点需同步 Turnstile widget 的 domains |
