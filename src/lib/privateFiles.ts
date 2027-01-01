import { backend } from './backend'
import type { TripFile } from './types'

/**
 * '나만 보기' 파일. 서버로 보내지 않고 이 브라우저(IndexedDB)에만 저장합니다.
 * 여행이 삭제되거나 방에서 나가도 잃어버리지 않게, 방이 아니라 계정에 묶어 모든 여행에서 보여줍니다.
 */
export const PRIVATE = 'private'
export const isPrivate = (f: TripFile) => f.folder_id === PRIVATE

interface Saved { id: string; owner: string; name: string; mime: string; size: number; created_at: string }

const wait = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })

let opening: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('trip-private', 1)
    r.onupgradeneeded = () => {
      r.result.createObjectStore('info', { keyPath: 'id' })
      r.result.createObjectStore('data')
    }
    r.onsuccess = () => {
      r.result.onclose = () => { opening = null }
      ok(r.result)
    }
    r.onerror = () => no(r.error)
  }).catch((e) => { opening = null; throw e })
  return opening
}

/** 목록(info)과 내용(data)을 한 번에 바꿔, 중간에 끊겨도 한쪽만 남지 않게 합니다. */
async function change(job: (info: IDBObjectStore, data: IDBObjectStore) => void | Promise<void>) {
  try {
    const t = (await open()).transaction(['info', 'data'], 'readwrite')
    const done = new Promise<void>((ok, no) => {
      t.oncomplete = () => ok()
      t.onabort = () => no(t.error)
    })
    await Promise.all([job(t.objectStore('info'), t.objectStore('data')), done])
  } catch (e) {
    throw new Error((e as Error | null)?.name === 'QuotaExceededError'
      ? '이 기기에 저장할 공간이 부족해요.' : '이 기기에 저장하지 못했어요. 시크릿 창이라면 일반 창에서 해 보세요.')
  }
}

export async function listPrivate(): Promise<TripFile[]> {
  const me = await backend.init()
  const all = await wait<Saved[]>((await open()).transaction('info').objectStore('info').getAll())
  return all.filter((f) => f.owner === me)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map(({ owner: _, ...f }) => ({ ...f, room_id: '', folder_id: PRIVATE, path: '', uploader: '' }))
}

export async function addPrivate(file: File, mime: string): Promise<void> {
  const owner = await backend.init()
  // 저장 공간이 모자랄 때 브라우저가 마음대로 지우지 않도록 부탁합니다. 거절될 수도 있습니다.
  void navigator.storage?.persist?.().catch(() => {})
  const bytes = await file.arrayBuffer()
  const info: Saved = { id: crypto.randomUUID(), owner, name: file.name.slice(-200), mime, size: file.size, created_at: new Date().toISOString() }
  await change((i, d) => { i.put(info); d.put(bytes, info.id) })
}

export const renamePrivate = (id: string, name: string) => change(async (i) => {
  const f = await wait<Saved | undefined>(i.get(id))
  if (f) i.put({ ...f, name })
})

export const deletePrivate = (id: string) => change((i, d) => { i.delete(id); d.delete(id) })

/** 다 쓰면 URL.revokeObjectURL 로 놓아줘야 합니다. */
export async function privateUrl(f: TripFile): Promise<string> {
  const bytes = await wait<ArrayBuffer | undefined>((await open()).transaction('data').objectStore('data').get(f.id))
  if (!bytes) throw new Error('이 기기에서 파일을 찾지 못했어요.')
  return URL.createObjectURL(new Blob([bytes], { type: f.mime }))
}

/** 가입 없이 쓰다가 기존 계정으로 로그인하면 파일도 그 계정으로 옮깁니다. */
export const movePrivate = (from: string, to: string) => change(async (i) => {
  for (const f of await wait<Saved[]>(i.getAll())) if (f.owner === from) i.put({ ...f, owner: to })
})
