import { createClient, type RealtimeChannel } from '@supabase/supabase-js'
import type { Backend, Bundle, Room } from './types'

const BUCKET = 'trip-files'

function fail(error: { message: string } | null): void {
  if (!error) return
  const m = error.message
  if (m.includes('room_not_found')) throw new Error('초대코드에 맞는 방이 없어요. 코드를 다시 확인해 주세요.')
  if (/anonymous sign-ins are disabled/i.test(m))
    throw new Error('Supabase에서 익명 로그인이 꺼져 있어요. Authentication > Sign In / Providers 에서 "Allow anonymous sign-ins"를 켜 주세요.')
  if (/could not find the (table|function)|does not exist|schema cache/i.test(m))
    throw new Error('Supabase에 테이블이 없어요. supabase/schema.sql 을 SQL Editor에서 실행해 주세요.')
  if (/fetch|network/i.test(m)) throw new Error('인터넷 연결을 확인한 뒤 다시 시도해 주세요.')
  if (/row-level security|permission denied/i.test(m)) throw new Error('이 방에 대한 권한이 없어요. 초대 링크로 다시 들어와 주세요.')
  if (/exceeded the maximum allowed size/i.test(m)) throw new Error('파일이 너무 커요. 20MB 이하만 올릴 수 있어요.')
  throw new Error(m)
}

export function createSupabaseBackend(url: string, key: string): Backend {
  const sb = createClient(url, key)
  const channels = new Map<string, RealtimeChannel>()
  let ready: Promise<string> | null = null

  /** 변경 내용은 담지 않고 "다시 불러오세요" 신호만 보냅니다. */
  const ping = (roomId: string) => {
    void channels.get(roomId)?.send({ type: 'broadcast', event: 'changed', payload: {} })
  }
  const run = async (roomId: string, q: PromiseLike<{ error: { message: string } | null }>) => {
    fail((await q).error)
    ping(roomId)
  }

  async function signIn(): Promise<string> {
    const { data: s } = await sb.auth.getSession()
    if (s.session) return s.session.user.id
    const { data, error } = await sb.auth.signInAnonymously()
    fail(error)
    return data.user!.id
  }

  return {
    demo: false,
    init() {
      ready ??= signIn().catch((e) => { ready = null; throw e })
      return ready
    },
    async myRooms() {
      const { data, error } = await sb.from('rooms').select('*').order('start_date', { ascending: false })
      fail(error)
      return data as Room[]
    },
    async createRoom(title, start, end, nickname) {
      const { data, error } = await sb.rpc('create_room', { p_title: title, p_start: start, p_end: end, p_nickname: nickname })
      fail(error)
      return data as Room
    },
    async joinRoom(code, nickname) {
      const { data, error } = await sb.rpc('join_room', { p_code: code, p_nickname: nickname })
      fail(error)
      return data as Room
    },
    async load(roomId) {
      const by = (t: string) => sb.from(t).select('*').eq('room_id', roomId)
      const [room, members, places, memos, folders, files] = await Promise.all([
        sb.from('rooms').select('*').eq('id', roomId).maybeSingle(),
        by('members').order('joined_at'),
        by('places').order('day').order('position').order('created_at'),
        by('memos').order('pinned', { ascending: false }).order('created_at', { ascending: false }),
        by('folders').order('created_at'),
        by('files').order('created_at', { ascending: false }),
      ])
      for (const r of [room, members, places, memos, folders, files]) fail(r.error)
      if (!room.data) return null
      return {
        room: room.data, members: members.data, places: places.data,
        memos: memos.data, folders: folders.data, files: files.data,
      } as Bundle
    },
    updateRoom: (id, patch) => run(id, sb.from('rooms').update(patch).eq('id', id)),
    async deleteRoom(id) {
      const { data, error } = await sb.from('files').select('path').eq('room_id', id)
      fail(error)
      if (data?.length) fail((await sb.storage.from(BUCKET).remove(data.map((f) => f.path))).error)
      await run(id, sb.from('rooms').delete().eq('id', id))
    },
    async leaveRoom(id) {
      const uid = await this.init()
      await run(id, sb.from('members').delete().eq('room_id', id).eq('user_id', uid))
    },
    addPlace: (roomId, p, position) => run(roomId, sb.from('places').insert({ ...p, room_id: roomId, position })),
    updatePlace: (roomId, id, patch) => run(roomId, sb.from('places').update(patch).eq('id', id)),
    deletePlace: (roomId, id) => run(roomId, sb.from('places').delete().eq('id', id)),
    reorder: (roomId, day, ids) => run(roomId, sb.rpc('reorder_places', { p_room: roomId, p_day: day, p_ids: ids })),
    addMemo: (roomId, body, author) => run(roomId, sb.from('memos').insert({ room_id: roomId, body, author })),
    updateMemo: (roomId, id, patch) => run(roomId, sb.from('memos').update(
      patch.body === undefined ? patch : { ...patch, updated_at: new Date().toISOString() }).eq('id', id)),
    deleteMemo: (roomId, id) => run(roomId, sb.from('memos').delete().eq('id', id)),
    addFolder: (roomId, name) => run(roomId, sb.from('folders').insert({ room_id: roomId, name })),
    renameFolder: (roomId, id, name) => run(roomId, sb.from('folders').update({ name }).eq('id', id)),
    deleteFolder: (roomId, id) => run(roomId, sb.from('folders').delete().eq('id', id)),
    async uploadFile(roomId, folderId, file, mime, uploader) {
      const ext = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/webp': 'webp' }[mime] ?? 'jpg'
      const path = `${roomId}/${crypto.randomUUID()}.${ext}`
      // 서버는 파일 자체에 적힌 종류를 봅니다. 휴대폰에 따라 비어 있을 수 있어 직접 붙입니다.
      const typed = file.slice(0, file.size, mime)
      fail((await sb.storage.from(BUCKET).upload(path, typed, { contentType: mime })).error)
      const { error } = await sb.from('files').insert({
        room_id: roomId, folder_id: folderId, name: file.name.slice(-200), path, mime, size: file.size, uploader,
      })
      if (error) {
        await sb.storage.from(BUCKET).remove([path])
        fail(error)
      }
      ping(roomId)
    },
    updateFile: (roomId, id, patch) => run(roomId, sb.from('files').update(patch).eq('id', id)),
    async deleteFile(f) {
      fail((await sb.storage.from(BUCKET).remove([f.path])).error)
      await run(f.room_id, sb.from('files').delete().eq('id', f.id))
    },
    async fileUrl(f) {
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(f.path, 3600)
      fail(error)
      return data!.signedUrl
    },
    subscribe(roomId, onChange) {
      let first = true
      const ch = sb.channel(`room:${roomId}`)
        .on('broadcast', { event: 'changed' }, onChange)
        .subscribe((status) => {
          if (status !== 'SUBSCRIBED') return
          if (!first) onChange() // 끊겼다 다시 연결되면 놓친 변경을 불러옵니다.
          first = false
        })
      channels.set(roomId, ch)
      return () => {
        channels.delete(roomId)
        void sb.removeChannel(ch)
      }
    },
  }
}
