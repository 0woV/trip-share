import { useCallback, useEffect, useState } from 'react'
import { AccountDialog, type AccountInfo } from './components/Account'
import { Home } from './components/Home'
import { RoomView } from './components/Room'
import { Overlays } from './components/ui'
import { backend } from './lib/backend'

const read = () => {
  const q = new URLSearchParams(location.search)
  return { room: q.get('room'), join: q.get('join') }
}

export function App() {
  const [uid, setUid] = useState<string | null>(null)
  const [email, setEmail] = useState<string | null>(null)
  const [accountOpen, setAccountOpen] = useState(false)
  const [error, setError] = useState('')
  const [route, setRoute] = useState(read)

  const start = useCallback(async () => {
    setError('')
    try {
      const id = await backend.init()
      setEmail(await backend.email())
      setUid(id)
    } catch (e) { setError((e as Error).message) }
  }, [])
  useEffect(() => { void start() }, [start])
  useEffect(() => {
    const onPop = () => setRoute(read())
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  const go = useCallback((room: string | null, replace = false) => {
    history[replace ? 'replaceState' : 'pushState'](null, '', room ? `?room=${room}` : location.pathname)
    setRoute(read())
  }, [])

  const account: AccountInfo = { email, uid: uid ?? '', open: () => setAccountOpen(true), refresh: start }

  return (
    <>
      {error ? (
        <div className="center"><p>{error}</p><button className="btn primary" onClick={start}>다시 시도</button></div>
      ) : !uid ? (
        <div className="center"><p>불러오는 중</p></div>
      ) : route.room ? (
        <RoomView key={`${uid}${route.room}`} account={account} roomId={route.room} uid={uid} onExit={() => go(null)} />
      ) : (
        <Home key={route.join} account={account} invite={route.join} onOpen={(id) => go(id, Boolean(route.join))} />
      )}
      {accountOpen && <AccountDialog email={email} onClose={() => setAccountOpen(false)} onChange={start} />}
      <Overlays />
    </>
  )
}
