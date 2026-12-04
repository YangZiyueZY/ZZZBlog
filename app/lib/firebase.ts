/**
 * Firebase Web SDK 初始化（仅浏览器端）。
 *
 * - 只在客户端动态引入，SSG 预渲染（Node）阶段不会执行；
 * - Web 端 `apiKey` 本就随产物公开，安全边界在 Security Rules / App Check，
 *   不要把它当成密钥去隐藏（详见 https://firebase.google.com/docs/projects/api-keys）；
 * - Analytics 关闭自动 page_view，改为跟随 vue-router 手动上报，避免只统计首屏。
 */
import type { Router } from 'vue-router'
import { initializeApp, type FirebaseApp } from 'firebase/app'
import { initializeAnalytics, isSupported, logEvent, type Analytics } from 'firebase/analytics'

/** 来自 Firebase 控制台 → 项目设置 → 你的应用（zzzblog-8a2d1） */
export const firebaseConfig = {
  apiKey: 'AIzaSyB9doGpjTlDOogXMjV0pbPBCrhMJeCOrC8',
  authDomain: 'zzzblog-8a2d1.firebaseapp.com',
  projectId: 'zzzblog-8a2d1',
  storageBucket: 'zzzblog-8a2d1.firebasestorage.app',
  messagingSenderId: '268805202128',
  appId: '1:268805202128:web:732e81ded15fae3315bed5',
  measurementId: 'G-1950R6S39M',
} as const

let app: FirebaseApp | null = null
let analytics: Analytics | null = null

/** 幂等获取 FirebaseApp 实例 */
export function getFirebaseApp(): FirebaseApp {
  if (!app) app = initializeApp(firebaseConfig)
  return app
}

/** 上一条已上报的路径：初始化与首次 afterEach 可能撞同一页面，去重 */
let lastTrackedPath: string | null = null

/** 上报一次 page_view（SPA 每个路由一条） */
function trackPageView(path: string): void {
  if (!analytics || path === lastTrackedPath) return
  lastTrackedPath = path
  logEvent(analytics, 'page_view', {
    page_path: path,
    page_location: window.location.href,
    page_title: document.title,
  })
}

/**
 * 初始化 Analytics 并接管路由切换的 page_view。
 * 不支持的环境（无 cookie / 被拦截 / 非 https）静默跳过，不影响页面。
 */
export async function initAnalytics(router: Router): Promise<Analytics | null> {
  if (analytics) return analytics
  try {
    if (!(await isSupported())) return null
    analytics = initializeAnalytics(getFirebaseApp(), { config: { send_page_view: false } })
    // Firebase 的 config 会带 update:true 再发一次，导致 send_page_view:false 在首次加载时仍会
    // 触发一条 page_view（实测每条命中一次）。所以落地页交给它，我们只接管后续 SPA 路由切换，
    // 保证「一次页面浏览 = 一条 page_view」。
    lastTrackedPath = router.currentRoute.value.fullPath
    router.afterEach((to, _from, failure) => {
      if (!failure) trackPageView(to.fullPath)
    })
    return analytics
  } catch {
    return null
  }
}

/** 埋点入口：trackEvent('click_download') 之类，未初始化时为 no-op */
export function trackEvent(name: string, params?: Record<string, unknown>): void {
  if (analytics) logEvent(analytics, name, params)
}
