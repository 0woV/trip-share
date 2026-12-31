import type { Place } from './types'

export type Mode = 'WALKING' | 'DRIVING' | 'TRANSIT'
type Point = { lat: number; lng: number }

/** 두 지점의 직선거리(m) */
export function straight(a: Point, b: Point): number {
  const rad = Math.PI / 180
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2
  return 2 * 6371008.8 * Math.asin(Math.sqrt(h))
}

export function pathLength(points: Point[]): number {
  let sum = 0
  for (let i = 1; i < points.length; i++) sum += straight(points[i - 1], points[i])
  return sum
}

/** 1km 미만은 m, 그 이상은 km. 예: 515m, 2.7km, 325km */
export function meters(m: number): string {
  if (Math.round(m) < 1000) return `${Math.round(m)}m`
  const km = m / 1000
  return `${km < 99.95 ? km.toFixed(1).replace(/\.0$/, '') : Math.round(km).toLocaleString('ko-KR')}km`
}

export function minutes(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60000))
  if (min < 60) return `${min}분`
  return `${Math.floor(min / 60)}시간${min % 60 ? ` ${min % 60}분` : ''}`
}

/**
 * 첫 장소는 그대로 두고 직선거리 합이 짧아지는 순서를 찾습니다.
 * 12곳까지는 모든 경우를 따져 가장 짧은 순서를, 더 많으면 충분히 짧은 순서를 돌려줍니다.
 */
export function shortestOrder<T extends Point>(items: T[]): T[] {
  if (items.length < 3) return items
  if (items.length <= 12) return exactOrder(items)
  const rest = items.slice(1)
  let order = [items[0]]
  while (rest.length) {
    const last = order[order.length - 1]
    let best = 0
    for (let i = 1; i < rest.length; i++) if (straight(last, rest[i]) < straight(last, rest[best])) best = i
    order.push(...rest.splice(best, 1))
  }
  if (pathLength(items) < pathLength(order)) order = items.slice()
  for (let improved = true; improved;) {
    improved = false
    for (let i = 1; i < order.length; i++) {
      for (let j = 1; j < order.length; j++) {
        if (i === j) continue
        const moved = order.slice()
        moved.splice(j, 0, ...moved.splice(i, 1))
        const flipped = i < j
          ? [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)]
          : moved
        for (const c of [moved, flipped]) {
          if (pathLength(c) < pathLength(order) - 0.5) { order = c; improved = true }
        }
      }
    }
  }
  return order
}

/** 방문한 곳의 조합(mask)과 마지막 장소별로 최단거리를 채워 나갑니다. (Held-Karp) */
function exactOrder<T extends Point>(items: T[]): T[] {
  const n = items.length - 1
  const d = items.map((a) => items.map((b) => straight(a, b)))
  const best = Array.from({ length: 1 << n }, () => new Array<number>(n).fill(Infinity))
  const from = best.map(() => new Array<number>(n).fill(-1))
  for (let i = 0; i < n; i++) best[1 << i][i] = d[0][i + 1]
  for (let mask = 1; mask < 1 << n; mask++) {
    for (let i = 0; i < n; i++) {
      if (best[mask][i] === Infinity) continue
      for (let j = 0; j < n; j++) {
        if (mask & (1 << j)) continue
        const next = mask | (1 << j), len = best[mask][i] + d[i + 1][j + 1]
        if (len < best[next][j]) { best[next][j] = len; from[next][j] = i }
      }
    }
  }
  let mask = (1 << n) - 1
  let i = best[mask].indexOf(Math.min(...best[mask]))
  const order: T[] = []
  while (i >= 0) {
    order.unshift(items[i + 1])
    const prev = from[mask][i]
    mask ^= 1 << i
    i = prev
  }
  return [items[0], ...order]
}

/** 검색으로 추가한 곳은 가게 이름으로, 지도에서 직접 찍은 곳은 좌표로 넘깁니다. */
const placeText = (p: Place) => p.google_place_id ? [p.name, p.address].filter(Boolean).join(', ') : `${p.lat},${p.lng}`

/** 구글맵에서 그 장소의 정보 화면을 엽니다. */
export function placeUrl(p: Place): string {
  const q = new URLSearchParams({ api: '1', query: placeText(p) })
  if (p.google_place_id) q.set('query_place_id', p.google_place_id)
  return `https://www.google.com/maps/search/?${q}`
}

/** 출발지를 비워 두면 구글맵이 현 위치에서 출발하는 길찾기를 엽니다. 휴대폰에서는 앱이 열립니다. */
export function directionsUrl(p: Place, mode: Mode): string {
  const q = new URLSearchParams({ api: '1', destination: placeText(p), travelmode: mode.toLowerCase() })
  if (p.google_place_id) q.set('destination_place_id', p.google_place_id)
  return `https://www.google.com/maps/dir/?${q}`
}
