import { X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'

/* 작은 전역 저장소: 알림과 확인창 */
type Confirm = { text: string; action: string; danger?: boolean; resolve: (ok: boolean) => void }
let state: { toast: string | null; confirm: Confirm | null } = { toast: null, confirm: null }
const listeners = new Set<() => void>()
const set = (patch: Partial<typeof state>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()) }
let timer = 0

export function toast(text: string) {
  window.clearTimeout(timer)
  set({ toast: text })
  timer = window.setTimeout(() => set({ toast: null }), 4500)
}
export const toastError = (e: unknown) => toast(e instanceof Error ? e.message : String(e))

export function confirm(text: string, action: string, danger = false): Promise<boolean> {
  return new Promise((resolve) => set({ confirm: { text, action, danger, resolve } }))
}

export function Overlays() {
  const s = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l) } }, () => state)
  const box = useRef<HTMLDivElement>(null)
  // 열려 있는 창보다 위에 보이도록 알림을 최상위 레이어에 다시 올립니다.
  useEffect(() => {
    const el = box.current
    if (!el?.showPopover) return
    if (el.matches(':popover-open')) el.hidePopover()
    if (s.toast) el.showPopover()
  }, [s.toast, s.confirm])
  const done = (ok: boolean) => { s.confirm?.resolve(ok); set({ confirm: null }) }
  return (
    <>
      {s.confirm && (
        <Dialog title="확인" onClose={() => done(false)}>
          <p className="confirm-text">{s.confirm.text}</p>
          <div className="row end">
            <button className="btn" onClick={() => done(false)}>취소</button>
            <button className={`btn ${s.confirm.danger ? 'danger' : 'primary'}`} onClick={() => done(true)}>{s.confirm.action}</button>
          </div>
        </Dialog>
      )}
      <div ref={box} popover="manual" className="toast-area" role="status">{s.toast && <div className="toast">{s.toast}</div>}</div>
    </>
  )
}

export function Dialog({ title, onClose, children, full }: { title: string; onClose: () => void; children: ReactNode; full?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
    // 닫혀 있는 창 안에서는 autoFocus가 듣지 않아, 연 다음 data-focus 칸에 초점을 줍니다. 없으면 창 자체에 둡니다.
    ;(d.querySelector<HTMLElement>('[data-focus]') ?? d).focus()
    return () => d.close()
  }, [])
  // 휴대폰 키보드는 화면 크기를 줄이지 않고 위에 덮입니다. 실제로 보이는 영역을 재서 창을 키보드 바로 위에 붙입니다.
  useLayoutEffect(() => {
    const d = ref.current!, vv = window.visualViewport
    if (!vv) return
    let last = '', timers: number[] = []
    const place = (again = false) => {
      const open = vv.scale < 1.05 && document.documentElement.clientHeight - vv.height > 120
      d.toggleAttribute('data-keyboard', open)
      const now = open ? `${vv.offsetTop} ${vv.height}` : ''
      if (now === last && !again) return
      last = now
      if (!open) return
      d.style.setProperty('--seen-bottom', `${vv.offsetTop + vv.height}px`)
      d.style.setProperty('--seen-height', `${vv.height}px`)
      // 창이 길면 쓰고 있는 칸이 보이도록 창 안에서만 움직입니다.
      const el = document.activeElement
      if (!el || el === d || !d.contains(el)) return
      const a = el.getBoundingClientRect(), top = d.getBoundingClientRect().top, bottom = vv.offsetTop + vv.height
      if (a.bottom > bottom - 12) d.scrollTop += a.bottom - bottom + 12
      else if (a.top < top + 12) d.scrollTop -= top + 12 - a.top
    }
    const moved = () => place()
    // 아이폰은 키보드가 처음 올라올 때 마지막 크기를 알려주지 않는 경우가 있어 잠깐 더 확인합니다.
    const watch = () => {
      timers.forEach(clearTimeout)
      timers = [150, 350, 700, 1200].map((ms) => window.setTimeout(moved, ms))
    }
    const focused = () => { place(true); watch() }
    place()
    watch()
    vv.addEventListener('resize', moved)
    vv.addEventListener('scroll', moved)
    d.addEventListener('focusin', focused)
    return () => {
      timers.forEach(clearTimeout)
      vv.removeEventListener('resize', moved)
      vv.removeEventListener('scroll', moved)
      d.removeEventListener('focusin', focused)
    }
  }, [])
  return (
    <dialog ref={ref} tabIndex={-1} className={full ? 'dialog full' : 'dialog'} aria-label={title}
      onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose() } }}
      onMouseDown={(e) => {
        // 창 바깥의 어두운 곳을 눌렀을 때만 닫습니다. 키보드 옆의 흰 바탕도 창의 일부입니다.
        if (e.target !== ref.current) return
        const r = ref.current.getBoundingClientRect()
        if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) onClose()
      }}>
      <div className="dialog-body">
        <header className="dialog-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="닫기"><X size={20} /></button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

/** 저장 중 중복 클릭을 막고 오류를 알림으로 보여주는 폼 */
export function Form({ onSubmit, children, className }: { onSubmit: (data: FormData) => Promise<void>; children: ReactNode; className?: string }) {
  const [busy, setBusy] = useState(false)
  return (
    <form className={className ?? 'form'} onSubmit={async (e) => {
      e.preventDefault()
      if (busy) return
      setBusy(true)
      try { await onSubmit(new FormData(e.currentTarget)) } catch (err) { toastError(err) } finally { setBusy(false) }
    }}>
      <fieldset disabled={busy}>{children}</fieldset>
    </form>
  )
}
export const text = (d: FormData, key: string) => String(d.get(key) ?? '').trim()
