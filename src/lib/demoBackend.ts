import type { Backend, Bundle, Place } from './types'

/** Supabase 키가 없을 때 쓰는 체험용 저장소. 이 브라우저에만 저장됩니다. */
const KEY = 'trip-demo-v1'
const ME = 'demo-user'
const blobs = new Map<string, string>()
const id = () => crypto.randomUUID()

function seed(): Bundle[] {
  const room_id = 'demo-tokyo'
  const start = new Date(); start.setDate(start.getDate() + 14)
  const day = (n: number) => {
    const d = new Date(start); d.setDate(d.getDate() + n)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const rows: [number, string, string, number, number, string][] = [
    [1, '센소지', '2-chome-3-1 Asakusa, Taito City, Tokyo', 35.71477, 139.79666, '오전에 가면 덜 붐빔'],
    [1, '도쿄 스카이트리', '1-chome-1-2 Oshiage, Sumida City, Tokyo', 35.71006, 139.8107, ''],
    [1, '우에노 공원', 'Uenokoen, Taito City, Tokyo', 35.71559, 139.77403, ''],
    [1, '아키하바라역', 'Sotokanda, Chiyoda City, Tokyo', 35.69838, 139.77307, '저녁 먹을 곳 찾기'],
    [2, '메이지 신궁', '1-1 Yoyogikamizonocho, Shibuya City, Tokyo', 35.6764, 139.69933, ''],
    [2, '시부야 스크램블 교차로', 'Shibuya City, Tokyo', 35.65948, 139.70055, ''],
  ]
  return [{
    room: { id: room_id, code: 'TKYDEM22', title: '도쿄 여행 (예시)', start_date: day(0), end_date: day(2), created_by: ME },
    members: [{ user_id: ME, nickname: '나' }],
    places: rows.map(([d, name, address, lat, lng, note], i) => ({
      id: id(), room_id, day: d, position: i, name, address, lat, lng, google_place_id: null, note,
    })),
    memos: [{ id: id(), room_id, body: '숙소 체크인 15시부터\n짐은 프런트에 먼저 맡길 수 있음', pinned: true, author: '나', updated_at: new Date().toISOString() }],
    folders: [{ id: id(), room_id, name: '항공권' }, { id: id(), room_id, name: '입장권' }],
    files: [],
  }]
}

export function createDemoBackend(): Backend {
  let db: Bundle[]
  try { db = JSON.parse(localStorage.getItem(KEY) ?? '') } catch { db = seed() }
  // 파일 내용은 저장하지 않으므로 새로고침하면 목록에서도 뺍니다.
  for (const b of db) b.files = []
  const save = () => localStorage.setItem(KEY, JSON.stringify(db))
  const get = (roomId: string) => {
    const b = db.find((x) => x.room.id === roomId)
    if (!b) throw new Error('방을 찾을 수 없어요.')
    return b
  }
  const edit = async (roomId: string, fn: (b: Bundle) => void) => { fn(get(roomId)); save() }
  const patchIn = <T extends { id: string }>(list: T[], itemId: string, patch: Partial<NoInfer<T>>) => {
    const item = list.find((x) => x.id === itemId)
    if (item) Object.assign(item, patch)
  }
  const sortPlaces = (list: Place[]) => list.sort((a, b) => a.day - b.day || a.position - b.position)

  return {
    demo: true,
    init: async () => ME,
    email: async () => null,
    signUp: async () => { throw new Error('데모 모드에서는 가입할 수 없어요.') },
    signIn: async () => { throw new Error('데모 모드에서는 로그인할 수 없어요.') },
    signOut: async () => {},
    myRooms: async () => db.map((b) => ({ ...b.room })),
    async createRoom(title, start_date, end_date, nickname) {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n & 31]).join('')
      const room = { id: id(), code, title, start_date, end_date, created_by: ME }
      db.unshift({ room, members: [{ user_id: ME, nickname }], places: [], memos: [], folders: [], files: [] })
      save()
      return room
    },
    async joinRoom(code) {
      const b = db.find((x) => x.room.code === code.toUpperCase().replace(/[^A-Z0-9]/g, ''))
      if (!b) throw new Error('데모 모드에서는 이 브라우저에서 만든 방에만 들어갈 수 있어요.')
      return b.room
    },
    async load(roomId) {
      const b = db.find((x) => x.room.id === roomId)
      if (!b) return null
      const copy = structuredClone(b)
      sortPlaces(copy.places)
      copy.memos.sort((x, y) => Number(y.pinned) - Number(x.pinned))
      return copy
    },
    updateRoom: (r, patch) => edit(r, (b) => { Object.assign(b.room, patch) }),
    async deleteRoom(r) { db = db.filter((b) => b.room.id !== r); save() },
    async leaveRoom(r) { db = db.filter((b) => b.room.id !== r); save() },
    kickMember: (r, u) => edit(r, (b) => { b.members = b.members.filter((m) => m.user_id !== u) }),
    addPlace: (r, p, position) => edit(r, (b) => { b.places.push({ ...p, id: id(), room_id: r, position }) }),
    updatePlace: (r, i, patch) => edit(r, (b) => patchIn(b.places, i, patch)),
    deletePlace: (r, i) => edit(r, (b) => { b.places = b.places.filter((x) => x.id !== i) }),
    reorder: (r, day, ids) => edit(r, (b) => {
      for (const p of b.places) if (p.day === day && ids.includes(p.id)) p.position = ids.indexOf(p.id) + 1
    }),
    addMemo: (r, body, author) => edit(r, (b) => {
      b.memos.unshift({ id: id(), room_id: r, body, author, pinned: false, updated_at: new Date().toISOString() })
    }),
    updateMemo: (r, i, patch) => edit(r, (b) => patchIn(b.memos, i, patch.body === undefined ? patch : { ...patch, updated_at: new Date().toISOString() })),
    deleteMemo: (r, i) => edit(r, (b) => { b.memos = b.memos.filter((x) => x.id !== i) }),
    addFolder: (r, name) => edit(r, (b) => { b.folders.push({ id: id(), room_id: r, name }) }),
    renameFolder: (r, i, name) => edit(r, (b) => patchIn(b.folders, i, { name })),
    deleteFolder: (r, i) => edit(r, (b) => {
      b.folders = b.folders.filter((x) => x.id !== i)
      for (const f of b.files) if (f.folder_id === i) f.folder_id = null
    }),
    uploadFile: (r, folder_id, file, mime, uploader) => edit(r, (b) => {
      const path = `${r}/${id()}`
      blobs.set(path, URL.createObjectURL(new Blob([file], { type: mime })))
      b.files.unshift({ id: id(), room_id: r, folder_id, name: file.name, path, mime, size: file.size, uploader, created_at: new Date().toISOString() })
    }),
    updateFile: (r, i, patch) => edit(r, (b) => patchIn(b.files, i, patch)),
    deleteFile: (f) => edit(f.room_id, (b) => { b.files = b.files.filter((x) => x.id !== f.id) }),
    fileUrl: async (f) => blobs.get(f.path) ?? '',
    subscribe: () => () => {},
  }
}
