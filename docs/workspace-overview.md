# 本地工作区概览

> 本文档随 `Blog` 仓库一起保存，但描述的是本地工作区布局；GitHub 仓库根是 `Blog/`。
> 后台 `admin WebUI/` 与 `长期记忆/` 都是仓库外的本地内容，**不推送到 GitHub**。

## 目录（本地视角）

```
/home/kingdove/ZZZBlog/
├── Blog/                     # GitHub 仓库根（主博客 + 评论/浏览 Worker）
│   ├── .git/                 # 独立 git 仓库，remote 指向博客仓库
│   ├── .github/              # GitHub Actions（仓库根）
│   ├── .pages.yml            # Pages CMS 配置（仓库根）
│   ├── app/  src/  public/  scripts/  assets/  docs/
│   ├── public/img/articles/  # 文章封面与正文图（Pages CMS 上传目标）
│   ├── public/img/site/      # 站点级图片
│   └── README.md             # 博客项目详细文档
├── admin WebUI/              # 独立管理后台（纯静态，Cloudflare Pages）
│   └── index.html admin.css admin.js _headers _redirects robots.txt
├── ZZZBlogComments/          # 评论 / 浏览统计 Worker + D1（独立子项目，不在 GitHub）
│   ├── src/  test/  schema.sql  wrangler.toml
│   └── .dev.vars             # 本地密钥（gitignore）
├── ZZZLibraryUI/             # zenless-ui 本地维护分支（1.0.8-zzz.1；Blog 通过 vendor tarball 使用）
│   ├── README.md / UPSTREAM.md / CHANGELOG.md
│   └── dist/  types/          # 构建产物与类型声明（dist 不进 git）
├── 长期记忆/                 # 整个工作区的记忆（博客 + 后台 + 部署 + 运维）
│   ├── README.md             # 索引
│   └── project-memory.md / deployment.md / pagescms-* / static-assets.md / operations-runbook.md / decision-log.md
└── .agents/                  # DSH 本地代理工作区（不参与项目）
```

## 两个项目

| 项目 | 位置 | GitHub | 部署 |
| --- | --- | --- | --- |
| 主博客 | `Blog/` | ✅ 仓库根 | Cloudflare Pages（root 为空目录，构建 `pnpm build`，产物 `dist`）/ GitHub Pages / Firebase 等 |
| 管理后台 | `admin WebUI/` | ✅ 私有仓库 `YangZiyueZY/adminWebUI` | Cloudflare Pages 项目 `adminwebui`（GitHub 集成），域名 `admin.sumuxi.cfd` |

## 常用命令

```bash
# 主博客（所有 pnpm 命令都在 Blog/ 下执行）
cd Blog
pnpm dev          # 本地开发
pnpm build        # 构建 dist/

# 管理后台（独立私有仓库，推 main 后 Cloudflare 自动构建）
cd "../admin WebUI"
git add -A && git commit -m "..." && git push origin main

# 评论 / 浏览 Worker（独立子项目）
cd ../ZZZBlogComments
pnpm deploy:worker

# 后台目录不参与博客构建，也没有独立 package.json
ls "admin WebUI"
```

## 说明

- 之前仓库根目录的 `README.md`、`.pages.yml`、`.github/`、`.gitignore` 都已迁入 `Blog/`；现在 GitHub 只看见 `Blog/` 里的内容。
- 本地 `admin WebUI/` 不属于 `Blog/.git`，所以不会出现在 GitHub；它由 Cloudflare Pages 直接上传。
- 长期记忆入口：[长期记忆/README.md](../../长期记忆/README.md)（本地路径；GitHub 上不可达）。
