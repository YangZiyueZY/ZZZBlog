/**
 * 版本探测：解决「托管已更新，但本地有缓存的客户端一直显示旧内容」。
 *
 * 原理：每次构建产出一份 /version.json（内容 = 本次构建的版本号），客户端
 * 把它和编译期常量 __APP_VERSION__ 比对，不一致就提示用户刷新。真正让页面
 * 变新的动作在 applyUpdate()：先注销 Service Worker、清空 Cache Storage，
 * 再带 ?v=<版本号> 重载 ——
 *   · 注销 + 清缓存：否则导航仍会被旧的 SW 预缓存拦截，刷新等于没刷；
 *   · 带 ?v= 参数：GitHub Pages 对所有文件固定下发 cache-control:max-age=600，
 *     固定 URL 会被 CDN 边缘（Fastly）压住 10 分钟，换个 URL 才能立刻拿到新 HTML。
 *
 * 防死循环：同一次会话里，为某个版本重载过就记进 sessionStorage，不再重复。
 */
import { readonly, ref } from 'vue'
import { withBase } from '../../src/config/site'

/** 服务端最新版本号；非 null 表示「本站有新版本，等用户确认刷新」 */
const pending = ref<string | null>(null)
/** 正在执行「注销 SW + 清缓存 + 带版本号重载」 */
const updating = ref(false)

export const pendingVersion = readonly(pending)
export const isUpdating = readonly(updating)

/** 已经为某个版本重载过（防止重载后仍判定不一致时无限刷新） */
const APPLIED_KEY = 'zzzblog:update:applied'
/** 本次会话已经提示过某个版本（用户点了「稍后」就不再打扰） */
const NOTIFIED_KEY = 'zzzblog:update:notified'

/** 探测间隔；页面从后台切回、从 bfcache 恢复时也会立刻探测 */
const PROBE_INTERVAL = 30 * 60 * 1000

const sessionRead = (key: string): string => {
  try {
    return window.sessionStorage.getItem(key) ?? ''
  } catch {
    /* 隐私模式下 sessionStorage 可能不可用 */
    return ''
  }
}

const sessionWrite = (key: string, value: string): void => {
  try {
    window.sessionStorage.setItem(key, value)
  } catch {
    /* 同上，写不进去只影响去重 */
  }
}

/** 拉取服务端版本号；失败返回空串（离线、接口异常都按「没有新版本」处理） */
async function fetchRemoteVersion(): Promise<string> {
  try {
    const response = await fetch(`${withBase('/version.json')}?t=${Date.now()}`, {
      // ?t= 是给 CDN 用的（边缘按 URL 做 key），no-store 是给浏览器 HTTP 缓存用的
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })
    if (!response.ok) return ''
    const data: unknown = await response.json()
    const version = (data as { version?: unknown } | null)?.version
    return typeof version === 'string' ? version : ''
  } catch {
    return ''
  }
}

let probing = false

async function probe(): Promise<void> {
  if (probing || updating.value) return
  // 后台标签页不探测：切回来时 visibilitychange 会再触发一次
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
  probing = true
  try {
    const remote = await fetchRemoteVersion()
    if (!remote) return
    if (remote === __APP_VERSION__) {
      pending.value = null
      return
    }
    if (sessionRead(APPLIED_KEY) === remote) return
    if (sessionRead(NOTIFIED_KEY) === remote) return
    sessionWrite(NOTIFIED_KEY, remote)
    pending.value = remote
  } finally {
    probing = false
  }
}

const withVersionParam = (href: string, version: string): string => {
  try {
    const url = new URL(href)
    url.searchParams.set('v', version)
    return url.toString()
  } catch {
    return href
  }
}

/** 用户确认刷新：注销 SW → 清缓存 → 带版本号重载 */
export async function applyUpdate(): Promise<void> {
  const version = pending.value
  if (!version || updating.value) return
  updating.value = true
  sessionWrite(APPLIED_KEY, version)
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations()
      await Promise.all(registrations.map((registration) => registration.unregister()))
    }
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys()
      await Promise.all(keys.map((key) => caches.delete(key)))
    }
  } catch {
    /* 清不干净也继续重载：带版本号的 URL 仍能绕开 HTTP / CDN 缓存 */
  }
  window.location.replace(withVersionParam(window.location.href, version))
}

/** 用户选择「稍后」：收起提示，本次会话不再为这个版本打扰 */
export function dismissUpdate(): void {
  pending.value = null
}

/** 重载后地址里会残留 ?v=<版本号>，版本对得上就抹掉，保持 URL 干净 */
function stripVersionParam(): void {
  try {
    const url = new URL(window.location.href)
    if (url.searchParams.get('v') !== __APP_VERSION__) return
    url.searchParams.delete('v')
    window.history.replaceState(window.history.state, '', url.toString())
  } catch {
    /* 忽略 */
  }
}

/** 启动探测：仅客户端调用（SSR / SSG 预渲染阶段直接跳过） */
export function startVersionCheck(): void {
  if (typeof window === 'undefined') return
  stripVersionParam()

  window.setTimeout(() => void probe(), 2000)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void probe()
  })
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) void probe()
  })
  window.setInterval(() => void probe(), PROBE_INTERVAL)
}
