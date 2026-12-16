import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import styles from './game.module.css'

export function Hint({ children, description, className, label, action }: {
  children: ReactNode; description: string; className?: string; label?: string; action?: ReactNode
}) {
  const id = useId()
  const anchor = useRef<HTMLSpanElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const closeTimer = useRef<number | undefined>(undefined)
  const [open, setOpen] = useState(false)

  function close() {
    if (tip.current?.matches(':popover-open')) tip.current.hidePopover()
  }

  function show() {
    window.clearTimeout(closeTimer.current)
    if (!tip.current || !anchor.current || tip.current.matches(':popover-open')) return
    tip.current.showPopover()
    const box = anchor.current.getBoundingClientRect()
    const { width, height } = tip.current.getBoundingClientRect()
    const left = Math.max(8, Math.min(box.left + (box.width - width) / 2, window.innerWidth - width - 8))
    const top = box.bottom + height + 8 <= window.innerHeight ? box.bottom : Math.max(8, box.top - height)
    Object.assign(tip.current.style, { left: `${left}px`, top: `${top}px` })
  }

  useEffect(() => {
    if (!open) return
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
      window.clearTimeout(closeTimer.current)
    }
  }, [open])

  return <span ref={anchor} className={styles.hintAnchor}
    onPointerEnter={event => { if (event.pointerType === 'mouse') show() }}
    onPointerLeave={event => {
      if (event.pointerType === 'mouse' && !event.currentTarget.querySelector(':focus-visible')) {
        closeTimer.current = window.setTimeout(close, 120)
      }
    }}
    onFocus={event => { if (event.target.matches(':focus-visible')) show() }}
    onBlur={close}>
    {action}
    <button type="button" className={`${styles.hintTrigger} ${className ?? ''}`}
      aria-label={label} aria-describedby={id} onClick={show}>{children}</button>
    <span ref={tip} id={id} role="tooltip" popover="auto" className={styles.hintText}
      onToggle={event => setOpen(event.newState === 'open')}>{description}</span>
  </span>
}
