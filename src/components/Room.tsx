import { ArrowLeft, FolderOpen, Route, Settings, StickyNote, UserPlus, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { backend } from '../lib/backend'
import { dayCount, rangeLabel, today } from '../lib/dates'
import type { Bundle } from '../lib/types'
import type { AccountInfo } from './Account'
import { Files } from './Files'
import { DateRange, DemoNote } from './Home'
import { Itinerary } from './Itinerary'
import { Memos } from './Memos'
import { confirm, Dialog, Form, text, toast, toastError } from './ui'

export interface RoomProps {
  data: Bundle
  me: string
  /** 저장하고 화면을 새로 불러옵니다. 성공하면 true */
  act: (job: () => Promise<void>) => Promise<boolean>
}

const TABS = [
  { id: 'plan', label: '일정', Icon: Route },
  { id: 'memo', label: '메모', Icon: StickyNote },
  { id: 'file', label: '파일', Icon: FolderOpen },
] as const
type Tab = (typeof TABS)[number]['id']

export function RoomView({ roomId, uid, account, onExit }: { account: AccountInfo; roomId: string; uid: string; onExit: () => void }) {
  const [data, setData] = useState<Bundle | null | undefined>()
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('plan')
  const [day, setDay] = useState(0)
  const [dialog, setDialog] = useState<'invite' | 'settings' | null>(null)
  const [guestNote, setGuestNote] = useState(() => !localStorage.getItem('trip-guest-ok'))
  const seq = useRef(0)

  const refresh = useCallback(async () => {
    const mine = ++seq.current
    try {
      const next = await backend.load(roomId)
      if (mine !== seq.current) return // 더 늦게 시작한 요청이 있으면 버립니다.
      setData(next)
      setError('')
      // 여행 중이면 오늘 날짜부터 보여줍니다.
      if (next) setDay((d) => {
        if (d) return d
        const n = dayCount(next.room.start_date, today())
        return n >= 1 && n <= dayCount(next.room.start_date, next.room.end_date) ? n : 1
      })
    } catch (e) {
      if (mine === seq.current) setError((e as Error).message)
    }
  }, [roomId])

  useEffect(() => {
    void refresh()
    let t = 0
    const off = backend.subscribe(roomId, () => { clearTimeout(t); t = window.setTimeout(refresh, 150) })
    const onShow = () => { if (document.visibilityState === 'visible') void refresh() }
    document.addEventListener('visibilitychange', onShow)
    addEventListener('online', onShow)
    return () => {
      seq.current++
      clearTimeout(t); off()
      document.removeEventListener('visibilitychange', onShow)
      removeEventListener('online', onShow)
    }
  }, [refresh, roomId])

  const act = useCallback(async (job: () => Promise<void>) => {
    let ok = true
    try { await job() } catch (e) { toastError(e); ok = false }
    await refresh()
    return ok
  }, [refresh])

  if (!data) {
    return (
      <div className="center">
        <p>{data === null ? '방이 없거나 아직 참여하지 않은 방이에요. 친구에게 초대 링크를 받아 주세요.' : error || '여행을 불러오는 중'}</p>
        {(data === null || error) && <button className="btn primary" onClick={onExit}>처음으로</button>}
      </div>
    )
  }

  const { room } = data
  const me = data.members.find((m) => m.user_id === uid)?.nickname ?? ''
  const props: RoomProps = { data, me, act }

  return (
    <div className="room" data-tab={tab}>
      <header className="room-head">
        <button className="icon-btn" onClick={onExit} aria-label="내 여행 목록"><ArrowLeft size={20} /></button>
        <div className="room-title">
          <h1>{room.title}</h1>
          <p>{rangeLabel(room.start_date, room.end_date)}</p>
        </div>
        <button className="btn small" onClick={() => setDialog('invite')}><UserPlus size={16} />초대 <span className="count">{data.members.length}</span></button>
        <button className="icon-btn" onClick={() => setDialog('settings')} aria-label="여행 설정"><Settings size={20} /></button>
      </header>
      <div className="notes">
        {error && <p className="offline">{error} 마지막으로 불러온 내용을 보여드려요.</p>}
        {!backend.demo && !account.email && guestNote && (
          <div className="guest-note">
            <p>계정을 만들면 휴대폰을 바꿔도 여행이 남아요.</p>
            <button className="link-btn" onClick={account.open}>계정 만들기</button>
            <button className="icon-btn" aria-label="안내 닫기" onClick={() => { localStorage.setItem('trip-guest-ok', '1'); setGuestNote(false) }}><X size={17} /></button>
          </div>
        )}
      </div>

      <nav className="tabs" aria-label="메뉴">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}><Icon size={20} />{label}</button>
        ))}
      </nav>

      <Itinerary {...props} day={day} setDay={setDay} active={tab === 'plan'} setData={setData} />
      {tab === 'memo' && <Memos {...props} />}
      {tab === 'file' && <Files {...props} />}

      {dialog === 'invite' && <Invite {...props} uid={uid} onClose={() => setDialog(null)} />}
      {dialog === 'settings' && <RoomSettings {...props} uid={uid} onClose={() => setDialog(null)} onExit={onExit} />}
    </div>
  )
}

function Invite({ data, act, uid, onClose }: RoomProps & { uid: string; onClose: () => void }) {
  const owner = data.room.created_by
  const kick = async (id: string, name: string) => {
    if (!await confirm(`'${name}'님을 내보낼까요? 이 여행을 더 볼 수 없게 되고, 초대코드도 새로 바뀌어요. 남긴 일정과 메모, 파일은 그대로 있어요.`, '내보내기', true)) return
    if (await act(() => backend.kickMember(data.room.id, id))) toast(`${name}님을 내보냈어요. 이제 새 초대코드를 써 주세요.`)
  }
  const link = `${location.origin}${location.pathname}?join=${data.room.code}`
  const copy = async (value: string, what: string) => {
    try { await navigator.clipboard.writeText(value); toast(`${what} 복사했어요.`) }
    catch { toast('복사하지 못했어요. 글자를 길게 눌러 직접 복사해 주세요.') }
  }
  return (
    <Dialog title="친구 초대" onClose={onClose}>
      {backend.demo && <DemoNote />}
      <p className="invite-code">{data.room.code}</p>
      <input className="link" readOnly value={link} aria-label="초대 링크" onFocus={(e) => e.target.select()} />
      <div className="row">
        <button className="btn grow" onClick={() => copy(data.room.code, '코드를')}>코드 복사</button>
        <button className="btn grow" onClick={() => copy(link, '링크를')}>링크 복사</button>
        {'share' in navigator && (
          <button className="btn primary grow" onClick={() => {
            navigator.share({ title: data.room.title, text: `'${data.room.title}' 여행에 초대해요. 코드: ${data.room.code}`, url: link }).catch(() => {})
          }}>보내기</button>
        )}
      </div>
      <p className="hint">코드를 아는 사람은 누구나 들어와 일정과 파일을 볼 수 있어요. 함께 가는 친구에게만 보내세요.</p>
      <h3>함께하는 사람 {data.members.length}명</h3>
      <ul className="members">{data.members.map((m) => (
        <li key={m.user_id}>
          <span>{m.nickname}</span>
          <small>{[m.user_id === owner && '방장', m.user_id === uid && '나'].filter(Boolean).join(' · ')}</small>
          {owner === uid && m.user_id !== uid && <button className="link-btn danger" aria-label={`${m.nickname} 내보내기`} onClick={() => kick(m.user_id, m.nickname)}>내보내기</button>}
        </li>
      ))}</ul>
    </Dialog>
  )
}

function RoomSettings({ data, act, uid, onClose, onExit }: RoomProps & { uid: string; onClose: () => void; onExit: () => void }) {
  const { room } = data
  const [start, setStart] = useState(room.start_date)
  const [end, setEnd] = useState(room.end_date)
  const owner = room.created_by === uid
  const leave = async () => {
    const ok = owner
      ? await confirm(`'${room.title}' 여행을 삭제할까요? 일정, 메모, 파일이 모두에게서 사라지고 되돌릴 수 없어요.`, '여행 삭제', true)
      : await confirm(`'${room.title}' 여행에서 나갈까요? 초대코드로 다시 들어올 수 있어요.`, '나가기', true)
    if (!ok) return
    try { await (owner ? backend.deleteRoom(room.id) : backend.leaveRoom(room.id)); onExit() } catch (e) { toastError(e) }
  }
  return (
    <Dialog title="여행 설정" onClose={onClose}>
      <Form onSubmit={async (d) => {
        if (await act(() => backend.updateRoom(room.id, { title: text(d, 'title'), start_date: start, end_date: end }))) onClose()
      }}>
        <label>여행 제목<input name="title" defaultValue={room.title} required maxLength={60} /></label>
        <DateRange start={start} end={end} onChange={(s, e) => { setStart(s); setEnd(e) }} />
        <p className="hint">출발일을 바꾸면 Day 1부터의 일정이 새 날짜로 함께 옮겨져요.</p>
        <button className="btn primary big">저장</button>
      </Form>
      <button className="btn danger-text" onClick={leave}>{owner ? '여행 삭제' : '여행에서 나가기'}</button>
    </Dialog>
  )
}
