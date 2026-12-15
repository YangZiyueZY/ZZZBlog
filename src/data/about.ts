import type { AboutGroup } from '../types/about'

export const aboutInfo: AboutGroup[] = [
    {
        title: '工具',
        item: [
            {
                title: '技术栈',
                item: [
                    {
                        title: 'Vue 3',
                        url: '/img/icons/vuejs-dark.svg',
                        description: '本博客的 UI 框架；Vue Router 负责页面路由与导航，vite-ssg 在构建期把每个路由预渲染成静态 HTML，兼顾 SEO 与首屏。'
                    },
                    {
                        title: 'TypeScript',
                        url: '/img/icons/typescript.svg',
                        description: '组件、页面、组合式函数与构建脚本全量使用 TypeScript，配合 vue-tsc 做静态类型检查。'
                    },
                    {
                        title: 'Tailwind CSS',
                        url: '/img/icons/tailwindcss-dark.svg',
                        description: '原子化 CSS：布局、间距与响应式断点主要靠工具类完成，与 Less 分工协作。'
                    },
                    {
                        title: 'Less',
                        url: '/img/icons/less-dark.svg',
                        description: 'CSS 预处理器：组件级样式、主题变量、嵌套与混合宏，负责站点的主视觉。'
                    },
                    {
                        title: 'Markdown',
                        url: '/img/icons/markdown-dark.svg',
                        description: '文章以 Markdown 编写，构建期由 unified + remark / rehype 渲染，Shiki 做代码高亮、KaTeX 渲染数学公式。'
                    },
                    {
                        title: 'Zenless UI',
                        url: '/img/icons/zenless-ui.png',
                        description: '仿《绝区零》风格的 Vue 3 组件库：按钮、标签、下拉、抽屉等全局注册；本站使用本地维护分支 ZZZLibraryUI（1.0.8-zzz.1，vendor tarball 接入，已含 SSR 修复与类型）。'
                    },
                ]
            },
            {
                title: '构建与部署',
                item: [
                    {
                        title: 'Git',
                        url: '/img/icons/git.svg',
                        description: '代码版本管理：分支、合并与远端协作，仓库托管在 GitHub。'
                    },
                    {
                        title: 'Vite',
                        url: '/img/icons/vite-dark.svg',
                        description: '开发期提供依赖预构建与 HMR；构建期由 vite-ssg 预渲染页面，vite-plugin-pwa 生成 Service Worker 与离线缓存。'
                    },
                    {
                        title: 'GitHub Actions',
                        url: '/img/icons/githubactions-dark.svg',
                        description: 'CI/CD：推送主分支后自动构建并发布到 GitHub Pages（deploy.yml），PageCMS 也能通过 workflow_dispatch 触发。'
                    },
                    {
                        title: 'Cloudflare',
                        url: '/img/icons/cloudflare.svg',
                        description: '主站托管在 Cloudflare Pages；评论与浏览统计由 Workers + D1 提供，并绑定独立自定义域名。'
                    },
                    {
                        title: 'Vercel',
                        url: '/img/icons/vercel.svg',
                        description: '备用静态托管：vercel.json 指定构建命令与 dist 产物，导入仓库即可直接部署。'
                    },
                ]
            }
        ],
    },
    {
        title: '友链',
        item: [
            {
                title: '朋友们',
                item: [
                    {
                        title: 'Paper2Galgame',
                        url: 'https://paper2gal.top',
                        icon: '/img/friends/paper2gal.png',
                        description: 'AI 驱动的论文学习工具：把学术论文转化为互动视觉小说，上传 PDF 即可与动漫搭档对话，让研读文献更有代入感。'
                    },
                    {
                        title: '绳网',
                        url: 'https://interk.net',
                        icon: '/img/site/globe-white.png',
                        description: '新艾利都最大的匿名委托中枢，一个以《绝区零》为主题的虚拟网络社区。'
                    },
                ]
            }
        ]
    }
]
