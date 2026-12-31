import { Pencil, Pin, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { backend } from '../lib/backend'
import type { Memo } from '../lib/types'
import type { RoomProps } from './Room'
import { confirm, Form, text } from './ui'

/** 메모 속 주소를 눌러서 열 수 있게 합니다. */
function Linked({ body }: { body: string }) {
  return <p className="memo-body">{body.split(/(https?:\/\/[^\s]+)/g).map((part, i) =>
    i % 2 ? <a key={i} href={part} target="_blank" rel="noreferrer">{part}</a> : part)}</p>
}

const when = (iso: string) => new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export function Memos({ data, me, act }: RoomProps) {
  const roomId = data.room.id
  const [version, setVersion] = useState(0)
  return (
    <section className="panel">
      <Form key={version} className="memo-new" onSubmit={async (d) => {
        const body = text(d, 'body')
        if (body && await act(() => backend.addMemo(roomId, body, me))) setVersion((v) => v + 1)
      }}>
        <textarea name="body" rows={3} maxLength={4000} required aria-label="새 메모" placeholder="숙소 비밀번호, 준비물, 모임 시간처럼 다 같이 봐야 할 내용" />
        <button className="btn primary">메모 남기기</button>
      </Form>
      {data.memos.length === 0 && <p className="empty">아직 메모가 없어요. 첫 메모를 남겨 보세요.</p>}
      <ul className="memo-list">{data.memos.map((m) => <MemoCard key={m.id} memo={m} me={me} act={act} />)}</ul>
    </section>
  )
}

function MemoCard({ memo, me, act }: { memo: Memo; me: string; act: RoomProps['act'] }) {
  const [editing, setEditing] = useState(false)
  if (editing) {
    return (
      <li className="memo">
        <Form onSubmit={async (d) => {
          const body = text(d, 'body')
          if (body && await act(() => backend.updateMemo(memo.room_id, memo.id, { body, author: me }))) setEditing(false)
        }}>
          <textarea name="body" rows={5} maxLength={4000} defaultValue={memo.body} required autoFocus aria-label="메모 수정" />
          <div className="row end">
            <button type="button" className="btn" onClick={() => setEditing(false)}>취소</button>
            <button className="btn primary">저장</button>
          </div>
        </Form>
      </li>
    )
  }
  return (
    <li className="memo" data-pinned={memo.pinned}>
      <Linked body={memo.body} />
      <footer>
        <small>{memo.pinned && '고정됨 · '}{memo.author} · {when(memo.updated_at)}</small>
        <button className="icon-btn" aria-pressed={memo.pinned} aria-label={memo.pinned ? '고정 해제' : '맨 위에 고정'}
          onClick={() => act(() => backend.updateMemo(memo.room_id, memo.id, { pinned: !memo.pinned }))}><Pin size={17} /></button>
        <button className="icon-btn" aria-label="메모 수정" onClick={() => setEditing(true)}><Pencil size={17} /></button>
        <button className="icon-btn" aria-label="메모 삭제" onClick={async () => {
          if (await confirm('이 메모를 삭제할까요? 모두에게서 사라져요.', '삭제', true)) void act(() => backend.deleteMemo(memo.room_id, memo.id))
        }}><Trash2 size={17} /></button>
      </footer>
    </li>
  )
}
