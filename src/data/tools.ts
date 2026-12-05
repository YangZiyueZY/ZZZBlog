import type { ToolCategory, ToolCategoryKey, ToolItem } from '../types/tool'

export const toolCategories: ToolCategory[] = [
  {
    key: 'utility',
    title: '常用工具',
    description: '开箱即用的网页小工具，打开浏览器就能干活。',
    emptyTitle: '还没有常用工具',
    emptyDescription: '正在物色好用的工具，稍后再来看看。',
  },
  {
    key: 'ai',
    title: 'AI工具',
    description: '围绕大语言模型做的小工具与实验。',
    emptyTitle: '还没有 AI 工具',
    emptyDescription: '正在折腾新东西，稍后再来看看。',
  },
]

export const tools: ToolItem[] = [
  {
    id: 'webadb',
    category: 'utility',
    name: '搞机工具箱 · WebADB',
    code: 'WEB ADB',
    description: '全安卓通用、免 ROOT 的网页版玩机工具箱，基于 WebADB 在浏览器中连接安卓设备。',
    url: 'https://czjam.github.io/gjgjxweb/',
    icon: '/img/tools/gjgjx.ico',
    // 仓库与作者由用户提供：仓库所有者即作者
    author: 'CzJam',
    authorUrl: 'https://github.com/CzJam',
    repository: 'https://github.com/CzJam/gjgjxweb',
    // 图标只有 32×32，按整数倍放大并保持像素清晰
    iconPixel: true,
  },
  {
    id: 'fingerpoint-detector',
    category: 'ai',
    name: 'Fingerpoint Detector',
    code: 'LM FINGERPRINT',
    description: '让模型随手写几百个整数，识别 API 背后的大语言模型。',
    url: 'https://lm.ikale.io/',
    icon: '/img/tools/fingerpoint.webp',
    // 仓库由用户指定（github.com/Ikaleio/dubias）；作者显示名沿用仓库所有者账号名
    author: 'Ikaleio',
    authorUrl: 'https://github.com/Ikaleio',
    repository: 'https://github.com/Ikaleio/dubias',
  },
]

export const getToolsByCategory = (category: ToolCategoryKey): ToolItem[] =>
  tools.filter((tool) => tool.category === category)