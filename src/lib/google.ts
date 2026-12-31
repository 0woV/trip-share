import { straight, type Mode } from './geo'
import type { NewPlace, Place } from './types'

const KEY = import.meta.env.VITE_GOOGLE_MAPS_KEY?.trim()
export const hasGoogle = Boolean(KEY)

let loading: Promise<void> | null = null
export const authFailure = new EventTarget()

export function loadGoogle(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const w = window as unknown as Record<string, unknown>
    w.__mapsReady = () => resolve()
    w.gm_authFailure = () => authFailure.dispatchEvent(new Event('fail'))
    const s = document.createElement('script')
    s.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({
      key: KEY!, v: 'weekly', language: 'ko', loading: 'async', callback: '__mapsReady',
    })}`
    s.onerror = () => { loading = null; s.remove(); reject(new Error('구글 지도를 불러오지 못했어요.')) }
    document.head.append(s)
  })
  return loading
}

export type Found = Pick<NewPlace, 'name' | 'address' | 'lat' | 'lng' | 'google_place_id'>

/** 검색 버튼을 누를 때만 1회 호출합니다. (데모 키는 API마다 하루 100회 제한) */
export async function searchPlaces(query: string, near?: { lat: number; lng: number }): Promise<Found[]> {
  await loadGoogle()
  const { Place: GPlace } = (await google.maps.importLibrary('places')) as google.maps.PlacesLibrary
  try {
    const { places } = await GPlace.searchByText({
      textQuery: query,
      fields: ['id', 'displayName', 'formattedAddress', 'location'],
      language: 'ko',
      maxResultCount: 6,
      ...(near && { locationBias: { center: near, radius: 30000 } }),
    })
    return places.filter((p) => p.location).map((p) => ({
      name: p.displayName || p.formattedAddress || query,
      address: p.formattedAddress ?? '',
      lat: p.location!.lat(), lng: p.location!.lng(),
      google_place_id: p.id,
    }))
  } catch (e) {
    throw new Error(explain(e, '장소 검색'))
  }
}

function explain(e: unknown, what: string): string {
  const m = String((e as Error)?.message ?? e)
  if (/quota|RESOURCE_EXHAUSTED|429|OVER_QUERY_LIMIT/i.test(m)) return `오늘 쓸 수 있는 ${what} 횟수를 다 썼어요. 내일 다시 되고, 그동안은 지도에서 직접 찍을 수 있어요.`
  if (/PERMISSION_DENIED|not authorized|blocked|not been used|disabled|API key|403/i.test(m)) return `구글 키에 ${what} 권한이 없어요. SETUP.md 의 구글 키 항목을 확인해 주세요.`
  return `${what}에 실패했어요. 잠시 뒤 다시 시도해 주세요.`
}

export interface Leg { meters: number; ms: number | null; real: boolean }

const CACHE = 'trip-legs-v1'
const MONTH = 30 * 86400000
type Cached = { m: number; ms: number | null; t: number }
let cache: Record<string, Cached>
try { cache = JSON.parse(localStorage.getItem(CACHE) ?? '{}') } catch { cache = {} }
for (const k of Object.keys(cache)) if (Date.now() - cache[k].t > MONTH) delete cache[k]

const legKey = (a: Place, b: Place, mode: Mode) =>
  `${mode}|${a.lat.toFixed(5)},${a.lng.toFixed(5)}|${b.lat.toFixed(5)},${b.lng.toFixed(5)}`

/** 지금 바로 보여줄 수 있는 값: 저장된 실제 거리, 없으면 직선거리 */
export function knownLegs(places: Place[], mode: Mode): Leg[] {
  return places.slice(1).map((b, i) => {
    const hit = cache[legKey(places[i], b, mode)]
    return hit ? { meters: hit.m, ms: hit.ms, real: true } : { meters: straight(places[i], b), ms: null, real: false }
  })
}

/** 실제 이동거리를 가져와 저장합니다. 도보·자동차는 하루 전체를 1회로 묶어 호출합니다. */
export async function fetchLegs(places: Place[], mode: Mode): Promise<void> {
  const missing = places.slice(1).map((b, i) => [places[i], b] as const).filter(([a, b]) => !cache[legKey(a, b, mode)])
  if (!missing.length) return
  await loadGoogle()
  const { Route } = (await google.maps.importLibrary('routes')) as google.maps.RoutesLibrary
  const at = (p: Place) => ({ lat: p.lat, lng: p.lng })
  const store = (a: Place, b: Place, leg?: google.maps.routes.RouteLeg) => {
    if (leg?.distanceMeters === undefined) return
    cache[legKey(a, b, mode)] = { m: leg.distanceMeters, ms: leg.durationMillis ?? null, t: Date.now() }
  }
  const ask = async (list: readonly Place[]) => {
    const { routes } = await Route.computeRoutes({
      origin: at(list[0]), destination: at(list[list.length - 1]),
      intermediates: list.slice(1, -1).map((p) => ({ location: at(p) })),
      travelMode: mode, fields: ['legs'],
    })
    const legs = routes?.[0]?.legs
    if (!legs?.length) throw new Error('no route')
    legs.forEach((leg, i) => { if (list[i + 1]) store(list[i], list[i + 1], leg) })
  }
  try {
    if (mode === 'TRANSIT' || missing.length === 1) {
      const results = await Promise.allSettled(missing.map((pair) => ask(pair)))
      const bad = results.find((r) => r.status === 'rejected')
      if (bad) throw bad.reason
    } else {
      // 경유지는 한 번에 25곳까지만 됩니다.
      for (let i = 0; i < places.length - 1; i += 26) await ask(places.slice(i, i + 27))
    }
  } catch (e) {
    if (String((e as Error)?.message).includes('no route')) throw new Error('구글이 길을 찾지 못한 구간은 직선거리로 보여드려요.')
    throw new Error(explain(e, '이동거리 계산') + ' 지금은 직선거리로 보여드려요.')
  } finally {
    try { localStorage.setItem(CACHE, JSON.stringify(cache)) } catch { /* 저장 공간이 없으면 이번 화면에서만 씁니다. */ }
  }
}
