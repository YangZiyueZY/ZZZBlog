# Pages CMS 配置与使用说明

> 适用仓库：`YangZiyueZY/ZZZBlog`。管理界面：<https://app.pagescms.org>（安装 GitHub App 后连仓库）。
> 配置文件：**仓库根 `.pages.yml`**（本文件只做说明，真正的配置以该文件为准）。
> 图片目录规范见 [static-assets.md](static-assets.md)，评论 / 浏览统计见 [comments.md](comments.md)。
> 最近更新：2026-12-04（主博客拆成独立仓库、后台移出仓库之后）。

## 1. 配置位置（不可移动）

Pages CMS 只读**仓库根**的 `.pages.yml`，该路径在源码里是硬编码常量（`src/server/services/configuration.ts` 的 `path: '.pages.yml'`）：

- 不支持 `configPath`、不支持多配置文件、**不能**把配置放进子目录；
- 每个分支读自己那份配置，因此可以在分支上试验；
- 配置描述“已经存在的文件”，不参与站点构建。

主博客现在是一个独立仓库（本仓库根），后台 `../admin WebUI/` 是仓库外的本地项目。配置文件必须留在仓库根，**内容 / 媒体路径一律相对仓库根书写**（不带 `Blog/` 前缀）。

## 2. 路径规则（最容易踩坑的地方）

| 配置项 | 相对谁 | 规则 |
| --- | --- | --- |
| `.pages.yml` 自身 | 仓库根 | 固定路径，不可改 |
| `content[].path` | **仓库根** | 不带首尾斜杠，不能逃逸仓库根（如 `src/content/articles`） |
| `media[].input` | **仓库根** | 同上（如 `public/img/articles`） |
| `media[].output` | 站点公开路径 | 写进 frontmatter 的前缀，不带尾斜杠（如 `/img/articles`） |
| `filename.template` | 集合 `path` | `{fields.id}.md` → 生成 `1.md`、`4.md`；以 `/` 开头表示从集合根起算 |
| `actions[].workflow` | `.github/workflows/` | 只写文件名（如 `deploy.yml`） |

对应关系：

```
仓库文件      public/img/articles/薇薇安·班希.webp
frontmatter   cover: [/img/articles/薇薇安·班希.webp]
站点访问      /ZZZimg/articles/薇薇安·班希.webp   （withBase() 补子路径）
```

⚠️ `media` 用字符串简写（`media: public/img/articles`）会把 `output` 自动推成 `/public/img/articles`，写进文章就是错的。**必须用对象 / 列表形式显式写 `output`。**

## 3. 媒体库（文章配图）

当前只配了一个命名媒体库 `articles`：

| 键 | 值 | 说明 |
| --- | --- | --- |
| `input` | `public/img/articles` | 上传的图落在这里（相对仓库根） |
| `output` | `/img/articles` | 写进 frontmatter 的公开前缀 |
| `categories` | `[image]` | 只允许图片类 |
| `extensions` | webp / png / jpg / jpeg / avif / gif / svg | 白名单同时限制**上传**与**浏览** |
| `rename` | `false` | 保留原始文件名（现有封面多为中文名） |

上传入口：

1. 文章编辑页 →「封面图」→ 打开媒体库（字段用 `options.path` 默认定位到 `public/img/articles`）；
2. 直接把图拖进媒体库即可，落点就是 `public/img/articles/<文件名>`；
3. 选中后字段值应为 `/img/articles/<文件名>.webp`；正文富文本插图同理。

命名与限制：

- **新图建议英文小写 + 短横线**（`vivian-banshee.webp`）。`rename: safe` 会把中文名压成 `file.webp`（多张互相加后缀），本项目用 `rename: false` 保留原名；中文文件名可用，只是 URL 会被百分号编码；
- 已有中文名图片（`薇薇安·班希.webp` 等）**不要重命名**：CMS 的 rename 只作用于新上传，不会动仓库里既有文件；
- 单文件上限 **20 MB**（源码硬限制，官方文档未写）；
- 库的 `extensions` 与字段的 `extensions` 取**交集**，需要新格式时先在 `.pages.yml` 的库里补全；
- 同名上传会弹 Keep Both / Skip / Stop，别指望静默覆盖；覆盖需要 Replace 权限；
- 媒体库只覆盖 `public/img/articles`。`img/profile`、`img/friends`、`img/icons`、`img/tools`、`img/site`、`public/icon` **不在 CMS 里**，仍走 [static-assets.md](static-assets.md) 的本地流程。

## 4. 新建 / 编辑文章

```
Pages CMS → 文章（articles）→ 新建文章
  id           必填，唯一数字，决定 /article/<id>/ 地址（不能与现有文章重复）
  title        必填
  description  简介（列表卡片 / 搜索结果）
  createTime   必填，yyyy-MM-dd HH:mm:ss（新建默认今天）
  modifiedTime 必填，同上
  cover        从 articles 媒体库选 / 传，最多 4 张，保存为 /img/articles/...
  tags / categories   字符串数组（categories 决定文章页分类卡显示哪些分类）
  body         富文本（Markdown），即 frontmatter 下方的正文
```

- 文件名由 `{fields.id}.md` 自动生成（如 `15.md`），新建时可手改；条目落在集合根目录，**不要在 `src/content/articles/` 下建子目录**（`subfolders: false` 会忽略子目录，`exclude: [README.md]` 忽略说明文件）；
- `views`（浏览量）**不再暴露为可编辑字段**：真实数据由 Cloudflare Worker + D1 统计（独立子项目 `../ZZZBlogComments/`）。旧文章里的 `views` 键靠 `settings.content.merge: true` 原样保留；
- `categories` 直接决定**文章页分类卡**：只显示这一篇填写的分类（顺序照写，计数为全站同分类文章数），列表页分类板的候选分类也由全部文章汇总——改分类只需在 CMS 里改 `categories`，不用动代码；
- 保存 = 对 `main` 分支的一次 commit，提交信息默认走模板（`feat(content): 新增文章 {path}` 等），也可自定义；
- 草稿只存在当前浏览器本地（Draft 徽标），不跨设备同步；两人同时改同一篇会走逐字段的冲突选择界面，不会静默覆盖。

## 5. 部署 action

`.pages.yml` 在集合 `articles` 上声明了一个按钮：

```yaml
actions:
  - name: deploy
    label: 构建并发布
    workflow: deploy.yml
    scope: collection     # 出现在文章列表页
```

- 点击后 Pages CMS 以 `workflow_dispatch` 触发仓库根的 [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml)，把上下文与表单值塞进 `payload` 输入；
- 因此工作流**必须声明** `workflow_dispatch.inputs.payload`（本仓库已声明，`required: false` 也能用），否则 GitHub 会报 “Unexpected inputs provided: ['payload']”；
- GitHub App 需要 **Contents 读写 + Actions 读写** 权限，否则按钮直接报权限错误；
- Pages CMS 只提交、不部署。`deploy.yml` 本身监听 `push: [main, master]`，所以**保存文章通常已经触发了一次部署**；这个按钮用于手动重跑 / 补部署。

## 6. 常见坑（据 Pages CMS 3.0.1 源码研读结论）

1. **`view.sort` 必须是数组**，写单个字符串会让整份配置校验失败（侧栏 Invalid）；`order` 不是 `view` 的合法键，只能写在 `view.default` 里。旧配置的 `sort: createTime` + `order: desc` 就是阻断性错误。
2. **未知键 → warning，类型错误 → 阻止保存**。改完配置回 CMS 看 Configuration 是否还有红色错误。
3. **不写 `settings.content.merge: true` 会删掉未管理的 frontmatter 键**（例如旧文章的 `views`）。本项目已开启。副作用：merge 时未管理键会被**前置**，保存后键顺序可能变化，属正常现象。
4. **空值会删键**：清空 `description` / `tags` / `categories` / `cover` 后，该键会被移除而不是写成空字符串。站点的 zod schema 已给默认值兜底（`src/content/schema.ts`），不要删那些 `.default()`。
5. **YAML 日期**：CMS 用 CORE_SCHEMA 读 YAML，日期在它眼里是字符串，写回通常不加引号；而站点侧解析器可能把它解析成 JS `Date`。`schema.ts` 里的 `dateString` 预处理就是为此存在，**必须保留**。
6. **`media` 字符串简写会污染 output**（见第 2 节），始终写对象形式。
7. **扩展名交集**：库里没写的格式，字段里写了也选不到，甚至浏览不到已有文件。
8. **移动 / 重命名 / 删除媒体不会更新引用**，必须自己全局 `grep -rn "/img/"` 改 frontmatter 与正文。
9. **20 MB 单文件上限**（官方文档未写，源码确认）；超限的单个文件失败，整批继续。
10. **没有内置预览**（官方无 preview 功能）；要预览就用分支 + 平台预览部署。
11. `.pages.yml` 里**没有** `extension` 键、`media.folders` 键；文件名的扩展名直接写在模板里。
12. 后台（`admin WebUI/`）是独立的私有 GitHub 仓库 + Cloudflare Pages 站点 `admin.sumuxi.cfd`，与 Pages CMS **无关**，别在 CMS 里找评论审核入口。

## 7. 改完配置后的自检清单

- [ ] YAML 可解析：`python3 -c "import yaml;yaml.safe_load(open('.pages.yml'))"`
- [ ] `view.sort` 是数组，顶层没有 `view.order`
- [ ] 配置里引用的路径都存在：`src/content/articles`、`public/img/articles`、`.github/workflows/deploy.yml`
- [ ] app.pagescms.org → 切到 `main` → Configuration 无红色错误、文章列表能读、封面能预览
- [ ] 先改一篇小文章 → 检查 commit diff（键顺序、日期引号是否被规范化）→ 再放开给编辑者

## 8. 参考

- 配置总览：<https://pagescms.org/docs/configuration/>
- 媒体：<https://pagescms.org/docs/configuration/media/>
- 集合视图：<https://pagescms.org/docs/configuration/content/view/>
- Actions：<https://pagescms.org/docs/configuration/actions/>
- Settings：<https://pagescms.org/docs/configuration/settings/>
- GitHub App 权限：<https://pagescms.org/docs/self-hosting/github-app/>
- Compact reference（给 agent 用）：<https://pagescms.org/docs/reference/>
