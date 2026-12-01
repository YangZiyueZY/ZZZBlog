/**
 * 打印局域网可访问地址（供 `pnpm dev:lan` 使用）。
 *
 * 背景：Vite 默认只放行 localhost / IP 字面量，用机器名或 `.local` 访问会被
 * Host 校验挡成 403（页面打不开）。vite.config.ts 里已按「机器名 + 内网后缀」
 * 放开白名单，这里把可用的地址列出来，方便直接复制给手机/平板。
 *
 *   pnpm dev:lan          # 默认端口 4321
 *   PORT=4400 pnpm dev:lan
 *   VITE_ALLOWED_HOSTS=kingdove-pc,blog.lan pnpm dev:lan   # 额外放行主机名
 */
import { hostname, networkInterfaces } from 'node:os'

const port = Number(process.env.PORT ?? 4321)
const name = hostname().trim().toLowerCase()

const lanIPv4 = Object.entries(networkInterfaces())
  .flatMap(([iface, infos]) =>
    (infos ?? [])
      .filter((info) => info.family === 'IPv4' && !info.internal)
      // 容器网桥（docker0 / br-*）对局域网设备没意义，跳过
      .map((info) => ({ iface, address: info.address })),
  )
  .filter(({ iface, address }) => iface !== 'docker0' && !iface.startsWith('br-') && !address.startsWith('172.17.'))

const extraHosts = (process.env.VITE_ALLOWED_HOSTS ?? '')
  .split(',')
  .map((host) => host.trim().toLowerCase())
  .filter(Boolean)

const lines = [
  '====================================',
  `局域网调试地址（dev server 端口 ${port}）`,
  ...lanIPv4.map(({ iface, address }) => `  http://${address}:${port}/      ← 网卡 ${iface}（最稳）`),
  `  http://${name}:${port}/` + '        ← 机器名（需客户端能解析该名字）',
  `  http://${name}.local:${port}/` + '  ← mDNS 名（macOS / iOS / 装了 avahi 的 Linux）',
  ...extraHosts.map((host) => `  http://${host}:${port}/` + '        ← VITE_ALLOWED_HOSTS 额外放行'),
  '',
  `已放行主机名后缀：.local .lan .home.arpa .internal（见 vite.config.ts 的 LAN_ALLOWED_HOSTS）`,
  '',
].join('\n')

console.log(lines)
