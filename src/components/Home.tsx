import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { backend } from '../lib/backend'
import { dayCount, rangeLabel, today } from '../lib/dates'
import type { Room } from '../lib/types'
import type { AccountInfo } from './Account'
import { Scene } from './Scene'
import { Form, text, toastError } from './ui'

const NICK = 'trip-nickname'

export function Home({ invite, account, onOpen }: { account: AccountInfo; invite: string | null; onOpen: (roomId: string) => void }) {
  const [rooms, setRooms] = useState<Room[] | null>(null)
  const [mode, setMode] = useState<'create' | 'join'>(invite ? 'join' : 'create')
  const [start, setStart] = useState(today(14))
  const [end, setEnd] = useState(today(16))
  const nick = localStorage.getItem(NICK) ?? ''

  useEffect(() => {
    backend.myRooms().then((list) => {
      const joined = invite && list.find((r) => r.code === invite.toUpperCase())
      if (joined) onOpen(joined.id)
      else setRooms(list)
    }, (e) => { toastError(e); setRooms([]) })
    // 초대 링크는 처음 열 때 한 번만 확인합니다.
    // eslint-disable-next-line
  }, [])

  const nickname = (
    <label>내 이름<input name="nick" defaultValue={nick} required maxLength={20} placeholder="친구들에게 보일 이름" autoComplete="nickname" /></label>
  )

  return (
    <main className="home">
      <header className="hero">
        <Scene />
        <div>
          <h1>트랩</h1>
          <p>일정, 메모, 티켓을 친구들과 한곳에서.</p>
        </div>
        {!backend.demo && <button className="btn small" onClick={account.open}>{account.email ? '내 계정' : '로그인'}</button>}
      </header>
      <div className="home-body">
      {backend.demo && <DemoNote />}

      <section className="start">
        {invite ? <h2>여행에 초대받았어요</h2> : (
          <div className="segment" role="group" aria-label="시작 방법">
            <button aria-pressed={mode === 'create'} onClick={() => setMode('create')}>새 여행 만들기</button>
            <button aria-pressed={mode === 'join'} onClick={() => setMode('join')}>초대코드로 참여</button>
          </div>
        )}
        {mode === 'create' ? (
          <Form key="create" onSubmit={async (d) => {
            localStorage.setItem(NICK, text(d, 'nick'))
            onOpen((await backend.createRoom(text(d, 'title'), start, end, text(d, 'nick'))).id)
          }}>
            <label>여행 제목<input name="title" required maxLength={60} placeholder="예: 후쿠오카 먹방 여행" /></label>
            <DateRange start={start} end={end} onChange={(s, e) => { setStart(s); setEnd(e) }} />
            {nickname}
            <button className="btn primary big">여행 만들기</button>
          </Form>
        ) : (
          <Form key="join" onSubmit={async (d) => {
            localStorage.setItem(NICK, text(d, 'nick'))
            onOpen((await backend.joinRoom(text(d, 'code'), text(d, 'nick'))).id)
          }}>
            <label>초대코드<input name="code" className="code-input" defaultValue={invite ?? ''} required maxLength={12} placeholder="8자리 코드" autoCapitalize="characters" autoComplete="off" /></label>
            {nickname}
            <button className="btn primary big">참여하기</button>
          </Form>
        )}
      </section>

      {rooms && rooms.length > 0 && (
        <section>
          <h2>내 여행</h2>
          <ul className="room-list">
            {rooms.map((r) => (
              <li key={r.id}>
                <button onClick={() => onOpen(r.id)}>
                  <span><strong>{r.title}</strong><small>{rangeLabel(r.start_date, r.end_date)}</small></span>
                  <ChevronRight size={18} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
          {!backend.demo && !account.email && (
            <p className="guest">지금은 이 브라우저에만 연결돼 있어요. <button className="link-btn" onClick={account.open}>계정 만들기</button></p>
          )}
        </section>
      )}
      </div>
    </main>
  )
}

export function DemoNote() {
  return <p className="demo-note">데모 모드예요. 이 브라우저에만 저장되고 친구와 공유되지 않아요. SETUP.md 를 따라 Supabase 키를 넣으면 공유가 시작돼요.</p>
}

export function DateRange({ start, end, onChange }: { start: string; end: string; onChange: (start: string, end: string) => void }) {
  const last = start ? new Date(new Date(`${start}T00:00:00Z`).getTime() + 59 * 86400000).toISOString().slice(0, 10) : undefined
  const days = start && end ? dayCount(start, end) : 0
  return (
    <div className="dates">
      <label>출발일<input type="date" value={start} required onChange={(e) => {
        const s = e.target.value
        onChange(s, s && end < s ? s : end)
      }} /></label>
      <label><span>도착일{days > 0 && <em>{days}일</em>}</span><input type="date" value={end} min={start} max={last} required onChange={(e) => onChange(start, e.target.value)} /></label>
    </div>
  )
}
