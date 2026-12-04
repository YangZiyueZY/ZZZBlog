# zzzblog-comments

KingDove 博客的评论后端：Cloudflare Workers + D1，零运行时依赖（不引入 Hono 等 npm 包），
只用 Web 标准 API 和 D1 binding。接口契约见 [../docs/comments-api.md](../docs/comments-api.md)。

## 目录

| 文件 | 作用 |
| --- | --- |
| `wrangler.toml` | Worker 名称、D1 binding、[vars] 默认值 |
| `schema.sql` | comments / comment_likes / rate_limits / page_views / page_view_visits 表与索引（可重复执行） |
| `src/index.ts` | fetch handler、CORS、极简路由、错误处理 |
| `src/db.ts` | 查询、组树、分页、点赞与限流写入 |
| `src/sanitize.ts` | escapeHtml、白名单 Markdown、纯文本、md5、sha256、常量时间比较 |
| `src/validate.ts` | 字段校验与请求体 8KB 限制 |
| `src/types.ts` | Env、DTO、D1 最小类型声明 |
| `test/*.test.ts` | node:test 纯函数测试（sanitize / validate / 组树） |
| `test/node-shims.d.ts` | 测试用 node:test / node:assert 最小类型声明（仓库未装 @types/node） |

## 前置条件

- Node.js 18+（本地测试用到 `node --import tsx`）
- Cloudflare 账号，已登录 wrangler（`package.json` 的 devDependencies 里已有 tsx，在仓库根运行无需额外安装依赖）

以下命令都在 `worker/` 目录执行（从仓库根 `cd worker`）。

## 1. 登录 wrangler

```bash
cd worker
npx wrangler login
```

## 2. 创建 D1 数据库

```bash
npx wrangler d1 create zzzblog-comments
```

把输出里的 `database_id` 填到 `wrangler.toml`：

```toml
[[d1_databases]]
binding = "DB"
database_name = "zzzblog-comments"
database_id = "REPLACE_WITH_D1_DATABASE_ID"
```

## 3. 执行表结构

```bash
# 生产库
npx wrangler d1 execute zzzblog-comments --remote --file=./schema.sql

# 本地开发库（wrangler dev 用的 .wrangler/state）
npx wrangler d1 execute zzzblog-comments --local --file=./schema.sql
```

Worker 启动时不会自动建表；表缺失时接口返回 500 `internal_error`，不会让进程崩溃。

## 4. 配置密钥 / 变量

必须用 secret 配置（不要写进 wrangler.toml 提交）：

```bash
npx wrangler secret put ADMIN_TOKEN           # 管理接口 Bearer 令牌
npx wrangler secret put IP_SALT               # 生产环境务必覆盖默认值
npx wrangler secret put TURNSTILE_SECRET_KEY  # 可选：启用 Turnstile 时配置
```

可选 secret / var：

| 名称 | 位置 | 说明 |
| --- | --- | --- |
| `ADMIN_TOKEN` | secret | 未配置时所有管理接口返回 401 |
| `IP_SALT` | secret（或 var） | ipHash = sha256(IP + IP_SALT) |
| `ADMIN_EMAILS` | var | 站长邮箱，逗号分隔，命中即管理员并直接 approved（**不要用站点公开邮箱**，否则可被冒用） |
| `ADMIN_NAME` | var | 管理员回复默认昵称，默认「博主」 |
| `SITE_NAME` | var | /api/config 的 siteName |
| `ALLOWED_ORIGINS` | var | CORS 白名单，逗号分隔，支持 `*` |
| `COMMENT_MAX_LENGTH` | var | 默认 2000 |
| `LIKE_ENABLED` | var | 默认 true |
| `REQUIRE_REVIEW` | var | 默认 false |
| `TURNSTILE_SITE_KEY` | var | 可选，/api/config 返回 |
| `TURNSTILE_SECRET_KEY` | secret | 配置后强制校验 turnstileToken |

## 5. 本地开发

```bash
cd worker
npx wrangler dev --local
```

默认监听 http://localhost:8787，前台把评论接口指向该地址即可。
`ALLOWED_ORIGINS` 已包含 `http://localhost:4321` 与 `http://192.168.0.24:4321`。

## 6. 部署

```bash
cd worker
npx wrangler deploy
```

部署后把 Worker 域名填到前台的评论接口配置里，并把线上站点来源加进 `ALLOWED_ORIGINS`
（改完需要重新 deploy，例如 `ALLOWED_ORIGINS = "https://your-domain.com,http://localhost:4321"`）。

## 7. 测试与类型检查

在仓库根执行（`worker/` 在仓库根下；也可 `cd worker` 后执行）：

```bash
node --import tsx --test worker/test/*.test.ts
npx tsc --noEmit -p worker/tsconfig.json
```

`worker/tsconfig.json` 只包含 `worker/`，与根 `tsconfig.json` 互不影响；因为仓库没有安装
`@cloudflare/workers-types`，D1 的最小接口声明在 `src/types.ts` 里。

## 接口一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/config` | 站点配置 |
| GET | `/api/health` | 健康检查 |
| GET | `/api/comments?post_slug=&page=&limit=&sort=` | 顶层分页 + 全部已审核后代 |
| POST | `/api/comments` | 发表评论 |
| GET | `/api/comments/count?post_slug=a,b` | 批量计数（含回复） |
| GET | `/api/views?post_slug=a,b` | 批量读取文章浏览数 |
| POST | `/api/views` | 记录浏览（每次访问 +1；访客/日期仅用于后台今日访客） |
| POST / DELETE | `/api/comments/:id/like` | 点赞 / 取消点赞（幂等） |
| GET | `/api/admin/stats` | 管理看板统计（含今日新增） |
| GET | `/api/admin/views` | 浏览统计列表 + 总量 |
| PUT | `/api/admin/views` | 修正指定文章浏览数 |
| DELETE | `/api/admin/views?post_slug=` | 清零指定文章浏览记录 |
| GET | `/api/admin/comments` | 管理列表（平铺，支持 `status` / `q` / 分页） |
| PUT / DELETE | `/api/admin/comments/:id` | 审核 / 置顶 / 删除（含后代） |
| POST | `/api/admin/comments/:id/reply` | 管理员回复 |

补充约定：

- 蜜罐字段 `website` 非空返回 400 `{ code: "spam" }`，不入库。
- 限流：同一 `ipHash + postSlug` 10 分钟最多 5 条，超出 429 并带 `retryAfter`（秒）。
- 内容渲染：先整体 HTML 转义再套白名单 Markdown，不输出原始 HTML 与 `<img>`，
  链接仅允许 http/https/mailto，并带 `rel="nofollow ugc noopener noreferrer"`。
- 管理鉴权：`Authorization: Bearer <ADMIN_TOKEN>`，常量时间比较。
- 管理后台：独立 Cloudflare Pages 项目 `zzzblog-admin`，地址 <https://admin.sumuxi.cfd/>；页面静态资源在仓库根 `admin WebUI/`，调用上述管理接口。
