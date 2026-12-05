/**
 * 抓取米游社帖子里的全部图片，生成评论默认头像池。
 *
 * 来源帖子：《【绝区零】绝区零绳网头像无水印版》
 * https://www.miyoushe.com/sr/article/56199085
 * 发帖人 uid：341516247（哈尼莱蒙）
 *
 * 产物：
 *   assets/comments/default-avatars/source/NN.jpg   原图 + manifest.json（不参与构建）
 *   public/img/comments/default-avatars/NN.webp     256×256 头像（随站点发布）
 *
 * 用法：pnpm avatars:fetch
 *
 * 回退策略（对应需求里的“获取失败 / 下载失败 / 无图片”）：
 *   1. 接口失败、返回空列表、任何一张下载失败或无法解码 → 整个脚本失败退出，
 *      不修改已有产物，线上评论继续用上一次成功下载的头像池；
 *   2. 运行时 Worker 只从固定文件名列表里取（src/avatars.ts），取不到就不分配，
 *      前端回落到昵称首字；
 *   3. 前台图片加载失败（404 / 网络）时 CommentAvatar 也会回落到昵称首字。
 */
import { mkdtemp, mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const POST_ID = '56199085'
const POST_URL = 'https://www.miyoushe.com/sr/article/56199085'
const AUTHOR_UID = '341516247'
const API_URL = `https://bbs-api.miyoushe.com/post/wapi/getPostFull?post_id=${POST_ID}&read=1`
const AVATAR_SIZE = 256
const WEBP_QUALITY = 82

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const sourceDir = join(root, 'assets/comments/default-avatars/source')
const outputDir = join(root, 'public/img/comments/default-avatars')

interface PostImage {
  url: string
  ext: string
  width?: number
  height?: number
}

interface PostDetail {
  uid?: string
  subject?: string
  structured_content?: string
  images?: string[]
}

function abort(message: string): never {
  console.error('[default-avatars] ' + message)
  console.error('[default-avatars] 已保留现有头像池，未做任何修改。')
  process.exit(1)
}

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 30_000)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        Referer: POST_URL,
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
      },
    })
    if (!response.ok) abort(`帖子接口返回 HTTP ${response.status}`)
    return await response.json()
  } catch (error) {
    abort('帖子接口请求失败：' + (error instanceof Error ? error.message : String(error)))
  } finally {
    clearTimeout(timer)
  }
  return null
}

function collectImages(post: PostDetail): PostImage[] {
  const ordered: PostImage[] = []
  const seen = new Set<string>()

  const push = (url: unknown, attributes: Record<string, unknown> = {}) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return
    if (seen.has(url)) return
    seen.add(url)
    ordered.push({
      url,
      ext: typeof attributes.ext === 'string' ? attributes.ext : 'jpg',
      width: typeof attributes.width === 'number' ? attributes.width : undefined,
      height: typeof attributes.height === 'number' ? attributes.height : undefined,
    })
  }

  // structured_content 保留帖内顺序，是最可靠的来源
  if (typeof post.structured_content === 'string' && post.structured_content.trim()) {
    try {
      const ops = JSON.parse(post.structured_content) as Array<{
        insert?: { image?: unknown } | string
        attributes?: Record<string, unknown>
      }>
      for (const op of ops) {
        if (op && typeof op.insert === 'object' && op.insert) push(op.insert.image, op.attributes)
      }
    } catch {
      console.warn('[default-avatars] structured_content 解析失败，改用 post.images')
    }
  }

  // 兜底：接口顶层 images 同样是发帖人上传的帖子图片
  if (Array.isArray(post.images)) for (const url of post.images) push(url)

  return ordered
}

async function downloadImage(image: PostImage, target: string): Promise<void> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 60_000)
  try {
    const response = await fetch(image.url, {
      signal: controller.signal,
      headers: {
        Referer: POST_URL,
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
      },
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const type = response.headers.get('content-type') ?? ''
    if (type && !type.startsWith('image/')) throw new Error('返回的不是图片：' + type)
    const buffer = Buffer.from(await response.arrayBuffer())
    if (buffer.byteLength === 0) throw new Error('空文件')
    // 先用 sharp 解码验证，避免把 HTML 错误页当图片写进仓库
    await sharp(buffer).metadata()
    await writeFile(target, buffer)
  } finally {
    clearTimeout(timer)
  }
}

async function main(): Promise<void> {
  console.log('[default-avatars] 读取帖子 ' + POST_URL)
  const payload = await fetchJson(API_URL)
  const post = (payload as {
    retcode?: number
    message?: string
    data?: { post?: { post?: PostDetail } }
  })?.data?.post?.post

  if (!post) abort('接口没有返回帖子数据')
  if ((payload as { retcode?: number }).retcode !== 0) {
    abort('接口返回错误：' + String((payload as { message?: string }).message ?? 'unknown'))
  }

  const images = collectImages(post)
  console.log(`[default-avatars] 发帖人 uid=${post.uid ?? AUTHOR_UID}，共找到 ${images.length} 张图片`)
  if (!images.length) abort('帖子里没有可用的图片')
  if (images.length !== 11) {
    console.warn(
      `[default-avatars] 注意：图片数量 ${images.length} 与 Worker 的 DEFAULT_AVATAR_FILES（11 个）不一致，` +
        '请同步 ZZZBlogComments/src/avatars.ts'
    )
  }

  // 临时目录必须和产物在同一分区，rename 才能原子替换；结束时删除
  const workDir = await mkdtemp(join(root, '.tmp-default-avatars-'))
  const nextSource = join(workDir, 'source')
  const nextOutput = join(workDir, 'webp')
  await mkdir(nextSource, { recursive: true })
  await mkdir(nextOutput, { recursive: true })

  try {
    const manifestImages: Array<PostImage & { file: string }> = []
    for (const [index, image] of images.entries()) {
      const stem = String(index + 1).padStart(2, '0')
      const sourceFile = stem + '.jpg'
      const target = join(nextSource, sourceFile)
      console.log(`[default-avatars] (${index + 1}/${images.length}) 下载 ${image.url}`)
      try {
        await downloadImage(image, target)
      } catch (error) {
        abort(
          `第 ${index + 1} 张图片下载失败：` +
            (error instanceof Error ? error.message : String(error))
        )
      }

      const outputFile = stem + '.webp'
      await sharp(target)
        .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover' })
        .webp({ quality: WEBP_QUALITY, effort: 6 })
        .toFile(join(nextOutput, outputFile))

      manifestImages.push({ ...image, file: outputFile })
    }

    await writeFile(
      join(nextSource, 'manifest.json'),
      JSON.stringify(
        {
          postId: POST_ID,
          postUrl: POST_URL,
          authorUid: post.uid ?? AUTHOR_UID,
          authorName: '哈尼莱蒙',
          subject: post.subject ?? '',
          downloadedAt: new Date().toISOString(),
          size: AVATAR_SIZE,
          images: manifestImages,
        },
        null,
        2
      ) + '\n'
    )

    // 全部成功后才替换线上目录，任何失败都不会留下半套头像
    const oldSourceBackup = join(workDir, 'old-source')
    const oldOutputBackup = join(workDir, 'old-output')
    await replaceDir(sourceDir, nextSource, oldSourceBackup)
    await replaceDir(outputDir, nextOutput, oldOutputBackup)

    const files = (await readdir(outputDir)).filter((name) => name.endsWith('.webp')).sort()
    console.log(`[default-avatars] 已生成 ${files.length} 张头像：${files.join(', ')}`)
  } finally {
    await rm(workDir, { recursive: true, force: true })
  }
}

/** 用新目录替换旧目录；旧目录先移到临时区，替换后随 workDir 一起清理 */
async function replaceDir(target: string, next: string, backup: string): Promise<void> {
  await mkdir(dirname(target), { recursive: true })
  try {
    await rename(target, backup)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  await rename(next, target)
}

main().catch((error) => {
  abort(error instanceof Error ? (error.stack ?? error.message) : String(error))
})
