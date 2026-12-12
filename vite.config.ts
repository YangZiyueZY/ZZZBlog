import { fileURLToPath, URL } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { hostname as osHostname } from 'node:os'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { authorInfo, siteConfig, withBase } from './src/config/site.ts'
import { renderRss } from './scripts/rss.ts'
import { buildVersion } from './scripts/build-version.ts'

/** 本次构建的版本号：同时供客户端常量与 dist/version.json 使用（见 scripts/build-version.ts） */
const appVersion = buildVersion()

/** 构建产物目录，由 configResolved 填充；用于把版本号写进 dist/version.json */
let versionOutDir = ''

/** dist/version.json 的内容（客户端只比对 version，builtAt 仅用于人肉排查） */
const versionPayload = () =>
  JSON.stringify({ version: appVersion, builtAt: new Date().toISOString() }, null, 2) + '\n'

const contentRoutes: string[] = (() => {
  try {
    return JSON.parse(readFileSync(new URL('./.content/routes.json', import.meta.url), 'utf8'))
  } catch {
    return ['/', '/article/', '/tools/', '/entertainment/', '/about/', '/profile/', '/404/']
  }
})()

/**
 * 局域网可访问的主机名白名单。
 *
 * Vite 6+ 默认只放行 `localhost`、`*.localhost` 和 IP 字面量；用「机器名」或
 * mDNS 名（`xxx.local`）访问 dev/preview 时，Host 头会命中 403
 * （"Blocked request. This host ... is not allowed."），页面整页打不开。
 * 所以这里按「本机机器名 + 常见内网域名后缀」显式放行，而不是 `allowedHosts: true`
 * （那等于关掉 Host 校验，任意域名都能打到本机 dev server，存在 DNS rebinding 风险）。
 *
 * 需要临时加别的名字（例如路由器给的别名）时用环境变量：
 *   VITE_ALLOWED_HOSTS=kingdove-pc,blog.lan pnpm dev:lan
 */
const LAN_ALLOWED_HOSTS: string[] = (() => {
  /** 内网专用后缀：mDNS(.local)、家用/办公内网(.lan/.home.arpa)、局域网自建域名(.internal) */
  const hosts = new Set(['.local', '.lan', '.home.arpa', '.internal', 'localhost', '.localhost'])
  const rawName = osHostname().trim()
  // Vite 白名单是「字面量 + 后缀」比较，大小写敏感：浏览器发小写 Host，
  // 但 curl/部分客户端会原样发机器名（可能含大写），两种写法都放行
  for (const name of new Set([rawName, rawName.toLowerCase()].filter(Boolean))) {
    hosts.add(name)
    hosts.add(`${name}.local`)
  }
  for (const raw of (process.env.VITE_ALLOWED_HOSTS ?? '').split(',')) {
    const host = raw.trim().toLowerCase()
    if (host) hosts.add(host)
  }
  return [...hosts]
})()

/** dev 端口：默认 4321，可用 PORT 覆盖（多实例调试时避免抢端口） */
const devPort = Number(process.env.PORT ?? 4321)
const previewPort = Number(process.env.PREVIEW_PORT ?? 4174)

/**
 * Cos 画廊（CosGallery）公开只读 API 的代理：dev / preview 下把同源的
 * `/cos-api/*` 转发到线上接口，绕开浏览器跨域；生产环境由客户端直连
 * （见 app/lib/cosgallery.ts 的 COS_API_BASE，可用 VITE_COS_API_BASE 覆盖）。
 */
const COS_API_PROXY = {
  target: 'https://cos.ailian.kdns.fr',
  changeOrigin: true,
  rewrite: (path: string) => path.replace(/^\/cos-api/, ''),
}

const stripScripts = (html: string) =>
  html
    .replace(/<script\b[^>]*type="module"[^>]*>\s*<\/script>/g, '')
    .replace(/<link\b[^>]*rel="modulepreload"[^>]*>/g, '')

export default defineConfig({
  base: withBase('/'),
  resolve: {
    alias: {
      '@app': fileURLToPath(new URL('./app', import.meta.url)),
      '@shared': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  define: {
    // 把部署路径注入客户端代码（Node 脚本走 process.env，见 src/config/site.ts）
    __SITE_BASE__: JSON.stringify(siteConfig.base),
    __SITE_URL__: JSON.stringify(siteConfig.site),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    /**
     * 本次构建的版本号。客户端拿它和运行时拉到的 /version.json 比对，
     * 不一致就提示用户刷新（见 app/lib/version.ts）。必须与 dist/version.json 同源。
     */
    __APP_VERSION__: JSON.stringify(appVersion),
    // 固定时区下的日期标签，避免客户端时区不同导致 hydration 不一致
    __BUILD_DATE_LABEL__: JSON.stringify(
      new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric' }).format(new Date()).replace('/', '月') + '日',
    ),
  },
  server: {
    // host: true = 监听 0.0.0.0，局域网设备才能连进来
    host: true,
    port: devPort,
    // 端口被占用时直接报错，而不是悄悄换到 4322 —— 否则你分享出去的
    // http://<局域网IP>:4321 链接会指向一个没人监听的端口（打不开）
    strictPort: true,
    allowedHosts: LAN_ALLOWED_HOSTS,
    proxy: { '/cos-api': COS_API_PROXY },
  },
  preview: {
    host: true,
    port: previewPort,
    strictPort: true,
    allowedHosts: LAN_ALLOWED_HOSTS,
    proxy: { '/cos-api': COS_API_PROXY },
  },
  plugins: [
    vue(),
    {
      // 开发环境实时输出 RSS：否则 /rss.xml 会被 SPA fallback 成 index.html
      name: 'zzz-blog-rss-dev',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const pathname = req.url?.split('?')[0] ?? ''
          if (!pathname.endsWith('/rss.xml')) {
            next()
            return
          }
          try {
            res.setHeader('Content-Type', 'application/rss+xml; charset=utf-8')
            res.setHeader('Cache-Control', 'no-cache')
            res.end(renderRss())
          } catch (error) {
            next(error)
          }
        })
      },
    },
    {
      /**
       * 开发环境提供 /version.json：与生产产物（dist/version.json）同名同结构，
       * 让版本探测逻辑在 dev 下也能跑通。
       * 默认返回当前构建的版本号，即「没有新版本」；验证提示条时用
       *   VERSION_OVERRIDE=xxx pnpm dev:lan
       * 造一个「服务端已更新」的假象（刷新页面后应弹出更新提示条）。
       */
      name: 'zzz-blog-version-dev',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const pathname = req.url?.split('?')[0] ?? ''
          if (!pathname.endsWith('/version.json')) {
            next()
            return
          }
          const version = process.env.VERSION_OVERRIDE?.trim() || appVersion
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          // 版本号用于判断「要不要刷新」，任何一层缓存留旧值都会让判断失效
          res.setHeader('Cache-Control', 'no-store')
          res.end(JSON.stringify({ version, builtAt: new Date().toISOString() }))
        })
      },
    },
    {
      /**
       * 构建结束把版本号写成 dist/version.json。
       *
       * 必须在这里写而不是只交给 scripts/postbuild.ts：postbuild 是另一个进程，
       * 重新算一次版本号就可能和上面 define 注入的 __APP_VERSION__ 对不上，
       * 客户端会立刻判定「有新版本」，形成刷新死循环。同一进程写同一个值最稳。
       */
      name: 'zzz-blog-version-json',
      apply: 'build',
      configResolved(config) {
        versionOutDir = resolve(config.root, config.build.outDir)
      },
      closeBundle() {
        writeFileSync(resolve(versionOutDir, 'version.json'), versionPayload(), 'utf8')
      },
    },
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        name: siteConfig.blogName,
        short_name: authorInfo.name,
        description: siteConfig.description,
        lang: siteConfig.lang,
        start_url: withBase('/article/'),
        scope: withBase('/'),
        display: 'standalone',
        background_color: '#000000',
        theme_color: '#000000',
        icons: [
          { src: withBase('/pwa-192.png'), sizes: '192x192', type: 'image/png' },
          { src: withBase('/pwa-512.png'), sizes: '512x512', type: 'image/png' },
          { src: withBase('/pwa-512.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,webp,png,ico,svg,woff2}'],
        navigateFallback: null,
        /**
         * 关键：不让「目录式 URL」（/article/、/tools/ …）命中预缓存里的 index.html。
         *
         * workbox 的预缓存默认 directoryIndex='index.html'：访问 /ZZZBlog/article/
         * 会被改写成 article/index.html 并直接从 Cache Storage 应答（cache-first），
         * 于是服务端更新后，没换 SW 的客户端永远拿旧 HTML —— 这正是「托管已更新但
         * 页面一直是旧的」的根因。置 null 后导航请求不再被预缓存拦截，落到下面
         * navigate 的 NetworkFirst 上，普通刷新就能拿到服务端最新 HTML；
         * HTML 仍留在预缓存里，作为离线兜底（网络超时 3 秒后回退）。
         */
        directoryIndex: null,
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === 'navigate',
            handler: 'NetworkFirst',
            options: { cacheName: 'pages', networkTimeoutSeconds: 3 },
          },
        ],
      },
    }),
  ],
  ssgOptions: {
    dirStyle: 'nested',
    formatting: 'minify',
    includedRoutes: () => contentRoutes,
    htmlFileName: (file) => (file === '404/index.html' ? '404.html' : undefined),
    onPageRendered: (route, html) => (route === '/404/' ? stripScripts(html) : html),
  },
})