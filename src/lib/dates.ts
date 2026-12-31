const DAY = 86400000
const parse = (s: string) => new Date(`${s}T00:00:00Z`)

export function dayCount(start: string, end: string): number {
  return Math.round((parse(end).getTime() - parse(start).getTime()) / DAY) + 1
}
export function dayLabel(start: string, day: number): string {
  const d = new Date(parse(start).getTime() + (day - 1) * DAY)
  return `${d.getUTCMonth() + 1}.${d.getUTCDate()} ${'일월화수목금토'[d.getUTCDay()]}`
}
export function rangeLabel(start: string, end: string): string {
  const y = parse(start).getUTCFullYear()
  return `${y}년 ${dayLabel(start, 1)} - ${dayLabel(end, 1)}`
}
export function today(offset = 0): string {
  const d = new Date(); d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
