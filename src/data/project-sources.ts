/**
 * 项目卡片的静态部分：文案、语言配色、标签、演示地址，以及拉取失败时的兜底值。
 *
 * GitHub 能提供的字段（协议、更新时间、star / fork）不在这里维护，
 * 由 scripts/fetch-projects.ts 拉取后写入 src/data/projects.remote.json，
 * 再由 src/data/projects.ts 合并覆盖（构建时自动执行）。
 */
export interface ProjectSource {
  name: string
  owner: string
  url: string
  description: string
  language: string
  languageColor: string
  /** 兜底值，仓库可访问时以 GitHub 数据为准 */
  stars: number
  forks: number
  /** 兜底值，仓库可访问时以 GitHub 的 pushed_at 为准 */
  updated: string
  /** 兜底值，仓库可访问时以 GitHub 的 license.spdx_id 为准 */
  license: string
  demo?: string
  tags: string[]
}

export const projectSources: ProjectSource[] = [
  {
    name: 'KingDoveStudio',
    owner: 'YangZiyueZY',
    url: 'https://github.com/YangZiyueZY/KingDoveStudio',
    description:
      '两个自用的媒体解析 / 下载工具合集：网易云音乐与哔哩哔哩解析下载，支持音质与清晰度选择、弹幕字幕、ZIP 打包、任务队列等。',
    language: 'Python',
    languageColor: '#3572A5',
    stars: 0,
    forks: 0,
    updated: '2026-11-01',
    license: 'Apache-2.0',
    tags: ['Flask', '网易云音乐', 'Bilibili'],
  },
  {
    name: 'AutoTapper',
    owner: 'YangZiyueZY',
    url: 'https://github.com/YangZiyueZY/AutoTapper',
    description:
      '轻量 Android 自动点击器，基于无障碍服务在任意应用中悬浮取点，并按顺序轮流点击多个位置。',
    language: 'Kotlin',
    languageColor: '#A97BFF',
    stars: 0,
    forks: 0,
    updated: '2026-11-22',
    license: 'Apache-2.0',
    tags: ['Android', '无障碍服务', '自动化'],
  },
  {
    name: 'GenshinSandroneHanoi',
    owner: 'YangZiyueZY',
    url: 'https://github.com/YangZiyueZY/GenshinSandroneHanoi',
    description:
      '基于 React + Three.js 的 3D 汉诺塔小游戏，复刻《原神》中愚人众执行官「木偶」桑多涅的齿轮汉诺塔玩法。',
    language: 'TypeScript',
    languageColor: '#3178C6',
    stars: 0,
    forks: 0,
    updated: '2026-09-05',
    license: 'MIT',
    demo: 'https://yangziyuezy.github.io/GenshinSandroneHanoi/',
    tags: ['React', 'Three.js', '游戏'],
  },
  {
    name: 'PureWriterUpdata',
    owner: 'YangZiyueZY',
    url: 'https://github.com/YangZiyueZY/PureWriterUpdata',
    description:
      '给 Pure Writer 2 桌面版配套的本地文章提取工具：只读 SQLite，在浏览器里浏览、搜索并导出 Markdown / TXT / DOCX。',
    language: 'Python',
    languageColor: '#3572A5',
    stars: 0,
    forks: 0,
    updated: '2026-08-31',
    license: 'MIT',
    tags: ['Python', 'SQLite', 'WebUI'],
  },
]
