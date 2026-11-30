/**
 * 从 GitHub 拉取项目卡片需要实时对齐的字段（协议、更新时间、star、fork），
 * 写入 src/data/projects.remote.json，供 src/data/projects.ts 在构建时合并。
 *
 * - 构建（pnpm build）会自动执行；本地开发默认用上次快照，不阻塞启动。
 * - 单个仓库失败（限流 / 断网 / 仓库改名）时沿用上次快照，不中断构建；
 *   加 --strict 可让失败直接以非 0 退出。
 * - 提供 GITHUB_TOKEN / GH_TOKEN 时使用它认证，避免匿名接口 60 次/小时的限制。
 * - --offline 或 PROJECTS_OFFLINE=1 跳过网络请求。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { projectSources } from '../src/data/project-sources'

interface RemoteRepo {
  license?: string
  updated?: string
  stars?: number
  forks?: number
}

interface RemoteSnapshot {
  generatedAt: string
  repos: Record<string, RemoteRepo>
}

const OUT = fileURLToPath(new URL('../src/data/projects.remote.json', import.meta.url))
const API = 'https://api.github.com'
const OFFLINE = process.argv.includes('--offline') || process.env.PROJECTS_OFFLINE === '1'
const STRICT = process.argv.includes('--strict')
const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? ''

const readSnapshot = (): RemoteSnapshot => {
  try {
    const raw = JSON.parse(readFileSync(OUT, 'utf8')) as Partial<RemoteSnapshot>
    return { generatedAt: raw.generatedAt ?? '', repos: raw.repos ?? {} }
  } catch {
    return { generatedAt: '', repos: {} }
  }
}

const fetchRepo = async (owner: string, name: string): Promise<RemoteRepo> => {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'zzzblog-project-sync',
  }
  if (token) headers.Authorization = `Bearer ${token}`

  const res = await fetch(`${API}/repos/${owner}/${name}`, {
    headers,
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)

  const data = (await res.json()) as {
    pushed_at?: string
    stargazers_count?: number
    forks_count?: number
    license?: { spdx_id?: string | null } | null
  }

  const result: RemoteRepo = {}
  // 无协议文件时 GitHub 返回 null；协议文件存在但无法识别时 spdx_id 为 NOASSERTION
  const spdx = data.license?.spdx_id
  result.license = !spdx ? '未声明' : spdx === 'NOASSERTION' ? '自定义协议' : spdx
  if (data.pushed_at) result.updated = data.pushed_at.slice(0, 10)
  if (typeof data.stargazers_count === 'number') result.stars = data.stargazers_count
  if (typeof data.forks_count === 'number') result.forks = data.forks_count
  return result
}

async function main() {
  const previous = readSnapshot()
  const next: RemoteSnapshot = { generatedAt: previous.generatedAt, repos: { ...previous.repos } }
  let ok = 0
  let failed = 0

  if (OFFLINE) {
    console.log('[projects] 离线模式：沿用 src/data/projects.remote.json')
  } else {
    for (const repo of projectSources) {
      try {
        const meta = await fetchRepo(repo.owner, repo.name)
        next.repos[repo.name] = { ...previous.repos[repo.name], ...meta }
        ok += 1
        console.log(`[projects] ${repo.name} → ${meta.license ?? '?'} · ${meta.updated ?? '?'} · ★${meta.stars ?? '?'} ⑂${meta.forks ?? '?'}`)
      } catch (error) {
        failed += 1
        console.warn(`[projects] ${repo.name} 拉取失败，沿用上次快照：${(error as Error).message}`)
      }
    }
    if (ok > 0) next.generatedAt = new Date().toISOString()
  }

  // 全部失败且已有快照时不覆盖，避免把可用数据写坏
  if (OFFLINE || ok > 0 || !existsSync(OUT)) {
    writeFileSync(OUT, `${JSON.stringify(next, null, 2)}\n`)
  }

  console.log(
    `[projects] 同步完成：成功 ${ok} / 失败 ${failed} → src/data/projects.remote.json（${Object.keys(next.repos).length} 个仓库）`,
  )
  if (STRICT && failed > 0) process.exitCode = 1
}

void main()
