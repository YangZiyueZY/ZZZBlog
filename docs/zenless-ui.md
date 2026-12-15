# Zenless UI 组件库（zenless-ui / ZZZLibraryUI）

> 适用项目：`Blog/`（Vue 3 + Vite + vite-ssg）。
> 上游：文档 <https://chrischan13.github.io/zenless-ui/#/getting-started> · 源码 <https://github.com/ChrisChan13/zenless-ui>（MIT）。
> 本地维护分支：[`../../ZZZLibraryUI/`](../../ZZZLibraryUI/README.md)，当前版本 `1.0.8-zzz.1`（基于上游 `1.0.7`）。
> 最近核对：2026-12-15（Blog 已切换到 vendor tarball，`pnpm check` / `pnpm build` 通过）。

## 1. 装在哪、怎么接入

### 1.1 依赖与 tarball

- Blog 依赖（[`package.json`](../package.json)）：`"zenless-ui": "file:vendor/zenless-ui-1.0.8-zzz.1.tgz"`
- tarball 提交在 [`vendor/zenless-ui-1.0.8-zzz.1.tgz`](../vendor/zenless-ui-1.0.8-zzz.1.tgz)（约 85 KB，含 `dist/` 与 `types/`）。
- **不要**改成 `file:../ZZZLibraryUI`：Blog 是独立 GitHub 仓库，CI / Cloudflare Pages / Vercel / GitHub Pages 只检出 Blog 仓库，找不到兄弟目录。
- 旧方案（npm `zenless-ui@1.0.7` + `pnpm patch`）已于 2026-12-15 移除：`Blog/patches/zenless-ui@1.0.7.patch` 已删除，`package.json` 的 `pnpm.patchedDependencies` 已删除，`app/types/zenless-ui.d.ts` 手写垫片也已删除（类型由包内 `types/index.d.ts` 提供）。
- `pnpm-lock.yaml` 中 `zenless-ui` 已指向 `file:vendor/zenless-ui-1.0.8-zzz.1.tgz`；`pnpm install --frozen-lockfile` 已验证通过。

### 1.2 入口与样式顺序

[`app/main.ts`](../app/main.ts) 顶部：

```ts
// 1. 组件库默认样式（含 58 个 --z-* 默认 token）
import 'zenless-ui/dist/index.css'
// 2. ZZZBlog 主题 preset：覆盖 :root 下的 --z-*；必须在 index.css 之后、站点样式之前
import 'zenless-ui/theme-blog.css'
// 3. 站点自有样式最后加载，可继续覆盖组件库与 preset
import '../src/styles/index.less'
import ZenlessUI, { locale } from 'zenless-ui'

// ViteSSG 的 setup hook 内：
app.use(ZenlessUI, { locale: locale.zhCn })
```

- 组件是**全局注册**的，页面 / 组件里直接写 `<ZButton>`、`<ZTag>` 等，不用逐个 import。
- 样式顺序不能改：站点大量 `.gf-*.z-button`、`.tool-tag.z-tag`、`.news-cdn .z-dropdown__content` 覆盖与组件库同为 `(0,2,0)` 权重，靠“组件库在前、站点在后”取胜。
- 主题 preset 与默认 token 都是 `:root` 下的自定义属性，**后加载者生效**，因此 `theme-blog.css` 必须在 `dist/index.css` 之后；站点若要改主题 token，在自己的 Less/CSS 中覆盖同名 `--z-*` 即可。

### 1.3 更新组件库的流程

```bash
# 在组件库分支里改完并验证
cd ZZZLibraryUI
pnpm install --frozen-lockfile
pnpm build        # 产出 dist/index.js、dist/index.css、dist/index.js.map、dist/theme-blog.css
pnpm test:ssr && pnpm test:types && pnpm check:theme
pnpm pack         # 产出 zenless-ui-<版本>.tgz（prepack 会自动再构建一次）

# 回到 Blog：替换 tarball、改 package.json 文件名、重新安装并验证
cd ../Blog
cp ../ZZZLibraryUI/zenless-ui-1.0.8-zzz.1.tgz vendor/
# 若版本号变化，同步修改 package.json 的 file:vendor/... 文件名
pnpm install
pnpm check && pnpm build
```

更完整的同步上游 / 打包约定见 [`../../ZZZLibraryUI/UPSTREAM.md`](../../ZZZLibraryUI/UPSTREAM.md) 与 [`../../ZZZLibraryUI/CHANGELOG.md`](../../ZZZLibraryUI/CHANGELOG.md)。

## 2. SSR 与历史补丁（已修复）

- 上游 `1.0.7` 在 `dist/index.js` 模块顶层直接调用 `requestAnimationFrame`（回调内用 `document.getAnimations()`），`vite-ssg` 在 Node 里 import 就会抛 `ReferenceError: requestAnimationFrame is not defined`，所以旧方案需要 `pnpm patch`。
- 本地分支已在源码修复：`src/utils/animate-sync.js` 只在客户端 `app.use()` 时调用 `startAnimationSync()`，并对 `document` / `getAnimations` / `requestAnimationFrame` 判空；页面隐藏时暂停。
- 同时修复了 `ZScrollbar` 在 setup 阶段读取 `document` 的问题（`getScrollbarWidth` 移入 `onMounted`），因此 `ZScrollbar / ZSelect / ZModal / ZDrawer / ZMenu` 现在都可以在 Node SSR 中渲染；旧文档“ZScrollbar 的 document 只在客户端交互时触发”的说法不准确，已按当前实现更正。
- **Blog 不再需要任何 SSR 补丁**；若未来升级上游版本，先跑 `pnpm build`（含 `vite-ssg`）确认 `requestAnimationFrame` 守卫仍在。

## 3. 可用组件与能力

组件库共 40 个全局组件（可具名导入），与上游 1.0.7 的 `.z-*` 类名、组件名保持兼容：

| 分类 | 组件 |
| --- | --- |
| 基础 | `ZButton`、`ZIcon`、`ZLink`、`ZTag`、`ZBadge`、`ZCard`、`ZPattern` |
| 布局 / 滚动 | `ZScrollbar`、`ZCollapse` + `ZCollapseItem`、`ZTabs` + `ZTabPanel`、`ZBacktop` |
| 导航 | `ZMenu` + `ZMenuItem` + `ZSubMenu`、`ZDropdown` + `ZDropdownItem`、`ZPagination` |
| 表单 | `ZInput`、`ZTextarea`、`ZSelect` + `ZOption`、`ZRadio` / `ZRadioGroup` / `ZRadioButton`、`ZCheckbox` / `ZCheckboxGroup` / `ZCheckboxButton`、`ZSwitch`、`ZSlider`、`ZForm` + `ZFormItem` |
| 反馈 | `ZTooltip`、`ZModal`、`ZDrawer`、`ZMessage`（具名导出 / `useMessage()`）、`ZProgress` |
| 数据 | `ZTable` + `ZTableColumn` |

本分支新增 / 修复的能力：

- **ZIcon**：保留 25 个字体图标（`home` / `search` / `loading` / `error` / `success` / `check` / `close` / `undo` / `plus` / `circle-plus` / `minus` / `circle-minus` / `arrow-left|right|top|bottom` / `caret-left|right|top|bottom` / `info` / `bold` / `italic` / `visible` / `invisible`），并新增 7 个内置 SVG 回退：`menu`、`grid`、`monitor`、`users`、`play`、`code`、`chevron`。图标节点带 `aria-hidden="true"`，需要语义时由使用方提供 `aria-label` 或可见文字。
- **ZDropdown / ZDropdownItem**：`ZDropdownItem` 新增 `selected?: boolean`（选中态，primary 底 + 黑字）；`ZDropdown` 支持 Esc 关闭、ArrowUp / ArrowDown 移动、Enter / Space 选择、焦点归还、`aria-haspopup` / `aria-expanded` / `role="menu"` / `inert` 与卸载监听清理。Blog 原有的 `trigger="click"`、`:hide-on-command="false"`、手动 `is-active` 高亮继续兼容。
- **ZProgress**：新增 `gradient?: boolean`（黄绿渐变填充，`--z-gradient-yellow` → `--z-gradient-green`）；默认仍保持上游视觉。
- **ZLink**：`icon` prop 已实现（在文字前渲染图标）；`click` 在未 `disabled` 时始终触发（带 `href` 也触发，不阻止原生跳转）。
- **ZMessage / useMessage**：`ZMessage` 可从包根具名导入；新增 `isBold` prop；`useMessage()` 返回可调用函数并带 `success` / `warning` / `error`，支持 `useMessage(payload, type?)` 与 `{ message, type, duration }` 载荷；SSR / 无 DOM 环境安全。
- **ZRadio / ZCheckbox**：补齐 `label` prop；`ZRadioGroup` 不再重复 emit `update:modelValue`。
- **焦点环**：`packages/theme/focus.css` 为按钮、链接、下拉项、输入框与 radio/switch 可见 label 提供统一 `:focus-visible` 环（使用 `--z-focus-ring-*` token，`:where()` 低权重，Blog 现有焦点环覆盖仍胜出）。
- **类型**：`types/index.d.ts` 覆盖 40 个组件、插件、`locale`、`useZenless`、`useMessage` 与 `GlobalComponents`，不再需要手写 `declare module 'zenless-ui'`。

Blog 当前实际使用的组件集中在 4 个文件：`ToolsPage.vue`、`EntertainmentPage.vue`、`AppHeader.vue`、`news/NewsFeed.vue`（`ZButton / ZTag / ZLink / ZIcon / ZDropdown / ZDropdownItem / ZPattern`）。

## 4. 主题 token 与 Blog preset

- 默认 token：[`../../ZZZLibraryUI/packages/theme/tokens.css`](../../ZZZLibraryUI/packages/theme/tokens.css)（58 个 `--z-*`，默认值等于上游 1.0.7 的实际生效视觉）。
- Blog preset：[`../../ZZZLibraryUI/packages/theme/preset-blog.css`](../../ZZZLibraryUI/packages/theme/preset-blog.css)（36 个 `:root` 覆盖，构建后为 `dist/theme-blog.css`，包导出 `zenless-ui/theme-blog.css`）。
- 不加载 preset 时视觉与上游 1.0.7 一致；Blog 加载 preset 后：

| token | 默认（上游） | Blog preset | 用途 |
| --- | --- | --- | --- |
| `--z-color-primary` / `--z-color-physical` | `#008bff` / `#f0d12a` | `#f1d801` | primary / physical 按钮、标签、链接、进度 |
| `--z-color-success` | `#00cc0d` | `#6bbd00` | 成功态、焦点环等 |
| `--z-color-warning` | `#ffc300` | `#ffe94a` | 高亮 / hover 黄 |
| `--z-gradient-yellow` / `--z-gradient-green` | `#ffea00` / `#91bc00` | `#f1d801` / `#6bbd00` | 高亮 / 按压动画渐变 |
| `--z-color-border` / `--z-color-surface` / `--z-color-surface-strong` | `#333` / `#1c1c1c` / `#323232` | `#333` / `#0b0b0b` / `#101010` | 描边与深色表面 |
| `--z-color-text` / `--z-color-text-muted` | `#fff` / `#808080` | `#d8d5cf` / `#9a9a9a` | 正文 / 次级文字 |
| `--z-focus-ring-color` / width / offset | `#008bff` / `2px` / `3px` | `#6bbd00` / `2px` / `3px` | 焦点环 |
| `--z-skew-angle` | `-20deg` | `-28deg` | 斜切高亮 / 动画 |
| `--z-animate-color-duration` / `--z-animate-size-duration` | `1s` / `0.33s` | `1.48s` / `0.68s` | 高亮动画节奏 |

- 这些 token 通过 `var(--z-*, 上游原值)` 在组件 SCSS 中生效；`packages/theme/animation.scss` 的 `z_ani_*` 关键帧也用 token（**不要重命名 `z_ani_*`**，`animate-sync` 按动画名同步 `currentTime`）。
- Blog 的站点个性化（工具卡 / 游戏卡两套构图、切角 `clip-path`、尺寸与间距、`//` 前缀等）仍留在 `Blog/src/styles/`，没有搬进组件库。

## 5. 用法示例

```vue
<template>
  <ZButton type="physical" highlight>提交</ZButton>
  <ZTag type="primary" plain>绝区零</ZTag>
  <ZIcon name="grid" :size="16" color="success" />
  <ZProgress :percent="62" gradient />
  <ZLink href="https://example.com" icon="chevron" target="_blank" rel="noopener noreferrer">查看</ZLink>
  <ZDropdown trigger="click" :hide-on-command="false" @command="choose">
    <ZButton hollow icon="arrow-bottom">切换</ZButton>
    <template #dropdown>
      <ZDropdownItem command="a" :selected="current === 'a'">选项 A</ZDropdownItem>
      <ZDropdownItem command="b" :selected="current === 'b'">选项 B</ZDropdownItem>
    </template>
  </ZDropdown>
</template>
```

脚本里可用：

```ts
import { useMessage, useZenless } from 'zenless-ui'

const message = useMessage()
message('保存成功')
message('出错了', 'error')
message.success('完成')

const zenless = useZenless()   // { isBold, isItalic, locale }；未安装插件时为 undefined
```

## 6. 站点覆盖约定（Blog 依赖的“隐性公共 API”）

以下类名 / 结构被 Blog 样式或模板直接依赖，组件库维护时**不要改名或破坏**：

- `.z-button` 与修饰类 `.z-button--physical` / `--hollow` / `--default` / `--round` / `--circle`、内部 `.z-button__content`、`.z-button__icon`；
- `.z-tag` 及 `.z-tag__content`；`.z-link`；`.z-dropdown__content`、`.z-dropdown-item`；`.z-pattern--stripes`；`.z-icon-*`。
- **不要提高组件样式权重**、不要加 `!important`，也不要改变“组件库 CSS 在前、站点样式在后”的顺序；否则 Blog 的覆盖会失效。
- **不要给按钮加切角 / 斜块**（历史决定：两版形状改造在 48px 高度上都更差，已回滚；只调尺寸与配色）。
- 游戏卡（`gf-*`）与工具卡（`tools-*`）是两套刻意区分的构图，样式前缀不要合并。
- Blog 目前仍保留 `app/components/GameIcon.vue`（grid / monitor / users 等内联 SVG）与图床下拉的手动 `is-active` 高亮；组件库的新能力（`ZIcon` SVG 回退、`ZDropdownItem.selected`）已经可用，后续可再评估是否替换，但本轮未改这些页面代码。
- **更正**：Blog 的“查看源码”胶囊描边（`border-radius: 9999px` + `1px solid #333`）是站点 [`src/styles/ent-games.less`](../src/styles/ent-games.less) 的 `.gf-repo.z-link` 自绘，不是组件库原生样式；组件库 `.z-link` 原生只提供 inline-flex 布局、`type="physical"` 颜色等。
- 图标字体实际 charset 有 26 个码位、25 个可用图标名（`e627` 为未使用的重复定义，已从 CSS 去掉）；7 个缺失字形由 `ZIcon` 的 SVG 回退提供。

## 7. 改完自检

```bash
cd ZZZLibraryUI
pnpm install --frozen-lockfile
pnpm build                 # vite build + copy-theme
pnpm test:ssr              # Node SSR 冒烟（35 项）
pnpm test:types            # types/index.d.ts + type-tests
pnpm check:theme           # token / preset / z_ani / 图标一致性

cd ../Blog
pnpm check                 # build-content + vue-tsc
pnpm build                 # fetch-projects + build-content + vite-ssg build + postbuild
```

构建后在预渲染 HTML 中应能搜到 `z-button` / `z-tag`（如 `dist/tools/index.html`、`dist/entertainment/index.html`），构建 CSS 中应同时出现默认 `--z-color-primary:#008bff` 与 preset 的 `--z-color-primary:#f1d801`（后者生效）。

2026-12-15 本地验证记录（含独立验收）：`ZZZLibraryUI` 的 `pnpm install --frozen-lockfile` / `build` / `test:ssr`（35/35）/ `test:types` / `check:theme` 通过；Blog 的 `pnpm install --frozen-lockfile` / `pnpm check` / `pnpm build` 通过；无头 Chromium 核对工具页、游戏卡、390px 移动端、移动导航与二游资讯下拉：主题 token 生效（`--z-color-primary=#f1d801`、`--z-color-success=#6bbd00`）、无横向溢出、无运行时异常；资讯页加载 12 款游戏 / 50 条动态，下拉 5 个 `role=menuitem`，ArrowDown / Escape / aria-expanded / inert 均正常。早前一次探针因外链图床 CDN 的 CORS 偶发未加载资讯数据，属环境限制，不代表页面回归。

## 8. 维护注意

- 组件库分支不在 npm 发布；版本号变更时必须同步更新 Blog `package.json` 里的 tarball 文件名与 `vendor/` 文件。
- `ZZZLibraryUI` 是独立 git 仓库：`origin` 指向 fork <https://github.com/YangZiyueZY/ZZZLibraryUI>，`upstream` 指向上游 <https://github.com/ChrisChan13/zenless-ui>；**不要误推到上游**；上游同步流程见 [`../../ZZZLibraryUI/UPSTREAM.md`](../../ZZZLibraryUI/UPSTREAM.md)。
- 不要手工改 `Blog/node_modules/zenless-ui`；重新 `pnpm install` 会被 tarball 还原。
- 已知未覆盖的无障碍项：`ZMenu` / `ZTabs` / `ZCollapse` / `ZSlider` 等组件的键盘可达性、`ZRadio / ZCheckbox / ZSwitch` 隐藏原生 input 的 `tabindex`（当前 `focus.css` 已准备 `:has(:focus-visible)` 样式）等，后续按需处理。
