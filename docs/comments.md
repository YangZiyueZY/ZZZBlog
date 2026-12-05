# 文章评论区（Cloudflare Workers + D1）

> 当前线上：评论 API `https://comments.ailian.kdns.fr`，浏览统计 `https://views.ailian.kdns.fr`，
> D1 `zzzblog-comments`，主站已发布到 Cloudflare Pages（`blog.ailian.kdns.fr` / `zzzblog.pages.dev`）。

文章详情页底部的评论区，思路参考 [anghunk/cwd](https://github.com/anghunk/cwd)：
**Cloudflare Workers 承载接口、D1 存储数据、前端只负责展示**，不依赖第三方评论服务。
接口契约见 [comments-api.md](./comments-api.md)。后端是独立子项目 **`../ZZZBlogComments`**（不在 Blog 仓库内），见 [../ZZZBlogComments/README.md](../ZZZBlogComments/README.md)。

## 结构

```
app/pages/ArticleDetailPage.vue        文章页底部挂载 <CommentSection>
app/components/comments/
  CommentSection.vue                   评论区容器：标题、排序、表单、列表、分页、状态
  CommentItem.vue                      单条评论 + 递归回复
  CommentForm.vue                      发表 / 回复表单（昵称、邮箱、网址、表情、快捷键）
  CommentAvatar.vue                    头像（自定义 Cravatar / 默认头像池，失败回落昵称首字）
app/composables/useComments.ts         加载 / 分页 / 排序 / 提交 / 点赞 / 身份记忆
app/lib/comments.ts                    API 客户端、运行时配置、时间与头像工具
app/lib/views.ts                       文章浏览数：批量读取、访问上报、前端缓存
../admin WebUI/                        独立管理后台（仓库外，Cloudflare Pages + 原生 JS）
src/styles/comments.less               主题样式（深色卡片 + 酸性黄 / 信号绿）
../ZZZBlogComments/                    评论 / 浏览统计 Worker + D1（独立子项目，不在本仓库）
public/comments-config.json            运行时 API 地址与默认头像目录
public/img/comments/default-avatars/   默认头像池（米游社绳网头像 11 张 WebP）
```

## 前端配置

按优先级解析评论服务地址（见 `app/lib/comments.ts`）：

1. 构建期环境变量 `VITE_COMMENTS_API`（例如 CI 里注入）
2. 运行时 `public/comments-config.json` 的 `apiBaseUrl`
3. 兜底：开发环境用 `http://127.0.0.1:8787`，线上评论用 `https://comments.ailian.kdns.fr`、浏览统计用 `https://views.ailian.kdns.fr`

```json
{
  "apiBaseUrl": "https://comments.ailian.kdns.fr",
  "viewsApiBaseUrl": "https://views.ailian.kdns.fr",
  "avatarBaseUrl": "https://cravatar.cn/avatar/",
  "defaultAvatarBaseUrl": "/img/comments/default-avatars/"
}
```

线上默认指向已部署的 `https://comments.ailian.kdns.fr`（浏览统计 `https://views.ailian.kdns.fr`）；如需切换实例，改 `comments-config.json` 后重新部署静态站即可。

## 本地预览

本机 workerd 无法运行也没关系，仓库自带一个只用于开发预览的内存 mock：

```bash
pnpm comments:mock   # http://127.0.0.1:8787，自带几条演示评论
pnpm dev             # http://localhost:4321/article/<id>/
```

mock 不参与构建、不部署；数据只存在内存，重启即重置。

想连真 Worker 时（Worker 项目在 `../ZZZBlogComments`）：

```bash
cd ../ZZZBlogComments
pnpm dev             # wrangler dev --local（需要 workerd 可运行）
```

## 部署后端

前置：Cloudflare 账号、一个可用的 API Token（推荐权限：Workers Scripts:Edit、D1:Edit）。
也可以 `npx wrangler login` 走浏览器登录。

**以下命令都在 `../ZZZBlogComments` 目录执行**（Worker 是独立子项目，不在 Blog 仓库）。

```bash
cd ../ZZZBlogComments
export CLOUDFLARE_API_TOKEN=...
export CLOUDFLARE_ACCOUNT_ID=...

# 1. 创建 D1（已有可跳过）
npx wrangler d1 create zzzblog-comments
# 输出里的 database_id 填进 wrangler.toml

# 2. 建表（可重复执行）
pnpm db:init

# 3. 已有库补默认头像字段并回填历史评论（新库跳过；只执行一次）
pnpm db:migrate:avatars

# 4. 管理令牌与盐（交互式输入）
npx wrangler secret put ADMIN_TOKEN
npx wrangler secret put IP_SALT

# 5. 部署
pnpm deploy:worker
```

部署后：

1. 把 Worker 域名写进 `public/comments-config.json` 的 `apiBaseUrl`；
2. 把线上站点来源（含协议与端口）加进 `../ZZZBlogComments/wrangler.toml` 的 `ALLOWED_ORIGINS`，重新 `pnpm deploy:worker`；
3. 重新构建并发布静态站（`pnpm build` + 对应平台部署），让新的 `comments-config.json` 生效。

## 默认头像

未填邮箱 = 没有设置自定义头像，评论入库时由 Worker 随机分配一张默认头像（已填邮箱的用户仍走 Cravatar，不受影响）。

- 来源：米游社 [《【绝区零】绝区零绳网头像无水印版》](https://www.miyoushe.com/sr/article/56199085)，发帖人发布的 11 张图片
- 抓取 / 压缩：`pnpm avatars:fetch`（`scripts/fetch-default-avatars.ts`）→ 原图存 `assets/comments/default-avatars/source/`，256×256 WebP 存 `public/img/comments/default-avatars/`
- 分配：Worker 的 `src/avatars.ts` 持有文件名列表，新建评论 / 站长回复时随机取一张写到 `comments.default_avatar`，之后固定不变
- 历史评论：执行一次迁移回填（见「部署后端」第 3 步），同样按随机分配
- 前台：`CommentDTO.defaultAvatar` + `comments-config.json` 的 `defaultAvatarBaseUrl` 拼地址；加载失败回落到昵称首字
- 回退：帖子接口 / 图片下载失败时脚本整体失败退出，**不覆盖已有头像池**；池为空或未配置时 Worker 返回 `null`，前台仍显示昵称首字

## 浏览统计

文章浏览数不再使用 frontmatter 里的静态 `views`，而是由 Worker + D1 实时统计：

- 详情页每次进入 POST `/api/views`，总浏览数 +1（PV）；同一访客同一天只写入一次 `page_view_visits`，用于后台「今日访客」
- 列表页批量 GET `/api/views?post_slug=...`，卡片与详情页共用同一份前端缓存
- 数据表：`page_views`（文章总数）、`page_view_visits`（访客/日期去重）
- 前端代码：[app/lib/views.ts](../app/lib/views.ts)
- 如要清零从新开始：`DELETE FROM page_views; DELETE FROM page_view_visits;`

## 管理后台

管理后台已从博客主站拆出，独立部署在 Cloudflare Pages：<https://admin.sumuxi.cfd/>（项目 `adminwebui`，已关联 GitHub 私有仓库 `YangZiyueZY/adminWebUI`）。
发布后台：在 `../admin WebUI/` 提交并推送到该仓库 `main`，Cloudflare 自动构建；源码不在 Blog 仓库。接口地址在 [admin WebUI/admin.js](<../../admin WebUI/admin.js>) 的 `API_BASE`，CSP 白名单在 [admin WebUI/_headers](<../../admin WebUI/_headers>)。输入 Worker 的 `ADMIN_TOKEN` 登录：

- 统计卡：待审核 / 已通过 / 垃圾 / 总数 / 今日新增
- 状态筛选与关键词搜索（昵称、邮箱、正文、文章标识）
- 单条操作：通过、转待审、标垃圾、置顶、以站长身份回复、删除（连同全部回复）
- 令牌只保存在当前标签页的 `sessionStorage`，关闭页面即失效；页面 `noindex` 且未加入 sitemap

本机令牌副本在 `../ZZZBlogComments/.dev.vars`（已 gitignore）：

```bash
grep ADMIN_TOKEN ../ZZZBlogComments/.dev.vars
```

## 人机验证（Cloudflare Turnstile）

发评论前会显示与主题一致的自定义验证条，点击后才展开 Turnstile 官方组件；服务端校验通过才入库：

- Widget：`zzzblog-comments`，模式 managed，域名已覆盖所有博客镜像
- 公开 sitekey 写在 [../ZZZBlogComments/wrangler.toml](../ZZZBlogComments/wrangler.toml) 的 `TURNSTILE_SITE_KEY`
- secret 用 `wrangler secret put TURNSTILE_SECRET_KEY` 保存，不要写进仓库
- 新增站点域名时，除了 `ALLOWED_ORIGINS`，还要把域名加进 Turnstile widget 的 domains，否则组件会报域名不匹配
- 本地开发默认连 mock，不校验 Turnstile；若要本地连线上 Worker，可把 `localhost` 加进 widget domains

## 常用管理操作

后台覆盖了日常操作；需要脚本化时也可以直接调管理 API：

```bash
export API=https://comments.ailian.kdns.fr
export TOKEN=<ADMIN_TOKEN>

# 待审核列表
curl -s "$API/api/admin/comments?status=pending&limit=20" -H "Authorization: Bearer $TOKEN"

# 通过 / 置顶
curl -s -X PUT "$API/api/admin/comments/12" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"status":"approved","isPinned":true}'

# 删除（连同全部回复）
curl -s -X DELETE "$API/api/admin/comments/12" -H "Authorization: Bearer $TOKEN"

# 以站长身份回复
curl -s -X POST "$API/api/admin/comments/12/reply" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"content":"收到，谢谢反馈。"}'
```

## 数据与开关

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `REQUIRE_REVIEW` | `false` | 打开后新评论先进入待审核 |
| `LIKE_ENABLED` | `true` | 关闭后隐藏点赞按钮 |
| `COMMENT_MAX_LENGTH` | `2000` | 正文字符上限（前端同步展示） |
| `ADMIN_EMAILS` | 空 | 命中邮箱的评论自动标记站长并免审核；**不要填站点公开邮箱**，否则任何人都能冒用站长身份 |
| `ALLOWED_ORIGINS` | 全部博客镜像 + 本地 | CORS 白名单，逗号分隔；`*` 表示不限制 |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | 已配置 | 强制人机验证，前端自动加载组件 |

## 安全设计

- 内容先整体 HTML 转义，再套白名单 Markdown（粗体 / 斜体 / 删除线 / 行内代码 / 代码块 / 引用 / 链接），
  不输出原始 HTML 与 `<img>`，链接仅放行 `http/https/mailto`。
- 蜜罐字段 + 同一 IP/文章 10 分钟 5 条限流；邮箱只落库不返回，前台用 MD5 哈希取头像；未填邮箱的评论只保存随机默认头像文件名。
- 点赞按匿名 UUID 去重；管理接口使用 Bearer Token 常量时间比较。
- 详细字段与错误码见 [comments-api.md](./comments-api.md)。

## 排障

| 现象 | 可能原因 |
| --- | --- |
| 评论区显示「服务尚未接入」 | 解析到的 API 地址为空（一般只会出现在自定义配置错误时） |
| 控制台 403 `origin_denied` | 当前站点来源不在 `ALLOWED_ORIGINS` |
| 500 `internal_error` | D1 表未创建：执行 `cd ../ZZZBlogComments && pnpm db:init` |
| 429 `rate_limited` | 触发频率限制，等 `retryAfter` 秒 |
| 403 `turnstile_failed` | 人机验证未通过 / token 过期：刷新页面重试 |
| 组件提示域名不匹配 | Turnstile widget 的 domains 未包含当前站点域名 |
| 提交后不显示 | `REQUIRE_REVIEW=true`，到管理 API 审核 |
