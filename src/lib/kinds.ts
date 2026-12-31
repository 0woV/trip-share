import type { Place } from './types'

/** 장소 종류는 "이모티콘 이름" 한 줄로 저장합니다. 예: "🍽️ 식당" */
export const BASIC_KINDS = ['🍽️ 식당', '☕ 카페', '🏨 호텔', '🛍️ 쇼핑', '📸 관광']

export const kindIcon = (kind?: string) => kind?.split(' ')[0] ?? ''
export const kindLabel = (kind?: string) => kind?.split(' ').slice(1).join(' ') ?? ''

/** 기본 종류 + 이 방에서 누군가 추가해 쓰고 있는 종류 */
export const kindsIn = (places: Place[]) =>
  [...new Set([...BASIC_KINDS, ...places.map((p) => p.kind).filter((k): k is string => Boolean(k))])]

/** 여러 글자를 넣어도 이모티콘 하나만 씁니다. */
export function makeKind(icon: string, label: string): string {
  const first = [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(icon.trim())][0]?.segment ?? '📍'
  return `${first} ${label.trim().replace(/\s+/g, ' ')}`
}
