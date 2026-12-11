import { ref } from 'vue'

/**
 * Cos 画廊收藏：收藏完全落浏览器 IndexedDB，主键 = 图片原图 URL，
 * 无需账号、不上传服务端。
 *
 * 表结构与 CosGallery 对齐（库 `zzzblog-cosgallery` / 表 `favorites` / keyPath = key /
 * 索引 created_at），但**不缓存图片 blob**：收藏只存元数据，缩略图仍走 CDN，
 * 免得几 MB 的原图把 IDB 配额撑爆（CosGallery 的图片缓存表这里是多余的）。
 *
 * 降级原则：SSR（vite-ssg 预渲染，无 window / indexedDB）、隐私模式、用户禁用存储、
 * 表结构损坏——一律静默降级成「空列表」或 `'failed'`，绝不把异常抛给 UI。
 * 收藏只是锦上添花，不能因为它把整页打崩。
 */

/** IndexedDB 库名（与 CosGallery 站点无关，各自浏览器里独立） */
const IDB_NAME = 'zzzblog-cosgallery'
const IDB_VERSION = 1
const STORE_FAVORITES = 'favorites'
const IDB_INDEX_CREATED_AT = 'created_at'

export interface CosFavoriteInput {
  /** 图片原图地址（主键） */
  url: string
  provider: string
  post_id: string
  post_url: string
  title: string
  author: string
  game: string
  source: string
  width?: number | null
  height?: number | null
}

export interface CosFavoriteRecord extends CosFavoriteInput {
  key: string
  /** 收藏时间（毫秒时间戳） */
  created_at: number
}

/* ===== 基础工具 ===== */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const asText = (value: unknown): string => (typeof value === 'string' ? value : '')

const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

/** 当前环境能不能用 IndexedDB（SSR 预渲染 / 非浏览器上下文一律 false） */
function idbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof indexedDB !== 'undefined'
}

/* ===== 模块级响应式状态 ===== */

/** 收藏总数（响应式，供工具条展示） */
export const cosFavoriteCount = ref(0)
/** 是否已完成首次加载 */
export const cosFavoriteReady = ref(false)

/** 当前收藏列表（响应式源，按 created_at 倒序） */
const items = ref<CosFavoriteRecord[]>([])
/** 主键集合：isCosFavorite 走 O(1) 查询 */
const keys = new Set<string>()
/** 内部版本号：让 isCosFavorite 在模板里也是响应式的（不依赖 Set 的响应式包装） */
const favoriteRevision = ref(0)
/** 首次加载的 promise（loadCosFavorites 幂等） */
let loadPromise: Promise<void> | null = null

/** 一次性写回列表 / 主键集合 / 总数 / 版本号，保持四处永远同步 */
function commit(next: CosFavoriteRecord[]): void {
  const sorted = next.slice().sort((a, b) => b.created_at - a.created_at)
  items.value = sorted
  keys.clear()
  for (const record of sorted) keys.add(record.key)
  cosFavoriteCount.value = sorted.length
  favoriteRevision.value += 1
}

/* ===== IndexedDB 连接 ===== */

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (!idbAvailable()) {
      reject(new Error('当前环境不支持 IndexedDB'))
      return
    }

    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(IDB_NAME, IDB_VERSION)
    } catch (cause) {
      // 隐私模式 / 沙箱 iframe：open 本身就可能同步抛
      reject(cause instanceof Error ? cause : new Error('IndexedDB 打开失败'))
      return
    }

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_FAVORITES)) {
        const store = db.createObjectStore(STORE_FAVORITES, { keyPath: 'key' })
        store.createIndex(IDB_INDEX_CREATED_AT, 'created_at')
      }
    }
    request.onsuccess = () => {
      const db = request.result
      // 其它标签页要升级结构时主动让路，否则那边的 open 会一直 blocked
      db.onversionchange = () => {
        db.close()
        dbPromise = null
      }
      resolve(db)
    }
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 打开失败'))
  })

  // 打开失败不要缓存坏 promise，下次操作还能重试一次
  dbPromise.catch(() => {
    dbPromise = null
  })
  return dbPromise
}

/** 跑一次单表事务，把 IDB 的 request/transaction 事件收敛成 promise */
function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        let tx: IDBTransaction
        try {
          tx = db.transaction(STORE_FAVORITES, mode)
        } catch (cause) {
          // 连接被别的标签页 versionchange 关掉后事务会同步抛：丢句柄，下次重开
          dbPromise = null
          reject(cause instanceof Error ? cause : new Error('IndexedDB 事务创建失败'))
          return
        }
        const request = run(tx.objectStore(STORE_FAVORITES))
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error ?? new Error('IndexedDB 请求失败'))
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB 事务中断'))
      }),
  )
}

function putRecord(record: CosFavoriteRecord): Promise<IDBValidKey> {
  return withStore<IDBValidKey>('readwrite', (store) => store.put(record))
}

function deleteRecord(key: string): Promise<undefined> {
  return withStore<undefined>('readwrite', (store) => store.delete(key))
}

/* ===== 读盘数据归一化 ===== */

/**
 * 库里读出的行不一定是本版本写进去的（旧版本 / 手改 / 导入的 JSON）：
 * 缺字段补空、key 与 url 强制对齐、created_at 兜底，杜绝 UI 拿到 undefined。
 */
function normalizeRecord(raw: unknown, fallbackCreatedAt: number): CosFavoriteRecord | null {
  if (!isRecord(raw)) return null
  const url = asText(raw.url) || asText(raw.key)
  if (!url) return null
  return {
    key: url,
    url,
    provider: asText(raw.provider),
    post_id: asText(raw.post_id),
    post_url: asText(raw.post_url),
    title: asText(raw.title),
    author: asText(raw.author),
    game: asText(raw.game),
    source: asText(raw.source),
    width: asNumber(raw.width),
    height: asNumber(raw.height),
    created_at: asNumber(raw.created_at) ?? fallbackCreatedAt,
  }
}

/* ===== 对外 API ===== */

/** 当前图是否已收藏（响应式：内部依赖版本号，模板里直接调用即可） */
export function isCosFavorite(url: string): boolean {
  void favoriteRevision.value
  if (!url) return false
  return keys.has(url)
}

/** 已收藏列表（按收藏时间倒序；返回浅拷贝，调用方随便排序不会改到内部状态） */
export function listCosFavorites(): CosFavoriteRecord[] {
  void favoriteRevision.value
  return items.value.slice()
}

/** 首次进入时加载一次（幂等；SSR / IDB 不可用时直接标 ready 并返回空列表） */
export function loadCosFavorites(): Promise<void> {
  if (loadPromise) return loadPromise

  loadPromise = (async () => {
    if (!idbAvailable()) {
      // SSR 预渲染 / 非浏览器上下文：当成「没有收藏」，不报错
      commit([])
      cosFavoriteReady.value = true
      return
    }
    try {
      const rows = await withStore<unknown[]>('readonly', (store) => store.getAll())
      const byKey = new Map<string, CosFavoriteRecord>()
      for (const raw of rows) {
        const record = normalizeRecord(raw, 0)
        if (!record) continue
        // 同一 URL 出现多条（旧版本写重了）时留收藏时间最新的那条
        const existing = byKey.get(record.key)
        if (!existing || record.created_at > existing.created_at) byKey.set(record.key, record)
      }
      commit([...byKey.values()])
    } catch {
      // 隐私模式 / 结构损坏：安静地当空收藏，不给用户弹错
      commit([])
    } finally {
      cosFavoriteReady.value = true
    }
  })()

  return loadPromise
}

/** 收藏 / 取消收藏；返回本次动作结果（任何异常都收敛成 'failed'） */
export async function toggleCosFavorite(
  input: CosFavoriteInput,
): Promise<'added' | 'removed' | 'failed'> {
  const url = typeof input?.url === 'string' ? input.url : ''
  if (!url.trim()) return 'failed'
  if (!idbAvailable()) return 'failed'

  try {
    // 先保证读到库里现状，否则「已收藏」判断会漏掉别的标签页 / 上次会话写的记录
    await loadCosFavorites()

    if (keys.has(url)) {
      await deleteRecord(url)
      commit(items.value.filter((record) => record.key !== url))
      return 'removed'
    }

    const record: CosFavoriteRecord = {
      key: url,
      url,
      provider: asText(input.provider),
      post_id: asText(input.post_id),
      post_url: asText(input.post_url),
      title: asText(input.title),
      author: asText(input.author),
      game: asText(input.game),
      source: asText(input.source),
      width: asNumber(input.width),
      height: asNumber(input.height),
      created_at: Date.now(),
    }
    await putRecord(record)
    commit([record, ...items.value])
    return 'added'
  } catch {
    return 'failed'
  }
}

/** 取消收藏（按图片 URL；幂等，删不掉也不抛） */
export async function removeCosFavorite(url: string): Promise<void> {
  const key = typeof url === 'string' ? url : ''
  if (!key.trim()) return
  if (!idbAvailable()) return

  try {
    await loadCosFavorites()
    await deleteRecord(key)
    commit(items.value.filter((record) => record.key !== key))
  } catch {
    // 静默：收藏删不掉不值得打断阅读
  }
}

/**
 * 浏览器里首次 import 就补一次读盘：任何组件只要用到 isCosFavorite / listCosFavorites /
 * cosFavoriteCount，就自动带上库里已有的收藏，不必依赖每个页面都记得调 loadCosFavorites()
 * （它仍然是幂等的，页面再调一次也无所谓）。SSR 预渲染不触发，保证预渲染结果稳定。
 */
if (typeof window !== 'undefined') {
  void loadCosFavorites()
}
