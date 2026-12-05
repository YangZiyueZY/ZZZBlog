// @ts-check
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import pluginVue from 'eslint-plugin-vue'
import vueParser from 'vue-eslint-parser'

export default [
    // artifacts/ 是本机视觉核对产物（截图 + CDP 探针脚本），已 gitignore，不参与 lint
    { ignores: ['dist/**', 'node_modules/**', '.content/**', '.vite-ssg-temp/**', '.agents/**', '.astro/**', 'public/**', 'demo/**', 'docs/**', 'artifacts/**'] },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    ...pluginVue.configs['flat/essential'],
    {
        files: ['**/*.vue'],
        languageOptions: {
            parser: vueParser,
            parserOptions: {
                parser: tseslint.parser,
                sourceType: 'module',
                extraFileExtensions: ['.vue'],
            },
            globals: {
                window: 'readonly',
                document: 'readonly',
                navigator: 'readonly',
                history: 'readonly',
                location: 'readonly',
                console: 'readonly',
                setTimeout: 'readonly',
                requestAnimationFrame: 'readonly',
                IntersectionObserver: 'readonly',
                ResizeObserver: 'readonly',
            },
        },
    },
    {
        // 管理后台已迁到仓库根的 "admin WebUI/"；lint 在 Blog/ 下执行，
        // 该 override 只在从仓库根以该配置 lint 后台脚本时生效（保留以免路径漂移）
        files: ['admin WebUI/**/*.js', '../admin WebUI/**/*.js'],
        languageOptions: {
            globals: {
                window: 'readonly',
                document: 'readonly',
                fetch: 'readonly',
                sessionStorage: 'readonly',
                URLSearchParams: 'readonly',
                console: 'readonly',
            },
        },
    },
    {
        files: ['**/*.ts', '**/*.mjs', 'scripts/**'],
        languageOptions: {
            globals: {
                process: 'readonly',
                Buffer: 'readonly',
                console: 'readonly',
                URL: 'readonly',
                module: 'readonly',
                require: 'readonly',
            },
        },
    },
    {
        files: ['**/*.{ts,vue}'],
        rules: {
            // TypeScript 负责全局类型检查，ESLint 的 no-undef 对 DOM/define 常量会误报
            'no-undef': 'off',
            '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true, argsIgnorePattern: '^_' }],
        },
    },
    {
        files: ['**/*.cjs'],
        languageOptions: {
            globals: { module: 'readonly', require: 'readonly', __dirname: 'readonly', process: 'readonly' },
        },
    },
    {
        rules: {
            'vue/multi-word-component-names': 'off',
            '@typescript-eslint/no-explicit-any': 'off',
        },
    },
]