/**
 * 文本净化与哈希。
 * 渲染顺序：先整体 HTML 转义，再套用白名单 Markdown，任何原始 HTML 都会失效。
 * 禁止 img 标签，链接只允许 http/https/mailto。
 */

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}

export function escapeHtml(input: unknown): string {
  return String(input ?? '').replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char)
}

const MD5_SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
]

const MD5_CONSTANTS: number[] = (() => {
  const table: number[] = []
  for (let i = 0; i < 64; i += 1) {
    table.push(Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0)
  }
  return table
})()

function rotateLeft(value: number, shift: number): number {
  return ((value << shift) | (value >>> (32 - shift))) >>> 0
}

function toLittleEndianHex(word: number): string {
  let hex = ''
  for (let i = 0; i < 4; i += 1) {
    hex += ((word >>> (i * 8)) & 0xff).toString(16).padStart(2, '0')
  }
  return hex
}

/** 纯 TS 的 MD5（RFC 1321），返回 32 位小写 hex；用于头像哈希，输入按 UTF-8 处理。 */
export function md5(input: string): string {
  const bytes = new TextEncoder().encode(input)
  const blockCount = ((bytes.length + 8) >> 6) + 1
  const buffer = new Uint8Array(blockCount * 64)
  buffer.set(bytes)
  buffer[bytes.length] = 0x80

  const view = new DataView(buffer.buffer)
  const bitLength = bytes.length * 8
  view.setUint32(buffer.length - 8, bitLength >>> 0, true)
  view.setUint32(buffer.length - 4, Math.floor(bitLength / 0x100000000) >>> 0, true)

  let a0 = 0x67452301
  let b0 = 0xefcdab89
  let c0 = 0x98badcfe
  let d0 = 0x10325476
  const words = new Uint32Array(16)

  for (let block = 0; block < blockCount; block += 1) {
    for (let i = 0; i < 16; i += 1) {
      words[i] = view.getUint32(block * 64 + i * 4, true)
    }
    let a = a0
    let b = b0
    let c = c0
    let d = d0

    for (let i = 0; i < 64; i += 1) {
      let f = 0
      let g = 0
      if (i < 16) {
        f = (b & c) | (~b & d)
        g = i
      } else if (i < 32) {
        f = (b & d) | (c & ~d)
        g = (5 * i + 1) % 16
      } else if (i < 48) {
        f = b ^ c ^ d
        g = (3 * i + 5) % 16
      } else {
        f = c ^ (b | ~d)
        g = (7 * i) % 16
      }
      const temp = d
      d = c
      c = b
      const sum = (a + f + (MD5_CONSTANTS[i] ?? 0) + (words[g] ?? 0)) | 0
      b = (b + rotateLeft(sum, MD5_SHIFTS[i] ?? 0)) | 0
      a = temp
    }

    a0 = (a0 + a) | 0
    b0 = (b0 + b) | 0
    c0 = (c0 + c) | 0
    d0 = (d0 + d) | 0
  }

  return [a0, b0, c0, d0].map(toLittleEndianHex).join('')
}

/** sha256 hex，用于 ipHash 等。依赖 Web Crypto，Workers 与 Node 18+ 均可用。 */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** 常量时间字符串比较；长度不同也走完整循环，避免提前返回。 */
export function constantTimeEqual(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a)
  const right = new TextEncoder().encode(b)
  let diff = left.length ^ right.length
  const length = Math.max(left.length, right.length)
  for (let i = 0; i < length; i += 1) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0)
  }
  return diff === 0
}

const LINK_PATTERN = /\[([^\]\n]{1,200})\]\(([^()\s]{1,300})\)/g

function safeLinkTarget(raw: string): string | null {
  const value = raw.trim()
  if (!value || value.length > 300) return null
  // eslint-disable-next-line no-control-regex -- 拒绝含控制字符的链接
  if (/[\u0000-\u001F\u007F\s]/.test(value)) return null
  try {
    const parsed = new URL(value)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:' && parsed.protocol !== 'mailto:') {
      return null
    }
    return value
  } catch {
    return null
  }
}

/**
 * 受限 Markdown：粗体、斜体、删除线、行内代码、代码块、引用、链接、换行。
 * 输入先整体转义，再生成标签，因此不会出现用户可控的 HTML。
 */
export function renderMarkdown(input: unknown): string {
  const source = String(input ?? '').replace(/\r\n?/g, '\n')
  const stash: string[] = []
  const keep = (html: string): string => {
    stash.push(html)
    return '\u0000' + (stash.length - 1) + '\u0000'
  }

  let text = source.replace(/\x60\x60\x60([A-Za-z0-9+#._-]{0,16})\n?([\s\S]*?)\x60\x60\x60/g, (_match, language: string, code: string) => {
    const lang = language.toLowerCase()
    const className = lang ? ' class="language-' + lang + '"' : ''
    return keep('<pre><code' + className + '>' + escapeHtml(code.replace(/\n$/, '')) + '</code></pre>')
  })

  text = escapeHtml(text)
  text = text.replace(/\x60([^\x60\n]{1,500})\x60/g, (_match, code: string) => keep('<code>' + code + '</code>'))
  text = text.replace(LINK_PATTERN, (_match, label: string, href: string) => {
    const target = safeLinkTarget(href.replace(/&amp;/g, '&'))
    if (!target) return label
    const attrs = ' rel="nofollow ugc noopener noreferrer" target="_blank"'
    return keep('<a href="' + escapeHtml(target) + '"' + attrs + '>' + label + '</a>')
  })

  text = text.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
  text = text.replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
  text = text.replace(/\*([^*\n]+)\*/g, '<em>$1</em>')

  const blocks: string[] = []
  let quote: string[] = []
  const flushQuote = () => {
    if (!quote.length) return
    blocks.push('<blockquote>' + quote.join('<br>') + '</blockquote>')
    quote = []
  }
  for (const line of text.split('\n')) {
    const quoted = /^&gt;\s?(.*)$/.exec(line)
    if (quoted) {
      quote.push(quoted[1] ?? '')
      continue
    }
    flushQuote()
    if (line.trim()) blocks.push(line)
  }
  flushQuote()

  let html = blocks.join('<br>')
  let previous = ''
  let guard = 0
  while (html !== previous && guard < 8) {
    previous = html
    // eslint-disable-next-line no-control-regex -- 占位符用 NUL 包裹，避免和正文冲突
    html = html.replace(/\u0000(\d+)\u0000/g, (_match, index: string) => stash[Number(index)] ?? '')
    guard += 1
  }
  return html
}

/** 从已净化的 HTML 反推纯文本，用于摘要与 meta。 */
export function plainText(html: unknown): string {
  return String(html ?? '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
}
