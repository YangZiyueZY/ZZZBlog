import snapshot from './projects.remote.json'
import { projectSources, type ProjectSource } from './project-sources'

export type ProjectItem = ProjectSource

interface RemoteRepo {
  license?: string
  updated?: string
  stars?: number
  forks?: number
}

interface RemoteSnapshot {
  generatedAt?: string
  repos?: Record<string, RemoteRepo>
}

/** scripts/fetch-projects.ts 生成的 GitHub 快照；字段缺失时回退到 project-sources 的兜底值 */
const remoteRepos: Record<string, RemoteRepo> = (snapshot as unknown as RemoteSnapshot).repos ?? {}

/**
 * 个人主页项目卡片。
 * 文案 / 标签 / 配色来自 project-sources.ts，
 * 协议、更新时间、star、fork 来自构建前自动同步的 GitHub 快照。
 */
export const projects: ProjectItem[] = projectSources.map((source) => {
  const meta = remoteRepos[source.name] ?? {}
  return {
    ...source,
    license: meta.license ?? source.license,
    updated: meta.updated ?? source.updated,
    stars: meta.stars ?? source.stars,
    forks: meta.forks ?? source.forks,
  }
})
