import { ref } from 'vue'

/**
 * 图片图床切换：GameNewsPull 仓库里的静态图（游戏图标、影像封面等）
 * 默认走 cdn.bili33.top，用户可在「二游资讯」里切换其它镜像或直连。
 *
 * 选择会写入 localStorage，下次访问沿用。
 */
export type ImageCdnKey = 'bili33' | 'jsd' | 'jsdmirror' | 'jsdmirrorcn' | 'direct'

export interface ImageCdnOption {
  key: ImageCdnKey
  label: string
  hint: string
}

export const IMAGE_CDN_OPTIONS: ImageCdnOption[] = [
  { key: 'bili33', label: '哔33 CDN', hint: '默认 · 国内访问较快，资讯接口也走它' },
  { key: 'jsd', label: 'jsd.onmicrosoft.cn', hint: '镜像' },
  { key: 'jsdmirror', label: 'jsdmirror.com', hint: '镜像' },
  { key: 'jsdmirrorcn', label: 'jsdmirror.cn', hint: '镜像' },
  { key: 'direct', label: '直连 GitHub', hint: 'raw.githubusercontent.com' },
]

const STORAGE_KEY = 'zzzblog:image-cdn'
const REPO = 'YangZiyueZY/GameNewsPull'
const BRANCH = 'main'

const isCdnKey = (value: string): value is ImageCdnKey =>
  IMAGE_CDN_OPTIONS.some((option) => option.key === value)

function readStoredCdn(): ImageCdnKey {
  if (typeof window === 'undefined') return 'bili33'
  try {
    const value = window.localStorage.getItem(STORAGE_KEY)
    if (value && isCdnKey(value)) return value
  } catch {
    // localStorage 不可用时用默认值
  }
  return 'bili33'
}

const cdn = ref<ImageCdnKey>(readStoredCdn())

function buildCdnUrl(key: ImageCdnKey, path: string): string {
  if (key === 'direct') return `https://raw.githubusercontent.com/${REPO}/${BRANCH}/${path}`
  const host: Record<Exclude<ImageCdnKey, 'direct'>, string> = {
    bili33: 'https://cdn.bili33.top/gh',
    jsd: 'https://jsd.onmicrosoft.cn/gh',
    jsdmirror: 'https://cdn.jsdmirror.com/gh',
    jsdmirrorcn: 'https://cdn.jsdmirror.cn/gh',
  }
  return `${host[key]}/${REPO}@${BRANCH}/${path}`
}

/** API JSON 在仓库里的目录：与图片共用同一个图床 */
const API_DIR = 'docs/api/v1'

/** 资讯 API 基址：页面里选哪个 CDN，games.json / latest.json 就从哪个 CDN 取 */
export function apiBaseForCdn(key: ImageCdnKey): string {
  return buildCdnUrl(key, API_DIR)
}

/** 候选 API 基址：当前图床优先，其余按选项顺序兜底（去重） */
export function apiBaseCandidates(current: ImageCdnKey): string[] {
  const keys: ImageCdnKey[] = [
    current,
    ...IMAGE_CDN_OPTIONS.map((option) => option.key).filter((key) => key !== current),
  ]
  return [...new Set(keys.map(apiBaseForCdn))]
}

/** 把 API 返回的各种图片地址还原成仓库内路径（docs/img/...）；外站图片返回 null */
function canonicalRepoPath(source: string): string | null {
  if (!source) return null

  // 相对路径（API 里的 icon_url_local / poster_url_local）
  if (source.startsWith('img/')) return `docs/${source}`

  // GitHub Pages 副本
  if (source.includes('yangziyuezy.github.io/GameNewsPull/')) {
    const rest = source.split('yangziyuezy.github.io/GameNewsPull/')[1] ?? ''
    return rest ? `docs/${rest.split('?')[0]}` : null
  }

  // jsDelivr 系镜像 / raw.githubusercontent
  let rest = ''
  if (source.includes('/gh/')) {
    rest = source.slice(source.indexOf('/gh/') + 4).split('?')[0]
  } else if (source.includes('raw.githubusercontent.com/')) {
    rest = source.slice(source.indexOf('raw.githubusercontent.com/') + 'raw.githubusercontent.com/'.length).split('?')[0]
  } else {
    return null
  }

  const withRef = `${REPO}@${BRANCH}/`
  const plain = `${REPO}/`
  if (rest.startsWith(withRef)) return rest.slice(withRef.length)
  if (rest.startsWith(plain)) return rest.slice(plain.length).replace(`${BRANCH}/`, '')
  return null
}

export function useImageCdn() {
  const setCdn = (key: ImageCdnKey) => {
    if (!isCdnKey(key)) return
    cdn.value = key
    try {
      window.localStorage.setItem(STORAGE_KEY, key)
    } catch {
      // 忽略
    }
  }

  return { cdn, options: IMAGE_CDN_OPTIONS, setCdn }
}

/**
 * 某个图片的候选地址：当前图床优先，其次其它图床轮换，最后直连。
 * 外站图片（如 B 站封面）原样返回。
 */
export function assetCandidates(source: string): string[] {
  const path = canonicalRepoPath(source)
  if (!path) return source ? [source] : []

  const order: ImageCdnKey[] = [cdn.value, ...IMAGE_CDN_OPTIONS.map((option) => option.key).filter((key) => key !== cdn.value)]
  return order.map((key) => buildCdnUrl(key, path))
}
