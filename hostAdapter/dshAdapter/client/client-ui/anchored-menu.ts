/**
 * client-ui/anchored-menu.ts — 会话头部按钮下拉菜单的锚定件（脱离头部裁剪）。
 *
 * 背景（2026-12-13 用户实案）：会话头部 actions 容器是横向滚动容器（overflow
 * 裁剪），视角菜单/角色绑定菜单原先用 position:absolute 贴在按钮下方，整块被
 * 容器裁掉——用户看到「点了按钮，菜单不出现」，容器里还多出一条横向滚动条。
 * 官方子代理目录菜单（catalog-dropdown.jsx）早已是同款解法：createPortal 到
 * document.body + position:fixed 按触发按钮的视口矩形定位。本件把那套摆法收成
 * 一份 hook，供两个头部按钮共用（同一套锚定逻辑不写两份）。
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

/** 菜单锚点（视口坐标，position:fixed 直接可用）。 */
export interface MenuAnchor {
  top: number
  left: number
}

/** 菜单离窗口边缘至少留这么多像素。 */
const VIEWPORT_MARGIN = 8
/** 菜单与按钮底边的间距。 */
const TRIGGER_GAP = 4

/** 按触发区当前矩形算落点：贴按钮下沿，横向夹在视口内。 */
function anchorOf(trigger: HTMLElement, menuWidth: number): MenuAnchor {
  const rect = trigger.getBoundingClientRect()
  const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - menuWidth - VIEWPORT_MARGIN)
  return {
    top: rect.bottom + TRIGGER_GAP,
    left: Math.min(Math.max(VIEWPORT_MARGIN, rect.left), maxLeft),
  }
}

export interface AnchoredMenu {
  open: boolean
  /** 开/关切换；展开那一拍按按钮当前位置重新锚定。 */
  toggle(): void
  close(): void
  /** 最近一次展开时的锚点；收起后保留（浮条提示复用同一处落点）。 */
  anchor: MenuAnchor | undefined
  /** 触发区（按钮所在容器）：点它内部不算「点外部」。 */
  triggerRef: RefObject<HTMLDivElement | null>
  /** 菜单体（挂在 body 上）：点它内部不算「点外部」。 */
  menuRef: RefObject<HTMLDivElement | null>
}

/**
 * 头部按钮的下拉菜单锚定件。菜单体必须经 createPortal 挂到 document.body，
 * 并按 `anchor` 用 position:fixed 定位——这样才不受头部滚动容器的裁剪。
 */
export function useAnchoredMenu(menuWidth: number): AnchoredMenu {
  const [open, setOpen] = useState(false)
  const [anchor, setAnchor] = useState<MenuAnchor | undefined>(undefined)
  const triggerRef = useRef<HTMLDivElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const place = useCallback((): void => {
    const trigger = triggerRef.current
    if (trigger === null) return
    setAnchor(anchorOf(trigger, menuWidth))
  }, [menuWidth])

  const toggle = useCallback((): void => {
    if (open) {
      setOpen(false)
      return
    }
    place()
    setOpen(true)
  }, [open, place])

  const close = useCallback((): void => {
    setOpen(false)
  }, [])

  // 展开期间窗改尺寸/任何容器滚动都重新贴住按钮（与官方目录菜单同款）。
  useEffect(() => {
    if (!open) return
    window.addEventListener('resize', place)
    document.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', place, true)
    }
  }, [open, place])

  // 菜单实际宽度由内容决定（只会比估宽更大）：渲染出来后按真实宽度再夹一次，
  // 免得按钮靠近窗口右边时菜单右缘出界。位置没变就复用旧锚点（不触发重渲染）。
  useLayoutEffect(() => {
    if (!open) return
    const menu = menuRef.current
    const trigger = triggerRef.current
    if (menu === null || trigger === null) return
    const rect = trigger.getBoundingClientRect()
    const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - menu.offsetWidth - VIEWPORT_MARGIN)
    const left = Math.min(Math.max(VIEWPORT_MARGIN, rect.left), maxLeft)
    const top = rect.bottom + TRIGGER_GAP
    setAnchor(prev => (prev !== undefined && prev.left === left && prev.top === top ? prev : { top, left }))
  })

  // 点外部收起：菜单住在 body（不在触发容器里），所以「里面」要认两处。
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target
      if (!(target instanceof Node)) return
      if (triggerRef.current?.contains(target) === true) return
      if (menuRef.current?.contains(target) === true) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => { document.removeEventListener('pointerdown', onPointerDown) }
  }, [open])

  // Esc 收起菜单（键盘用户的退出键；菜单项本身可 Tab 到）。
  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => { document.removeEventListener('keydown', onKeyDown) }
  }, [open])

  return { open, toggle, close, anchor, triggerRef, menuRef }
}
