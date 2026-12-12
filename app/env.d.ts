/// <reference types="vite/client" />

declare const __BUILD_TIME__: string
declare const __BUILD_DATE_LABEL__: string
/** 本次构建的版本号（vite.config.ts 的 define 注入，与 dist/version.json 同源） */
declare const __APP_VERSION__: string

interface ImportMetaEnv {
  /** 评论服务地址（可选，优先于 public/comments-config.json） */
  readonly VITE_COMMENTS_API?: string
  /** 浏览统计服务地址（可选，默认复用评论服务） */
  readonly VITE_VIEWS_API?: string
  /** 头像服务地址（可选） */
  readonly VITE_COMMENTS_AVATAR?: string
  /** Cos 画廊 API 基址（可选，默认 https://cos.ailian.kdns.fr；dev 走 vite 代理 /cos-api） */
  readonly VITE_COS_API_BASE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, any>
  export default component
}
