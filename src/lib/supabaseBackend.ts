import { createClient, type RealtimeChannel } from '@supabase/supabase-js'
import type { Backend, Bundle, Room } from './types'

const BUCKET = 'trip-files'

function fail(error: { message: string } | null): void {
  if (!error) return
  const m = error.message
  if (m.includes('room_not_found')) throw new Error('초대코드에 맞는 방이 없어요. 코드를 다시 확인해 주세요.')
  if (/anonymous sign-ins are disabled/i.test(m))
    throw new Error('Supabase에서 익명 로그인이 꺼져 있어요. Authentication > Sign In / Providers 에서 "Allow anonymous sign-ins"를 켜 주세요.')
  if (/'?kind'? column|column .*kind.* does not exist/i.test(m))
    throw new Error('장소 종류를 저장할 칸이 아직 없어요. supabase/schema.sql 을 SQL Editor에서 한 번 더 실행해 주세요.')
  if (/could not find the function/i.test(m))
    throw new Error('Supabase에 새 기능이 아직 없어요. supabase/schema.sql 을 SQL Editor에서 한 번 더 실행해 주세요.')
  if (m.includes('not_owner')) throw new Error('방장만 할 수 있어요.')
  if (/could not find the (table|function)|does not exist|schema cache/i.test(m))
    throw new Error('Supabase에 테이블이 없어요. supabase/schema.sql 을 SQL Editor에서 실행해 주세요.')
  if (/already (been )?registered|email.*exists/i.test(m)) throw new Error('이미 가입한 이메일이에요. 로그인해 주세요.')
  if (/invalid login credentials/i.test(m)) throw new Error('이메일이나 비밀번호가 맞지 않아요.')
  if (/email.*invalid|validate email/i.test(m)) throw new Error('이메일 주소를 다시 확인해 주세요.')
  if (/password/i.test(m) && /weak|short|least|contain/i.test(m)) throw new Error('더 긴 비밀번호로 정해 주세요. 영문과 숫자를 섞으면 좋아요.')
  if (/rate limit/i.test(m)) throw new Error('잠시 뒤 다시 시도해 주세요. 짧은 시간에 여러 번 요청했어요.')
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
    async email() {
      const { data } = await sb.auth.getSession()
      return data.session?.user.email || null
    },
    async signUp(email, password) {
      // 확인 메일이 켜져 있으면 무료 메일 발송 제한 때문에 친구들이 가입을 끝낼 수 없습니다.
      const settings = await fetch(`${url.replace(/\/$/, '')}/auth/v1/settings`, { headers: { apikey: key } }).then((r) => r.json())
      if (!settings.mailer_autoconfirm)
        throw new Error('아직 회원가입을 받을 수 없어요. Supabase의 Authentication > Sign In / Providers 맨 위쪽에서 "Confirm email"을 꺼 주세요.')
      fail((await sb.auth.updateUser({ email, password })).error)
      fail((await sb.auth.refreshSession()).error)
    },
    async signIn(email, password) {
      // 옮기기가 끝날 때까지 지금 계정을 유지해야 하므로 따로 로그인합니다.
      const next = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'trip-login' } })
      const { data: login, error } = await next.auth.signInWithPassword({ email, password })
      fail(error)
      const { data: now } = await sb.auth.getSession()
      const old = now.session?.user
      if (old?.is_anonymous && old.id !== login.user!.id) {
        const [rooms, names, joined] = await Promise.all([
          sb.from('rooms').select('id, code, created_by'),
          sb.from('members').select('room_id, nickname').eq('user_id', old.id),
          next.from('rooms').select('id'),
        ])
        for (const r of [rooms, names, joined]) fail(r.error)
        for (const room of rooms.data!) {
          if (!joined.data!.some((r) => r.id === room.id)) {
            const nickname = names.data!.find((n) => n.room_id === room.id)?.nickname ?? '나'
            fail((await next.rpc('join_room', { p_code: room.code, p_nickname: nickname })).error)
          }
          if (room.created_by === old.id) fail((await sb.rpc('transfer_room', { p_room: room.id, p_to: login.user!.id })).error)
        }
        // 새 계정이 모두 들어간 뒤에만 예전 이름을 멤버 목록에서 뺍니다.
        if (rooms.data!.length) fail((await sb.from('members').delete().eq('user_id', old.id)).error)
      }
      const { access_token, refresh_token } = login.session!
      fail((await sb.auth.setSession({ access_token, refresh_token })).error)
      ready = Promise.resolve(login.user!.id)
    },
    async signOut() {
      fail((await sb.auth.signOut({ scope: 'local' })).error)
      ready = null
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
    kickMember: (roomId, userId) => run(roomId, sb.rpc('kick_member', { p_room: roomId, p_user: userId })),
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
