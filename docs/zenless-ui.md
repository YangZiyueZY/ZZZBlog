# Zenless UI 组件库（zenless-ui）

> 适用项目：`Blog/`（Vue 3 + Vite + vite-ssg）。
> 上游：文档 <https://chrischan13.github.io/zenless-ui/#/getting-started> · 源码 <https://github.com/ChrisChan13/zenless-ui>（MIT）
> 最近核对：2026-12-05 · 版本 `1.0.7`

## 1. 装在哪、怎么注册

依赖：`package.json` → `"zenless-ui": "1.0.7"`。

入口 [`app/main.ts`](../app/main.ts)：

```ts
// 组件库 CSS 必须排在站点样式之前，同权重时由站点样式覆盖
import 'zenless-ui/dist/index.css'
import '../src/styles/index.less'
import ZenlessUI, { locale } from 'zenless-ui'

export const createApp = ViteSSG(App, { routes, base }, ({ app, router }) => {
  // 全局注册 <ZButton> / <ZTag> …，文案切到简体中文
  app.use(ZenlessUI, { locale: locale.zhCn })
  // …
})
```

- 组件是**全局注册**的，页面 / 组件里直接写 `<ZButton>`，不用逐个 import
- 插件可选参数：`isBold`、`isItalic`、`locale`（内置 `zhCn` / `en` / `ja` / `ko` 等）
- 包本身没有发布类型，补在 [`app/types/zenless-ui.d.ts`](../app/types/zenless-ui.d.ts)（只声明插件、`locale`、`useZenless`、`useMessage` 与组件常量）

## 2. 为什么仓库里有 `patches/zenless-ui@1.0.7.patch`

组件库的 `dist/index.js` 在**模块顶层**直接执行：

```js
requestAnimationFrame(it);   // it() 内部会用 document.getAnimations()
```

构建期 `vite-ssg` 会在 Node 里 import 组件库，于是直接崩：

```text
ReferenceError: requestAnimationFrame is not defined
```

patch 只改这一行，浏览器/客户端行为不变：

```js
if (typeof window !== "undefined") requestAnimationFrame(it);
```

- 版本固定在 `package.json` → `pnpm.patchedDependencies`，补丁文件是 [`patches/zenless-ui@1.0.7.patch`](../patches/zenless-ui@1.0.7.patch)
- **升级组件库时必须重新确认这一行**；上游没修就重新 `pnpm patch zenless-ui@<版本>` 再打一次
- 不要手工改 `node_modules/zenless-ui`：重新 `pnpm install` 会被还原

## 3. 可用组件

| 分类 | 组件 |
| --- | --- |
| 基础 | `ZButton`、`ZIcon`、`ZLink`、`ZTag`、`ZBadge`、`ZCard`、`ZPattern` |
| 布局 / 滚动 | `ZScrollbar`、`ZCollapse` + `ZCollapseItem`、`ZTabs` + `ZTabPanel`、`ZBacktop` |
| 导航 | `ZMenu` + `ZMenuItem` + `ZSubMenu`、`ZDropdown` + `ZDropdownItem`、`ZPagination` |
| 表单 | `ZInput`、`ZTextarea`、`ZSelect` + `ZOption`、`ZRadio` / `ZRadioGroup` / `ZRadioButton`、`ZCheckbox` / `ZCheckboxGroup` / `ZCheckboxButton`、`ZSwitch`、`ZSlider`、`ZForm` + `ZFormItem` |
| 反馈 | `ZTooltip`、`ZModal`、`ZDrawer`、`ZMessage`（配合 `useMessage()`）、`ZProgress` |
| 数据 | `ZTable` + `ZTableColumn` |

## 4. 用法示例

```vue
<template>
  <ZButton type="primary" highlight>提交</ZButton>
  <ZTag type="primary" plain>绝区零</ZTag>
  <ZBadge :value="5"><ZButton>消息</ZButton></ZBadge>
  <ZProgress :percent="62" />
</template>
```

脚本里可用：

```ts
import { useMessage, useZenless } from 'zenless-ui'

const zenless = useZenless()   // { isBold, isItalic, locale }
const message = useMessage()   // 轻提示，节点挂到 body
void zenless
void message
```

## 5. 注意事项

- **CSS 顺序**：`zenless-ui/dist/index.css` 在 `src/styles/index.less` 之前引入；组件库自带一行 `* { margin: 0; padding: 0; box-sizing: border-box }`，已确认不影响现有页面（Tailwind preflight 本来就有同类重置，站点样式带 class 优先级更高）
- **体积**：`dist/index.css` ≈ 76 KB、`dist/index.js` ≈ 78 KB（gzip 约 12 KB / 25 KB），全量进首屏；npm 包只有一个 bundle，即使只用一两个组件也无法按需拆分
- **桌面端风格**：组件按绝区零桌面端设计（尺寸偏大、hover 效果多），移动端要自己在页面里补媒体查询
- **SSR**：插件在 `ViteSSG` 的 hook 里注册，服务端渲染也会注册；已验证 `<ZButton>` / `<ZTag>` / `<ZProgress>` 能进预渲染 HTML。组件内部若直接用 `document`（如 `ZMessage`、`ZScrollbar`），只在客户端交互时触发，不要在 setup 顶层调用
- 样式带 `data-v-*` scope，基本不会和站点 class 冲突

## 6. 落地案例：娱乐页游戏卡

[`app/pages/EntertainmentPage.vue`](../app/pages/EntertainmentPage.vue) 的两张游戏卡（齿轮汉诺塔 / 绝区零圆球碰碰擂台）已改用组件库：

> 2026-12-05 起卡片改成「海报式」布局：`gf-cover`（立绘铺底 + 压字）+ `gf-body`（描述 / 标签 / 一行操作）。
> 与工具页的「工具格」卡刻意用两套构图：游戏卡是上下两段海报、双切角、大立绘；
> 工具卡是网格里的紧凑卡片、单切角、小图标 + 操作行。2026-12-05 晚按需求去掉全部装饰性序号（`01 / 02`、`FEATURED GAME 01`）。

| 位置 | 组件 | 说明 |
| --- | --- | --- |
| 卡面底纹 | `ZPattern type="stripes"`（`.gf-texture`） | 极淡斜纹，`mask-image` 只在上半部显影；不承载任何信息 |
| 封面立绘 | `<img class="gf-art">` | 绝对定位压在 `.gf-cover` 里，居中、底部轻微出边；封面暗场 `.gf-veil` 负责压字可读 |
| 状态 | `ZTag size="small"` | 左上角「可在线游玩」，带绿点与 `backdrop-filter` 磨砂底 |
| 类型 / 平台 / 性质 | `ZTag size="small"` + 自建 `GameIcon` | **只显示图标 + 值**；标签文字降级为 `.gf-sr`（只给读屏用），`title` 属性保留悬停提示 |
| 原作 | `ZTag size="small"` + `ZLink type="physical"` | 作者名链到 GitHub；与其余 chip 同级 |
| 开始游戏 | `ZButton type="physical" size="large"` | **保留组件库原生的 physical 按钮**（酸性黄 + 斜体粗黑 + 箭头），只调高度 / 内边距到 3rem / 1.9rem；`<button>` 不能带 href，点击走 `window.open(url, '_blank', 'noopener,noreferrer')` |
| 查看源码 | `ZLink` | 原生胶囊描边样式（`border-radius: 9999px` + 1px `#333`），箭头在前；悬浮转酸性黄。真正的 `<a href>`，保留新标签页 / 右键复制 |
| 图标 | `app/components/GameIcon.vue`（内联 SVG） | 组件库的 `material_symbols` 是码位子集，没有 grid / monitor / users，这 3 个 chip 图标由自建组件用 16×16 SVG 画 |

- **按钮为什么不做形状改造**：试过按参考图复刻八边形（`clip-path` 四角切角）和斜置块（`skewX` 的 `::before`）两版，在 48px 高度上都把 UI 做花：切角吃掉 1/3 高度、描边沿斜边断裂、斜块与卡片切角互相抢视线。最终按用户判断回到组件库原生按钮 —— 与工具页同一个按钮语言，全站更统一。**后续不要再给按钮加切角 / 斜块**，要改只调尺寸与配色。
- 副标题装饰不用手绘笔触（试过两道渐变条，观感很假），改成副标题左侧一枚斜切小色块（`.gf-sub::before`，黄→绿渐变 + `skewX(-24deg)`）

- 样式集中在 [`src/styles/ent-games.less`](../src/styles/ent-games.less)，类名统一 `gf-*`
- **为什么换前缀**：原来的 `.game-*` 与「二游资讯」`GameCard.vue` 的 `.game-sub` 等撞名，副标题会被资讯卡样式覆盖（变成灰色小字），所以整组改用 `gf-`
- 主题色：按钮 `type="physical"`（库里最接近站点酸性黄的 `#f0d12a`）；标签 / 链接在站点 CSS 里覆盖为 `#f1d801` / `#6bbd00`
- 原作数据在 `games` 数组的 `author` + `authorUrl`，与 `meta` 一起渲染

## 7. 落地案例：移动端顶部导航

[`app/components/AppHeader.vue`](../app/components/AppHeader.vue) 的移动端折叠菜单已整体换成组件库：

| 位置 | 组件 | 说明 |
| --- | --- | --- |
| 右上角折叠按钮 | `ZButton circle` + `ZIcon` | 收起时黑底棋盘格 + `arrow-bottom`；展开时 `type="physical"` 变黄、图标换成 `close` |
| 菜单项 | `ZButton` | 整行按钮，当前页 `type="physical"`；内容是「序号 01/02/03 + 标题 + `arrow-right`」 |
| 搜索框 | 站点原有 `SearchBox` | 非文章页保留在菜单顶部 |

- **图标为什么不是汉堡三条线**：zenless-ui 的 `material_symbols` 是子集字体，字符集只有 25 个码位（`fc-scan` 可查），没有 `menu`，所以用同一套图标里的 `arrow-bottom`（展开）/ `close`（收起）表达折叠状态；要严格复刻汉堡图标只能另加字形
- **导航方式**：`ZButton` 渲染成 `<button>`，点击走 `router.push(href)` 并收起菜单；同时保留 `aria-expanded` / `aria-controls` / `aria-current`，外点关闭与 `Esc` 关闭照旧
- 样式在 [`src/styles/mobile-header.less`](../src/styles/mobile-header.less)；旧的 `.mobile-menu-wrapper` / `.nav-mobile` 规则已从 `components.less` 移除，`navList` 也不再需要 `icon` 字段

## 8. 改完自检

```bash
cd Blog
npx vue-tsc --noEmit -p tsconfig.json   # 类型
npx vite-ssg build                      # 会验证 SSR 能否 import 组件库
```

构建后在页面源码里搜 `z-button` / `z-tag`，能搜到说明组件已预渲染。

## 9. 落地案例：二游资讯「图床（CDN）」下拉

[`app/components/news/NewsFeed.vue`](../app/components/news/NewsFeed.vue) 的图床切换已从手写 fixed 定位菜单换成组件库下拉：

| 位置 | 组件 | 说明 |
| --- | --- | --- |
| 触发器 | `ZButton hollow icon="arrow-bottom"` | 文案是当前图床名；`hollow` 对应黑白棋盘格底 |
| 下拉容器 | `ZDropdown trigger="click" :hide-on-command="false"` | 点击展开（触屏可用；库默认 hover）。选中命令后不自动收起，点空白处关闭 |
| 下拉项 | `ZDropdownItem :command="option.key"` | `command` 就是图床 key，`@command="chooseCdn"` 里调 `setCdn()` |
| 当前项 | `is-active` class | 在 `news.less` 里覆盖成站点酸性黄（`#f1d801` 底 + 黑字） |

- 面板宽度、圆角、动效都由组件库的 scoped CSS 提供；`news.less` 只补 `max-width: calc(100vw - 1.5rem)`、`max-height: 60vh`、`overflow-y: auto` 与外层投影，避免窄屏溢出
- 旧的 `.news-cdn-track / .news-cdn-menu / .news-cdn-option` 自定义样式，以及 JS 里的固定定位与 scroll / resize 关闭逻辑（`positionCdnMenu` 等）已删除
- 切换后仍由 `watch(imageCdn)` 触发 `load(true)`，整批资讯从新 CDN 重拉
