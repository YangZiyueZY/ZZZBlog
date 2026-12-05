/**
 * 本地评论接口 mock（仅开发预览用，不参与构建、不部署）。
 *
 * 用途：在 Cloudflare Worker 尚未部署 / 本机 workerd 跑不起来时，
 * 让文章页评论区有真实交互数据，方便调 UI。
 *
 *   pnpm comments:mock   # http://127.0.0.1:8787
 *   pnpm dev             # 前端
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'

interface MockComment {
  id: number
  parentId: number | null
  name: string
  url: string | null
  avatarHash: string | null
  defaultAvatar: string | null
  contentHtml: string
  contentText: string
  isAdmin: boolean
  isPinned: boolean
  likes: number
  liked: boolean
  createdAt: string
  status: 'approved' | 'pending'
  postSlug: string
  replies: MockComment[]
}

/** 本地预览用：与 Worker 一致的默认头像池文件名 */
const defaultAvatars = ['01.webp', '02.webp', '03.webp', '04.webp', '05.webp', '06.webp', '07.webp', '08.webp', '09.webp', '10.webp', '11.webp']

const now = Date.now()
const iso = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString()

/** 浏览统计也做一份内存版，方便本地预览 */
const viewCounts = new Map<string, number>()
const viewVisits = new Set<string>()
const viewDay = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)

const store: MockComment[] = [
  {
    id: 1,
    parentId: null,
    name: '绳网信号员',
    url: null,
    avatarHash: null,
    defaultAvatar: '09.webp',
    contentHtml: '这篇记录的<strong>排版</strong>真好看，尤其是右上的目录，读长文的时候很方便。',
    contentText: '这篇记录的排版真好看，尤其是右上的目录，读长文的时候很方便。',
    isAdmin: false,
    isPinned: true,
    likes: 12,
    liked: false,
    createdAt: iso(180),
    status: 'approved',
    postSlug: 'article-4',
    replies: [],
  },
  {
    id: 2,
    parentId: null,
    name: 'KingDove',
    url: null,
    avatarHash: null,
    defaultAvatar: '03.webp',
    contentHtml: '谢谢！目录和进度条都是照着「阅读终端」的感觉做的，暗色下看久了眼睛也舒服一点。',
    contentText: '谢谢！目录和进度条都是照着「阅读终端」的感觉做的，暗色下看久了眼睛也舒服一点。',
    isAdmin: true,
    isPinned: false,
    likes: 8,
    liked: true,
    createdAt: iso(150),
    status: 'approved',
    postSlug: 'article-4',
    replies: [],
  },
  {
    id: 3,
    parentId: null,
    name: '安比',
    url: 'https://example.com',
    avatarHash: null,
    defaultAvatar: '07.webp',
    contentHtml: '请问代码块的行内高亮是怎么做的？想抄一份 <code>rehype</code> 配置。',
    contentText: '请问代码块的行内高亮是怎么做的？想抄一份 rehype 配置。',
    isAdmin: false,
    isPinned: false,
    likes: 5,
    liked: false,
    createdAt: iso(95),
    status: 'approved',
    postSlug: 'article-4',
    replies: [],
  },
  {
    id: 4,
    parentId: 3,
    name: 'KingDove',
    url: null,
    avatarHash: null,
    defaultAvatar: '03.webp',
    contentHtml: '用的是 shiki，构建期把代码块渲染成带样式的 HTML，前端只负责展示。',
    contentText: '用的是 shiki，构建期把代码块渲染成带样式的 HTML，前端只负责展示。',
    isAdmin: true,
    isPinned: false,
    likes: 3,
    liked: false,
    createdAt: iso(80),
    status: 'approved',
    postSlug: 'article-4',
    replies: [],
  },
  {
    id: 5,
    parentId: 4,
    name: '安比',
    url: null,
    avatarHash: null,
    defaultAvatar: '06.webp',
    contentHtml: '收到，谢谢站长！<br>那我也去把博客从默认主题换掉。',
    contentText: '收到，谢谢站长！那我也去把博客从默认主题换掉。',
    isAdmin: false,
    isPinned: false,
    likes: 1,
    liked: false,
    createdAt: iso(60),
    status: 'approved',
    postSlug: 'article-4',
    replies: [],
  },
  {
    id: 6,
    parentId: null,
    name: '路人甲',
    url: null,
    avatarHash: null,
    defaultAvatar: '11.webp',
    contentHtml: '路过留名，<del>顺便催更</del>。',
    contentText: '路过留名，顺便催更。',
    isAdmin: false,
    isPinned: false,
    likes: 0,
    liked: false,
    createdAt: iso(20),
    status: 'approved',
    postSlug: 'article-4',
    replies: [],
  },
]

function buildTree(): MockComment[] {
  const approved = store.filter((item) => item.status === 'approved')
  const build = (parentId: number | null): MockComment[] =>
    approved
      .filter((item) => item.parentId === parentId)
      .sort((a, b) => a.id - b.id)
      .map((item) => ({ ...item, replies: build(item.id) }))
  const roots = build(null)
  roots.sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.id - a.id)
  return roots
}

function json(response: ServerResponse, body: unknown, status = 200) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Comment-User, Authorization',
    'Cache-Control': 'no-store',
  })
  response.end(JSON.stringify(body))
}

async function readBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(chunk as Buffer)
  if (!chunks.length) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>
  } catch {
    return {}
  }
}

const BACKTICK = String.fromCharCode(96)

function escape(value: unknown) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function toHtml(text: string) {
  const source = escape(text)
  return source
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .split(BACKTICK)
    .map((part, index) => (index % 2 === 1 ? '<code>' + part + '</code>' : part))
    .join('')
    .replace(/\n/g, '<br>')
}

const server = createServer(async (request, response) => {
  if (!request.url) return json(response, { code: 'not_found' }, 404)
  const url = new URL(request.url, 'http://127.0.0.1:8787')

  if (request.method === 'OPTIONS') {
    response.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Comment-User, Authorization',
      'Access-Control-Max-Age': '86400',
    })
    response.end()
    return
  }

  if (request.method === 'GET' && url.pathname === '/api/config') {
    return json(response, {
      siteName: 'KingDove 的个人博客',
      requireReview: false,
      likeEnabled: true,
      commentMaxLength: 2000,
      turnstileSiteKey: null,
    })
  }

  if (request.method === 'GET' && url.pathname === '/api/health') {
    return json(response, { ok: true, version: 'mock' })
  }

  if (request.method === 'GET' && url.pathname === '/api/views') {
    const slugs = (url.searchParams.get('post_slug') ?? '').split(',').map((item) => item.trim()).filter(Boolean)
    const counts: Record<string, number> = {}
    for (const slug of slugs) counts[slug] = viewCounts.get(slug) ?? 0
    return json(response, { counts })
  }

  if (request.method === 'POST' && url.pathname === '/api/views') {
    const body = await readBody(request)
    const slug = String(body.postSlug ?? '').trim()
    const visitor = String(body.visitorId ?? '').trim()
    if (!slug || !visitor) return json(response, { code: 'invalid_slug', message: '参数不合法' }, 400)
    const key = slug + ':' + visitor + ':' + viewDay()
    if (!viewVisits.has(key)) {
      viewVisits.add(key)
      viewCounts.set(slug, (viewCounts.get(slug) ?? 0) + 1)
    }
    return json(response, { views: viewCounts.get(slug) ?? 0 })
  }

  if (request.method === 'GET' && url.pathname === '/api/comments') {
    // 预览用：不按 slug 过滤，任何文章都能看到同一份演示数据
    const data = buildTree()
    const total = store.filter((item) => item.status === 'approved').length
    return json(response, { data, total, page: 1, limit: 10, pages: 1, sort: 'new' })
  }

  if (request.method === 'POST' && url.pathname === '/api/comments') {
    const body = await readBody(request)
    const content = String(body.content ?? '').trim()
    const name = String(body.name ?? '').trim()
    if (!name) return json(response, { code: 'invalid_name', message: '请填写昵称' }, 400)
    if (!content) return json(response, { code: 'invalid_content', message: '内容不能为空' }, 400)
    const id = store.length + 1
    const comment: MockComment = {
      id,
      parentId: typeof body.parentId === 'number' ? body.parentId : null,
      name,
      url: typeof body.url === 'string' && body.url ? body.url : null,
      avatarHash: null,
      defaultAvatar: defaultAvatars[id % defaultAvatars.length] ?? null,
      contentHtml: toHtml(content),
      contentText: content,
      isAdmin: false,
      isPinned: false,
      likes: 0,
      liked: false,
      createdAt: new Date().toISOString(),
      status: 'approved',
      postSlug: String(body.postSlug ?? 'article-4'),
      replies: [],
    }
    store.push(comment)
    return json(response, { data: comment, pending: false, message: '评论成功' }, 201)
  }

  const likeMatch = /^\/api\/comments\/(\d+)\/like$/.exec(url.pathname)
  if (likeMatch && (request.method === 'POST' || request.method === 'DELETE')) {
    const target = store.find((item) => item.id === Number(likeMatch[1]))
    if (!target) return json(response, { code: 'not_found', message: '评论不存在' }, 404)
    target.liked = request.method === 'POST'
    target.likes = Math.max(0, target.likes + (target.liked ? 1 : -1))
    return json(response, { liked: target.liked, likes: target.likes })
  }

  return json(response, { code: 'not_found', message: '接口不存在' }, 404)
})

const port = Number(process.env.COMMENTS_MOCK_PORT ?? 8787)
server.listen(port, '127.0.0.1', () => {
  console.log('[comments-mock] http://127.0.0.1:' + port + '（仅本地预览，数据在内存中）')
})
