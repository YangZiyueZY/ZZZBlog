import { execFileSync } from 'node:child_process'

/**
 * 构建版本号：唯一来源。
 *
 * 客户端拿它和运行时拉到的 /version.json 比对，不一致就提示刷新
 * （见 app/lib/version.ts）。它必须在**同一次构建里保持一致**，
 * 否则会出现「本地构建每次都判定有新版本」→ 反复重载的死循环。
 *
 * 取值顺序：
 *  1. GITHUB_SHA（Actions 里注入）：同一次提交重复构建得到同一个版本号，
 *     重跑工作流不会让所有客户端无谓地重载一次；
 *  2. git rev-parse 的短 SHA：本地构建确定性，而且 Vite 与 postbuild 分属
 *     两个进程，靠它才能算出同一个值（时间戳每次都会变，不能用）；
 *  3. 兜底时间戳：既无 CI 也没有 git 时才会走到，此时版本号只在单进程内稳定。
 */
let cached: string | null = null

const gitSha = (): string => {
  try {
    return execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
      cwd: new URL('..', import.meta.url).pathname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return ''
  }
}

export function buildVersion(): string {
  if (cached) return cached
  const sha = (process.env.GITHUB_SHA ?? '').trim()
  cached = sha ? sha.slice(0, 12) : gitSha() || `dev-${Date.now().toString(36)}`
  return cached
}
