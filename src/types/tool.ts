/** 工具分类：常用工具 / AI工具 / 二游工具（2026-12-09 按需求加回「二游工具」） */
export type ToolCategoryKey = 'utility' | 'ai' | 'gacha'

export interface ToolCategory {
  key: ToolCategoryKey
  title: string
  /** 页签面板顶部的一句说明 */
  description: string
  /** 该分类暂无条目时的空状态文案 */
  emptyTitle: string
  emptyDescription: string
}

export interface ToolItem {
  /** 稳定标识，用作列表 key */
  id: string
  category: ToolCategoryKey
  name: string
  /** 视觉框底部的英文代号 */
  code: string
  description: string
  /** 访问地址（外链） */
  url: string
  /** 图标，站内路径，渲染时需经 withBase() */
  icon: string
  /** 图标为小尺寸位图（≤32px）时置 true：按整数倍放大并保持像素清晰 */
  iconPixel?: boolean
  /** 作者；没有可靠依据时留空，卡片显示「待补充」 */
  author?: string
  /** 作者主页；没有可靠依据时留空 */
  authorUrl?: string
  /** 开源仓库；没有可靠依据时留空，卡片显示「待补充」且不可点击 */
  repository?: string
  /** 开源协议（SPDX 标识，如 MIT / GPL-3.0 / MPL-2.0）；以仓库 LICENSE 为准，无法确认时留空，卡片显示「待补充」 */
  license?: string
  /** 是否闭源：true 时「仓库」显示「未开源」、「协议」无值时显示「闭源」，不显示「待补充」 */
  closedSource?: boolean
}
