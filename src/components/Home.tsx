import { ChevronRight } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { backend } from '../lib/backend'
import { dayCount, rangeLabel, today } from '../lib/dates'
import type { Room } from '../lib/types'
import { AccountFields, submitAccount, type AccountInfo } from './Account'
import { Scene } from './Scene'
import { Form, text, toastError } from './ui'

const NICK = 'trip-nickname'
const plainCode = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '')

export function Home({ invite, account, onOpen }: { account: AccountInfo; invite: string | null; onOpen: (roomId: string) => void }) {
  const [rooms, setRooms] = useState<Room[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [mode, setMode] = useState<'create' | 'join'>(invite ? 'join' : 'create')
  const [start, setStart] = useState(today(14))
  const [end, setEnd] = useState(today(16))
  const nick = localStorage.getItem(NICK) ?? ''

  const load = () => {
    setFailed(false)
    backend.myRooms().then((list) => {
      const joined = invite && list.find((r) => r.code === plainCode(invite))
      if (joined) onOpen(joined.id)
      else setRooms(list)
    }, (e) => { toastError(e); setFailed(true) })
  }
  // 처음 열 때와 계정이 바뀔 때만 확인합니다.
  // eslint-disable-next-line
  useEffect(load, [account.uid])

  const nickname = (
    <label>내 이름<input name="nick" defaultValue={nick} required maxLength={20} placeholder="친구들에게 보일 이름" autoComplete="nickname" /></label>
  )

  const mine = failed ? (
    <div className="rooms-wait"><p>내 여행을 불러오지 못했어요. 여행은 그대로 있어요.</p><button className="btn small" onClick={load}>다시 시도</button></div>
  ) : !rooms ? (
    !invite && <p className="rooms-wait" role="status">내 여행을 불러오는 중</p>
  ) : rooms.length > 0 && (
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

      {!invite && mine}
      {/* 목록을 받기 전에 만들기 화면만 보이면 여행이 사라진 것처럼 보여서 기다립니다. */}
      {(invite || rooms || failed) && <section className="start">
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
          <JoinForm invite={invite} account={account} nickname={nickname} onOpen={onOpen} />
        )}
      </section>}
      {invite && mine}
      </div>
    </main>
  )
}

/** 가입하거나 로그인하면서 바로 방에 들어갑니다. 이미 로그인했으면 이름만 묻습니다. */
function JoinForm({ invite, account, nickname, onOpen }: { invite: string | null; account: AccountInfo; nickname: ReactNode; onOpen: (roomId: string) => void }) {
  const [mode, setMode] = useState<'up' | 'in' | 'guest'>('up')
  const ask = !backend.demo && !account.email
  return (
    <Form onSubmit={async (d) => {
      const code = text(d, 'code'), nick = text(d, 'nick')
      localStorage.setItem(NICK, nick)
      if (ask && mode !== 'guest') {
        await submitAccount(d, mode)
        // 방에 들어가지 못해도 로그인은 된 상태이므로 화면에 먼저 알립니다.
        await account.refresh()
      }
      // 계정으로 이미 들어가 있던 방이면 예전 이름을 그대로 둡니다.
      const joined = (await backend.myRooms()).find((r) => r.code === plainCode(code))
      onOpen((joined ?? await backend.joinRoom(code, nick)).id)
    }}>
      <label>초대코드<input name="code" className="code-input" defaultValue={invite ?? ''} required maxLength={12} placeholder="8자리 코드" autoCapitalize="characters" autoComplete="off" /></label>
      {nickname}
      {ask && (
        <div className="segment" role="group" aria-label="들어가는 방법">
          <button type="button" aria-pressed={mode === 'up'} onClick={() => setMode('up')}>회원가입</button>
          <button type="button" aria-pressed={mode === 'in'} onClick={() => setMode('in')}>로그인</button>
          <button type="button" aria-pressed={mode === 'guest'} onClick={() => setMode('guest')}>가입 없이</button>
        </div>
      )}
      {ask && mode !== 'guest' && <AccountFields key={mode} mode={mode} />}
      {ask && mode === 'guest' && <p className="hint">이 브라우저에서만 여행이 보여요. 나중에 계정을 만들면 그대로 옮겨져요.</p>}
      {account.email && <p className="hint">{account.email} 계정으로 들어가요.</p>}
      <button className="btn primary big">{!ask || mode === 'guest' ? '들어가기' : mode === 'up' ? '가입하고 들어가기' : '로그인하고 들어가기'}</button>
    </Form>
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
