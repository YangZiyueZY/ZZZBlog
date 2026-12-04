/**
 * zenless-ui 1.0.7 没有随包发布类型声明（package.json 里没有 types 字段），
 * 这里补一份最小声明，让 TS / vue-tsc 认得默认导出的插件、locale 与组件。
 * 组件本身是 JS 写的，props 只在运行时校验，统一按 DefineComponent 处理。
 */
declare module 'zenless-ui' {
  import type { Plugin } from 'vue'

  /** 组件库上下文（useZenless() 的返回值） */
  export interface ZenlessContext {
    isBold: boolean
    isItalic: boolean
    locale: Record<string, unknown>
  }

  /** 内置语言包：locale.zhCn / locale.en / locale.ja … */
  export const locale: Record<string, Record<string, unknown>>

  export function useZenless(): ZenlessContext
  export function useMessage(): Record<string, (...args: unknown[]) => unknown>

  /** 组件库插件：app.use(ZenlessUI, { locale: locale.zhCn }) */
  const ZenlessUI: Plugin
  export default ZenlessUI
}
