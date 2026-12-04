/// <reference types="vite/client" />

declare const __BUILD_TIME__: string
declare const __BUILD_DATE_LABEL__: string

interface ImportMetaEnv {
  /** 评论服务地址（可选，优先于 public/comments-config.json） */
  readonly VITE_COMMENTS_API?: string
  /** 浏览统计服务地址（可选，默认复用评论服务） */
  readonly VITE_VIEWS_API?: string
  /** 头像服务地址（可选） */
  readonly VITE_COMMENTS_AVATAR?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, any>
  export default component
}
