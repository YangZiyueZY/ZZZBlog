import { COS_API_BASE } from './cosgallery'

/**
 * Cos 画廊单图下载：复刻 CosGallery 的 `lib/download.ts` 策略。
 *
 *  - 米游社 / 库街区：图片 CDN 带 ACAO:*，fetch → blob → a[download]（同源 blob，文件名可控）
 *  - 森空岛：图片无 ACAO，fetch 必然被 CORS 拦，直接走 `${COS_API_BASE}/api/download?url=`
 *    （服务端以 attachment 中转）
 *  - 直连失败（跨域 / 断网 / 空内容）自动回落中转，保证「点了就能下」
 *
 * SSR 预渲染时没有 DOM：save* 全部空转，downloadCosImage 直接返回 'relay' 分支，不抛异常。
 */

/** 兜底文件名 */
const FALLBACK_FILE_NAME = 'cos-image.jpg'
/** 已知图片扩展名：末段没有扩展名时补 .jpg */
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|avif|bmp)$/i
/** 非法文件名字符统一换成下划线：保留字母数字 / 点 / 中文 / 连字符 */
const UNSAFE_NAME_RE = /[^\w.\u4e00-\u9fa5-]+/g
/** blob URL 延后回收：立刻 revoke 会让部分浏览器（Safari / Firefox）下载中断 */
const REVOKE_DELAY = 10_000

/** 从 URL 末段推导带扩展名的文件名 */
export function cosFileName(url: string): string {
  const source = typeof url === 'string' ? url : ''
  let base = ''
  try {
    const parsed = new URL(source)
    const segments = parsed.pathname.split('/').filter(Boolean)
    base = decodeURIComponent(segments[segments.length - 1] ?? '')
  } catch {
    // 不是合法绝对 URL（相对路径 / 数据串 / 非法转义）：退到字符串切分
    base = source.split('?')[0].split('/').filter(Boolean).pop() ?? ''
  }
  // 首尾的 _ 与 . 一并去掉：否则 ".gif" 这种只剩扩展名的末段会下载成隐藏文件
  base = base.replace(UNSAFE_NAME_RE, '_').replace(/^[_.]+|[_.]+$/g, '')
  if (!base) return FALLBACK_FILE_NAME
  if (!IMAGE_EXT_RE.test(base)) base = `${base}.jpg`
  return base
}

/** 服务端中转下载地址（相对 COS_API_BASE，dev 下是 /cos-api） */
export function cosDownloadRelayUrl(url: string): string {
  const target = typeof url === 'string' ? url : ''
  return `${COS_API_BASE}/api/download?url=${encodeURIComponent(target)}`
}

/** blob → a[download]（SSR / DOM 异常时静默跳过） */
export function saveCosBlob(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined') return
  try {
    const href = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = href
    anchor.download = fileName || FALLBACK_FILE_NAME
    anchor.rel = 'noopener'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    globalThis.setTimeout(() => URL.revokeObjectURL(href), REVOKE_DELAY)
  } catch {
    // 弹窗拦截 / 极端 DOM 状态下点不了：不抛给 UI
  }
}

/** 远程地址 → a[download]（服务端 attachment 中转用；SSR / DOM 异常时静默跳过） */
export function saveCosHref(href: string, fileName: string): void {
  if (typeof document === 'undefined' || !href) return
  try {
    const anchor = document.createElement('a')
    anchor.href = href
    anchor.download = fileName || FALLBACK_FILE_NAME
    anchor.rel = 'noopener'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } catch {
    // 同上：不能因为一次下载失败把灯箱打崩
  }
}

/** 下载单图，返回实际使用的通道（'blob' 前端直下 / 'relay' 服务端中转） */
export async function downloadCosImage(url: string, provider: string): Promise<'blob' | 'relay'> {
  const target = typeof url === 'string' ? url.trim() : ''
  // 空地址无可下载，也不该误触发一次中转跳转
  if (!target) return 'relay'
  // SSR 预渲染没有 DOM：直接按「走中转」汇报，不产生副作用
  if (typeof window === 'undefined' || typeof document === 'undefined') return 'relay'

  const fileName = cosFileName(target)

  if (provider !== 'skland') {
    try {
      const response = await fetch(target, {
        mode: 'cors',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const blob = await response.blob()
      if (!blob.size) throw new Error('图片内容为空')
      saveCosBlob(blob, fileName)
      return 'blob'
    } catch {
      // 跨域被拦 / 断网 / CDN 拒绝：回落服务端中转
    }
  }

  saveCosHref(cosDownloadRelayUrl(target), fileName)
  return 'relay'
}
