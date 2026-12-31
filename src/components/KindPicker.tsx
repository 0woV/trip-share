import { Plus } from 'lucide-react'
import { useState } from 'react'
import { makeKind } from '../lib/kinds'

const ICONS = ['☕', '🍺', '🍜', '🍰', '🚉', '✈️', '🏖️', '🎡', '♨️', '🏪', '🎁', '⭐']

export function KindPicker({ kinds, value, onChange }: { kinds: string[]; value: string; onChange: (kind: string) => void }) {
  const [making, setMaking] = useState(false)
  const [icon, setIcon] = useState(ICONS[0])
  const [label, setLabel] = useState('')
  const list = value && !kinds.includes(value) ? [...kinds, value] : kinds
  const make = () => {
    if (!label.trim()) return
    onChange(makeKind(icon, label))
    setMaking(false)
    setLabel('')
  }
  return (
    <div className="kinds" role="group" aria-label="장소 종류">
      <p className="kinds-title">어떤 곳이에요?</p>
      <div className="chips">
        {list.map((k) => (
          <button key={k} type="button" className="chip" aria-pressed={k === value} onClick={() => onChange(k === value ? '' : k)}>{k}</button>
        ))}
        <button type="button" className="chip" aria-expanded={making} aria-label="종류 직접 추가" onClick={() => setMaking(!making)}><Plus size={17} aria-hidden /></button>
      </div>
      {making && (
        <div className="kind-new" onKeyDown={(e) => {
          // 바깥 폼이 저장되지 않게 하고, 한글 조합 중의 Enter는 무시합니다.
          if (e.key !== 'Enter' || (e.target as HTMLElement).tagName !== 'INPUT') return
          e.preventDefault()
          if (!e.nativeEvent.isComposing) make()
        }}>
          <div className="chips">
            {ICONS.map((i) => <button key={i} type="button" className="chip icon" aria-pressed={i === icon} onClick={() => setIcon(i)}>{i}</button>)}
          </div>
          <div className="row">
            <input className="kind-icon" value={icon} maxLength={16} onChange={(e) => setIcon(e.target.value)} onFocus={(e) => e.target.select()} aria-label="이모티콘" />
            <input value={label} maxLength={12} onChange={(e) => setLabel(e.target.value)} placeholder="이름 (예: 카페)" aria-label="종류 이름" />
            <button type="button" className="btn" disabled={!label.trim()} onClick={make}>만들기</button>
          </div>
        </div>
      )}
    </div>
  )
}
