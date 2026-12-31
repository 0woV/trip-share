import { X } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'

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
  useEffect(() => {
    const d = ref.current!
    // 브라우저는 창을 열 때 닫기 버튼에 초점을 줍니다. 입력칸이 원한 초점은 살리고, 없으면 창 자체에 둡니다.
    const wanted = d.contains(document.activeElement) ? document.activeElement as HTMLElement : d
    if (!d.open) d.showModal()
    wanted.focus()
    return () => d.close()
  }, [])
  return (
    <dialog ref={ref} tabIndex={-1} className={full ? 'dialog full' : 'dialog'} aria-label={title}
      onCancel={(e) => { if (e.target === ref.current) { e.preventDefault(); onClose() } }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose() }}>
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
