import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Map as MapIcon, MapPin, Navigation, Pencil, Plus, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { backend } from '../lib/backend'
import { dayCount, dayLabel } from '../lib/dates'
import { directionsUrl, meters, minutes, pathLength, placeUrl, shortestOrder, type Mode } from '../lib/geo'
import { fetchLegs, hasGoogle, knownLegs, searchPlaces, type Found, type Leg } from '../lib/google'
import { kindIcon, kindLabel, kindsIn } from '../lib/kinds'
import type { Bundle, Place } from '../lib/types'
import { KindPicker } from './KindPicker'
import { MapView } from './MapView'
import type { RoomProps } from './Room'
import { confirm, Dialog, Form, text, toastError } from './ui'

// 핀과 동선 색
const LINES = '#3d6b38'
const MODES: { id: Mode; label: string }[] = [
  { id: 'WALKING', label: '도보' }, { id: 'TRANSIT', label: '대중교통' }, { id: 'DRIVING', label: '자동차' },
]
/** 이번 접속에서 이미 실패한 요청은 다시 보내지 않아 하루 사용량을 아낍니다. */
const failed = new Map<string, string>()

interface Props extends RoomProps {
  day: number
  setDay: (n: number) => void
  active: boolean
  setData: (b: Bundle) => void
}

export function Itinerary({ data, act, day, setDay, active, setData }: Props) {
  const { room } = data
  const places = useMemo(() => data.places.filter((p) => p.day === day), [data.places, day])
  // 기간을 줄여도 뒤쪽 날짜에 남은 장소가 숨지 않게 합니다.
  const planned = dayCount(room.start_date, room.end_date)
  const total = Math.max(planned, ...data.places.map((p) => p.day))
  const current = Math.min(day, total)
  useEffect(() => { if (current !== day) setDay(current) }, [current, day, setDay])

  const [mode, setMode] = useState<Mode>('WALKING')
  const [selected, setSelected] = useState<string | null>(null)
  // 같은 장소를 다시 눌러도 지도가 핀으로 돌아가게 누른 횟수를 셉니다.
  const [zoomed, setZoomed] = useState(0)
  const [adding, setAdding] = useState(false)
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(null)
  const [editing, setEditing] = useState<Place | null>(null)
  const [kind, setKind] = useState('')
  const kinds = kindsIn(data.places)
  const [dragging, setDragging] = useState(false)
  const [legNote, setLegNote] = useState('')
  const [, redraw] = useState(0)
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    panel.current?.scrollTo(0, 0)
    panel.current?.querySelector('.days-bar [aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [day])

  // 실제 이동거리: 순서를 바꾸는 동안 여러 번 부르지 않도록 잠깐 기다렸다 요청합니다.
  const signature = `${mode}|${places.map((p) => `${p.lat},${p.lng}`).join('|')}`
  useEffect(() => {
    setLegNote(failed.get(signature) ?? '')
    if (!hasGoogle || !active || places.length < 2 || failed.has(signature)) return
    let live = true
    const t = window.setTimeout(() => {
      fetchLegs(places, mode)
        .catch((e: Error) => { failed.set(signature, e.message); if (live) setLegNote(e.message) })
        .finally(() => { if (live) redraw((n) => n + 1) })
    }, 900)
    return () => { live = false; clearTimeout(t) }
    // eslint-disable-next-line
  }, [signature, active])

  const legs = knownLegs(places, mode)
  const sum = legs.reduce((s, l) => s + l.meters, 0)
  const allReal = legs.length > 0 && legs.every((l) => l.real)

  const saveOrder = (next: Place[]) => {
    const moved = next.map((p, i) => ({ ...p, position: i + 1 }))
    setData({ ...data, places: [...data.places.filter((p) => p.day !== day), ...moved] })
    void act(() => backend.reorder(room.id, day, next.map((p) => p.id)))
  }
  const onDragEnd = ({ active: a, over }: DragEndEvent) => {
    setDragging(false)
    if (!over || a.id === over.id) return
    saveOrder(arrayMove(places, places.findIndex((p) => p.id === a.id), places.findIndex((p) => p.id === over.id)))
  }
  const suggest = async () => {
    const next = shortestOrder(places)
    const before = pathLength(places), after = pathLength(next)
    if (before - after < 1) { await confirm('지금 순서가 이미 가장 짧아요.', '확인'); return }
    const names = next.map((p, i) => `${i + 1}. ${p.name}`).join('\n')
    if (await confirm(`직선거리 합이 ${meters(before)}에서 ${meters(after)}로 줄어요. 출발지는 그대로예요.\n\n${names}`, '이 순서로 바꾸기')) saveOrder(next)
  }

  const nextPosition = (d: number) => Math.max(0, ...data.places.filter((p) => p.day === d).map((p) => p.position)) + 1
  const add = async (found: Found, toDay: number, kind: string, note = '') => {
    const ok = await act(() => backend.addPlace(room.id, { ...found, day: toDay, note, ...(kind && { kind }) }, nextPosition(toDay)))
    if (ok) setDay(toDay)
    return ok
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const near = places[places.length - 1] ?? data.places[0]
  const days = Array.from({ length: total }, (_, i) => i + 1)
  const select = (id: string) => {
    setSelected(id)
    document.getElementById(`stop-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  return (
    <>
      <div className="map-area">
        <MapView places={places} fallback={near} color={LINES} selected={selected} zoomed={zoomed} onSelect={select}
          picking={picking} onPick={(lat, lng) => { setPicking(false); setKind(''); setPicked({ lat, lng }) }} />
        {picking && <div className="pick-bar">지도에서 추가할 곳을 누르세요<button className="btn small" onClick={() => setPicking(false)}>취소</button></div>}
      </div>

      {active && (
        <section ref={panel} className="panel plan" style={{ '--line': LINES } as React.CSSProperties}>
          <div className="plan-head">
            <div className="days-bar" role="group" aria-label="날짜 선택">
              {days.map((d) => (
                <button key={d} aria-pressed={d === day} style={{ '--line': LINES } as React.CSSProperties} onClick={() => { setDay(d); setSelected(null) }}>
                  <strong>Day {d}</strong><small>{d > planned ? '기간 밖' : dayLabel(room.start_date, d)}</small>
                </button>
              ))}
            </div>
            <div className="plan-bar">
              {places.length > 1 && (
                <div className="segment" role="group" aria-label="이동 방법">
                  {MODES.map((m) => <button key={m.id} aria-pressed={mode === m.id} onClick={() => setMode(m.id)}>{m.label}</button>)}
                </div>
              )}
              {/* 아이폰은 누른 순간 바로 초점을 줘야 키보드가 올라옵니다. */}
              <button className="btn primary small add" onClick={() => flushSync(() => setAdding(true))}><Plus size={16} />장소 추가</button>
            </div>
          </div>

          {places.length > 1 && (
            <div className="plan-tools">
              <div className="row">
                <p className="grow total"><strong>{meters(sum)}</strong> {allReal ? '총 이동거리' : legs.some((l) => l.real) ? '일부 구간은 직선거리' : '직선거리 합계'}</p>
                {places.length > 2 && <button className="link-btn" onClick={suggest}>짧은 순서 추천</button>}
              </div>
              {legNote && <p className="hint">{legNote}</p>}
            </div>
          )}

          {places.length === 0 && <p className="empty">Day {day}에 갈 곳을 추가하면 지도에 번호 핀이 찍혀요.</p>}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={() => setDragging(true)} onDragCancel={() => setDragging(false)} onDragEnd={onDragEnd}>
            <SortableContext items={places.map((p) => p.id)} strategy={verticalListSortingStrategy}>
              <ol key={day} className="stops" data-dragging={dragging}>
                {places.map((p, i) => (
                  <Stop key={p.id} place={p} n={i + 1} leg={legs[i]} mode={mode} selected={p.id === selected}
                    onFocus={() => { setSelected(p.id); setZoomed((c) => c + 1) }} onEdit={() => { setKind(p.kind ?? ''); setEditing(p) }} />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        </section>
      )}

      {adding && <AddPlace day={day} days={days} start={room.start_date} near={near} kinds={kinds} onAdd={add} onClose={() => setAdding(false)}
        onPick={() => { setAdding(false); setPicking(true) }} />}

      {picked && (
        <Dialog title={`Day ${day}에 추가`} onClose={() => setPicked(null)}>
          <Form onSubmit={async (d) => {
            const ok = await add({ name: text(d, 'name'), address: `${picked.lat.toFixed(5)}, ${picked.lng.toFixed(5)}`, ...picked, google_place_id: null }, day, kind, text(d, 'note'))
            if (ok) setPicked(null)
          }}>
            <label>장소 이름<input name="name" required maxLength={120} data-focus autoComplete="off" placeholder="예: 숙소" /></label>
            <KindPicker kinds={kinds} value={kind} onChange={setKind} />
            <label>한 줄 메모<input name="note" maxLength={500} autoComplete="off" /></label>
            <button className="btn primary big">추가</button>
          </Form>
        </Dialog>
      )}

      {editing && (
        <Dialog title="장소 수정" onClose={() => setEditing(null)}>
          <Form onSubmit={async (d) => {
            const to = Number(text(d, 'day'))
            const patch = { name: text(d, 'name'), note: text(d, 'note'), ...(kind !== (editing.kind ?? '') && { kind }), ...(to !== editing.day && { day: to, position: nextPosition(to) }) }
            if (await act(() => backend.updatePlace(room.id, editing.id, patch))) setEditing(null)
          }}>
            <label>장소 이름<input name="name" required maxLength={120} autoComplete="off" defaultValue={editing.name} /></label>
            <KindPicker kinds={kinds} value={kind} onChange={setKind} />
            <label>한 줄 메모<input name="note" maxLength={500} autoComplete="off" defaultValue={editing.note} placeholder="예: 11시 예약" /></label>
            <DaySelect days={days} start={room.start_date} value={editing.day} />
            <button className="btn primary big">저장</button>
          </Form>
          <button className="btn danger-text" onClick={async () => {
            if (!await confirm(`'${editing.name}'을(를) 일정에서 삭제할까요?`, '삭제', true)) return
            if (await act(() => backend.deletePlace(room.id, editing.id))) setEditing(null)
          }}>일정에서 삭제</button>
        </Dialog>
      )}
    </>
  )
}

function DaySelect({ days, start, value, onChange }: { days: number[]; start: string; value: number; onChange?: (n: number) => void }) {
  return (
    <label>날짜<select name="day" defaultValue={value} onChange={(e) => onChange?.(Number(e.target.value))}>
      {days.map((d) => <option key={d} value={d}>Day {d} ({dayLabel(start, d)})</option>)}
    </select></label>
  )
}

function Stop({ place, n, leg, mode, selected, onFocus, onEdit }: {
  place: Place; n: number; leg?: Leg; mode: Mode; selected: boolean; onFocus: () => void; onEdit: () => void
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: place.id })
  return (
    <li ref={setNodeRef} id={`stop-${place.id}`} className="stop" data-selected={selected} data-moving={isDragging}
      style={{ transform: CSS.Translate.toString(transform), transition }}>
      <button className="stop-no" onClick={onFocus} aria-label={`${place.name} 지도에서 보기`}>{n}</button>
      <div className="stop-main">
        <div className="stop-text">
        <button className="stop-link" onClick={onFocus} title="지도에서 보기">
          <strong>{place.kind && <span role="img" aria-label={kindLabel(place.kind)}>{kindIcon(place.kind)} </span>}{place.name}</strong>
          <span className="addr">{place.address}</span>
          {place.note && <span className="note">{place.note}</span>}
        </button>
        <a href={directionsUrl(place, mode)} target="_blank" rel="noreferrer" className="go" aria-label={`현 위치에서 ${place.name} 길찾기`}><Navigation size={13} aria-hidden />현 위치에서 길찾기</a>
        </div>
        <a href={placeUrl(place)} target="_blank" rel="noreferrer" className="icon-btn" title="구글맵에서 보기" aria-label={`${place.name} 구글맵에서 보기`}><MapIcon size={17} /></a>
        <button className="icon-btn" onClick={onEdit} aria-label={`${place.name} 수정`}><Pencil size={17} /></button>
        <button className="icon-btn grip" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`${place.name} 순서 바꾸기`}><GripVertical size={19} /></button>
      </div>
      {leg && <p className="leg"><strong>{meters(leg.meters)}</strong>{leg.real ? leg.ms !== null && ` · ${minutes(leg.ms)}` : ' 직선거리'}</p>}
    </li>
  )
}

function AddPlace({ day, days, start, near, kinds, onAdd, onPick, onClose }: {
  day: number; days: number[]; start: string; near?: Place; kinds: string[]
  onAdd: (f: Found, day: number, kind: string) => Promise<boolean>; onPick: () => void; onClose: () => void
}) {
  const [results, setResults] = useState<Found[] | null>(null)
  const [kind, setKind] = useState('')
  const [to, setTo] = useState(day)
  const [busy, setBusy] = useState(false)
  const last = useRef('')

  const search = async (q: string) => {
    if (!q || q === last.current) return
    const c = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/)
    if (c && Math.abs(+c[1]) <= 90 && Math.abs(+c[2]) <= 180) {
      setResults([{ name: '좌표로 추가한 장소', address: q, lat: +c[1], lng: +c[2], google_place_id: null }])
    } else if (!hasGoogle) {
      throw new Error('주소 검색은 구글 지도 키를 넣으면 쓸 수 있어요. 지금은 35.71, 139.79 처럼 좌표로 추가할 수 있어요.')
    } else {
      setResults(await searchPlaces(q, near))
    }
    last.current = q
  }

  return (
    <Dialog title="장소 추가" onClose={onClose}>
      <DaySelect days={days} start={start} value={day} onChange={setTo} />
      <Form className="search-form" onSubmit={(d) => search(text(d, 'q'))}>
        <input name="q" type="search" data-focus autoComplete="off" required placeholder="장소 이름이나 주소" aria-label="장소 이름이나 주소" enterKeyHint="search" />
        <button className="btn primary"><Search size={17} />검색</button>
      </Form>
      {results?.length === 0 && <p className="empty">찾은 장소가 없어요. 도시 이름을 붙이거나 현지어로 검색해 보세요.</p>}
      {results && results.length > 0 && (
        <>
        <KindPicker kinds={kinds} value={kind} onChange={setKind} />
        <p className="hint">추가할 곳을 누르세요.</p>
        <ul className="results">
          {results.map((r, i) => (
            <li key={r.google_place_id ?? i}>
              <button disabled={busy} onClick={async () => {
                setBusy(true)
                try { if (await onAdd(r, to, kind)) onClose() } catch (e) { toastError(e) } finally { setBusy(false) }
              }}><MapPin size={18} aria-hidden /><span><strong>{r.name}</strong><small>{r.address}</small></span><Plus size={18} aria-hidden /></button>
            </li>
          ))}
        </ul>
        </>
      )}
      {hasGoogle && to === day && <button className="btn" onClick={onPick}><MapPin size={16} />지도에서 직접 찍기</button>}
    </Dialog>
  )
}
