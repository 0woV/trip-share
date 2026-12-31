import { useEffect, useRef, useState } from 'react'
import { authFailure, hasGoogle, loadGoogle } from '../lib/google'
import { kindIcon, kindLabel } from '../lib/kinds'
import type { Place } from '../lib/types'

interface Props {
  places: Place[]
  /** 이 날에 장소가 없을 때 지도를 어디에 둘지 */
  fallback?: { lat: number; lng: number }
  color: string
  selected: string | null
  onSelect: (id: string) => void
  picking: boolean
  onPick: (lat: number, lng: number) => void
}

// 가게·역 이름은 보이되 색은 차분한 지도
const STYLE: google.maps.MapTypeStyle[] = [
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#cfdfc0' }] },
  { featureType: 'road', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { featureType: 'landscape', stylers: [{ color: '#f0f3e8' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#b9d6d8' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#ffffff' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#e2e4d3' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#5f6b58' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#ffffff' }] },
]

export function MapView(props: Props) {
  return hasGoogle ? <GoogleMap {...props} /> : <SketchMap {...props} />
}

const pinLabel = (p: Place, n: number) => [`${n}번`, kindLabel(p.kind), p.name].filter(Boolean).join(' ')

function pinElement(p: Place, n: number, on: boolean, onSelect: (id: string) => void) {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'pin'
  el.textContent = String(n)
  el.title = p.name
  el.setAttribute('aria-label', pinLabel(p, n))
  if (p.kind) el.dataset.icon = kindIcon(p.kind)
  el.setAttribute('aria-pressed', String(on))
  el.addEventListener('click', (e) => { e.stopPropagation(); onSelect(p.id) })
  return el
}

function GoogleMap({ places, fallback, color, selected, onSelect, picking, onPick }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<google.maps.Map | null>(null)
  const [error, setError] = useState('')
  const cb = useRef({ onSelect, onPick, picking })
  cb.current = { onSelect, onPick, picking }

  useEffect(() => {
    let live = true
    const onFail = () => setError('구글 지도 키를 확인해 주세요. 키가 틀렸거나 오늘 사용량을 다 썼을 수 있어요.')
    authFailure.addEventListener('fail', onFail)
    loadGoogle().then(() => google.maps.importLibrary('maps')).then(() => {
      if (!live) return
      const m = new google.maps.Map(box.current!, {
        center: { lat: 36.2, lng: 133 }, zoom: 5, styles: STYLE,
        disableDefaultUI: true, zoomControl: true, clickableIcons: false, gestureHandling: 'greedy', maxZoom: 19,
      })
      m.addListener('click', (e: google.maps.MapMouseEvent) => {
        if (cb.current.picking && e.latLng) cb.current.onPick(e.latLng.lat(), e.latLng.lng())
      })
      setMap(m)
    }).catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false; authFailure.removeEventListener('fail', onFail) }
  }, [])

  // 핀과 동선
  useEffect(() => {
    if (!map) return
    class Pin extends google.maps.OverlayView {
      constructor(private pos: google.maps.LatLng, private el: HTMLElement) { super() }
      onAdd() {
        google.maps.OverlayView.preventMapHitsFrom(this.el)
        this.getPanes()?.overlayMouseTarget.append(this.el)
      }
      draw() {
        const pt = this.getProjection()?.fromLatLngToDivPixel(this.pos)
        if (pt) { this.el.style.left = `${pt.x}px`; this.el.style.top = `${pt.y}px` }
      }
      onRemove() { this.el.remove() }
    }
    const pins = places.map((p, i) => {
      const pin = new Pin(new google.maps.LatLng(p.lat, p.lng), pinElement(p, i + 1, p.id === selected, (id) => cb.current.onSelect(id)))
      pin.setMap(map)
      return pin
    })
    const line = new google.maps.Polyline({ map, path: places.map((p) => ({ lat: p.lat, lng: p.lng })), strokeColor: color, strokeWeight: 4, strokeOpacity: 0.55, clickable: false })
    return () => { pins.forEach((p) => p.setMap(null)); line.setMap(null) }
  }, [map, places, selected, color])

  // 장소가 바뀌면(순서만 바뀐 때는 제외) 모두 보이게 맞춥니다.
  const spots = places.map((p) => `${p.lat},${p.lng}`).sort().join('|')
  const place = useRef({ places, fallback })
  place.current = { places, fallback }
  useEffect(() => {
    if (!map) return
    const fit = () => {
      const { places: list, fallback: near } = place.current
      if (list.length > 1) {
        const b = new google.maps.LatLngBounds()
        list.forEach((p) => b.extend({ lat: p.lat, lng: p.lng }))
        map.fitBounds(b, 48)
      } else if (list[0] || near) {
        const at = list[0] ?? near!
        map.setCenter({ lat: at.lat, lng: at.lng })
        map.setZoom(list[0] ? 15 : 12)
      }
    }
    // 숨겨진 탭에서는 크기가 0이라, 다시 보일 때 맞춥니다.
    let pending = true
    const ro = new ResizeObserver(() => {
      if (pending && box.current!.clientWidth > 0) { pending = false; fit() }
    })
    ro.observe(box.current!)
    return () => ro.disconnect()
  }, [map, spots])

  useEffect(() => {
    const p = places.find((x) => x.id === selected)
    if (map && p) map.panTo({ lat: p.lat, lng: p.lng })
    // eslint-disable-next-line
  }, [map, selected])

  useEffect(() => { map?.setOptions({ draggableCursor: picking ? 'crosshair' : undefined }) }, [map, picking])

  return (
    <div className="map" style={{ '--line': color } as React.CSSProperties}>
      <div ref={box} className="map-box" />
      {error && <p className="map-note">{error}</p>}
    </div>
  )
}

/** 구글 키가 없을 때 장소들의 위치 관계만 보여주는 약도 */
function SketchMap({ places, color, selected, onSelect }: Props) {
  const cos = Math.cos(((places[0]?.lat ?? 0) * Math.PI) / 180)
  const xs = places.map((p) => p.lng * cos), ys = places.map((p) => -p.lat)
  const midX = (Math.min(...xs) + Math.max(...xs)) / 2, midY = (Math.min(...ys) + Math.max(...ys)) / 2
  const span = Math.max(Math.max(...xs) - Math.min(...xs), (Math.max(...ys) - Math.min(...ys)) * 1.6, 1e-4)
  const at = places.map((_, i) => ({ x: 50 + ((xs[i] - midX) / span) * 74, y: 50 + ((ys[i] - midY) / span) * 74 * 1.4 }))
  return (
    <div className="map sketch" style={{ '--line': color } as React.CSSProperties}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <polyline points={at.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke={color} strokeOpacity=".55" strokeWidth="4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      {places.map((p, i) => (
        <button key={p.id} className="pin" style={{ left: `${at[i].x}%`, top: `${at[i].y}%` }} aria-pressed={p.id === selected}
          data-icon={kindIcon(p.kind) || undefined} aria-label={pinLabel(p, i + 1)} title={p.name} onClick={() => onSelect(p.id)}>{i + 1}</button>
      ))}
      <p className="map-note">약도예요. 구글 지도 키를 넣으면 실제 지도가 나와요.</p>
    </div>
  )
}
