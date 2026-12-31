import { useCallback, useEffect, useState } from 'react'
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
  const [error, setError] = useState('')
  const [route, setRoute] = useState(read)

  const start = useCallback(() => {
    setError('')
    backend.init().then(setUid, (e: Error) => setError(e.message))
  }, [])
  useEffect(start, [start])
  useEffect(() => {
    const onPop = () => setRoute(read())
    addEventListener('popstate', onPop)
    return () => removeEventListener('popstate', onPop)
  }, [])

  const go = useCallback((room: string | null, replace = false) => {
    history[replace ? 'replaceState' : 'pushState'](null, '', room ? `?room=${room}` : location.pathname)
    setRoute(read())
  }, [])

  return (
    <>
      {error ? (
        <div className="center"><p>{error}</p><button className="btn primary" onClick={start}>다시 시도</button></div>
      ) : !uid ? (
        <div className="center"><p>불러오는 중</p></div>
      ) : route.room ? (
        <RoomView key={route.room} roomId={route.room} uid={uid} onExit={() => go(null)} />
      ) : (
        <Home key={route.join} invite={route.join} onOpen={(id) => go(id, Boolean(route.join))} />
      )}
      <Overlays />
    </>
  )
}
