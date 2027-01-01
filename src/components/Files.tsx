import { ArrowLeft, FileText, Folder as FolderIcon, FolderPlus, Image, Lock, MoreHorizontal, Search, Upload } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { backend } from '../lib/backend'
import { addPrivate, deletePrivate, isPrivate, listPrivate, PRIVATE, renamePrivate } from '../lib/privateFiles'
import type { Folder, TripFile } from '../lib/types'
import type { RoomProps } from './Room'
import { confirm, Dialog, Form, text, toast, toastError } from './ui'

const FileViewer = lazy(() => import('./FileViewer'))
const MAX = 20 * 1024 * 1024
const TYPES: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
const typeOf = (f: File) => TYPES[f.name.split('.').pop()?.toLowerCase() ?? ''] ?? (Object.values(TYPES).includes(f.type) ? f.type : null)
const sizeLabel = (n: number) => n < 1048576 ? `${Math.max(1, Math.round(n / 1024))}KB` : `${(n / 1048576).toFixed(1)}MB`

export function Files({ data, me, act }: RoomProps) {
  const roomId = data.room.id
  const [folderId, setFolderId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<TripFile | null>(null)
  const [editFile, setEditFile] = useState<TripFile | null>(null)
  const [editFolder, setEditFolder] = useState<Folder | 'new' | null>(null)
  const [busy, setBusy] = useState('')
  // '나만 보기' 파일은 서버에 없으므로 따로 읽습니다. null이면 읽지 못한 상태입니다.
  const [mine, setMine] = useState<TripFile[] | null>([])
  const loadMine = () => listPrivate().then(setMine, () => setMine(null))
  useEffect(() => { void loadMine() }, [])
  const secret = folderId === PRIVATE
  const input = useRef<HTMLInputElement>(null)

  const folder = data.folders.find((f) => f.id === folderId) ?? null
  const q = query.trim().toLowerCase()
  const files = q
    ? [...(mine ?? []), ...data.files].filter((f) => f.name.toLowerCase().includes(q))
    : secret ? mine ?? []
    : data.files.filter((f) => f.folder_id === (folder?.id ?? null))

  const upload = async (list: File[]) => {
    const good = list.flatMap((file) => {
      const mime = typeOf(file)
      return mime && file.size <= MAX ? [{ file, mime }] : []
    })
    if (good.length < list.length) toast('PDF, JPG, PNG, WEBP 파일을 20MB까지 올릴 수 있어요. 맞지 않는 파일은 뺐어요.')
    let done = 0
    try {
      for (const { file, mime } of good) {
        setBusy(`${secret ? '저장' : '올리는'} 중 ${++done}/${good.length}`)
        if (secret) await addPrivate(file, mime)
        else await backend.uploadFile(roomId, folder?.id ?? null, file, mime, me)
      }
    } catch (e) { toastError(e) }
    setBusy('')
    if (secret) await loadMine()
    else if (good.length) await act(async () => {})
  }

  return (
    <section className="panel">
      <label className="search"><Search size={17} aria-hidden /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="파일 이름으로 찾기" aria-label="파일 이름으로 찾기" /></label>

      <div className="row files-bar">
        {secret && !q ? (
          <>
            <button className="icon-btn" aria-label="폴더 목록으로" onClick={() => setFolderId(null)}><ArrowLeft size={20} /></button>
            <h2 className="grow">나만 보기</h2>
          </>
        ) : folder && !q ? (
          <>
            <button className="icon-btn" aria-label="폴더 목록으로" onClick={() => setFolderId(null)}><ArrowLeft size={20} /></button>
            <h2 className="grow">{folder.name}</h2>
            <button className="icon-btn" aria-label="폴더 이름 변경 또는 삭제" onClick={() => setEditFolder(folder)}><MoreHorizontal size={20} /></button>
          </>
        ) : (
          <>
            <h2 className="grow">{q ? '검색 결과' : '공유 폴더'}</h2>
            {!q && <button className="btn small" onClick={() => setEditFolder('new')}><FolderPlus size={16} />새 폴더</button>}
          </>
        )}
        {!q && <button className="btn small primary" disabled={Boolean(busy)} onClick={() => input.current?.click()}><Upload size={16} />{busy || (secret ? '이 기기에 저장' : '파일 올리기')}</button>}
        <input ref={input} type="file" hidden multiple accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => {
          const list = [...(e.target.files ?? [])]
          e.target.value = ''
          void upload(list)
        }} />
      </div>

      {secret && !q && <p className="hint">서버에 올리지 않고 이 기기의 이 브라우저에만 저장해요. 친구에게는 안 보이고, 내 모든 여행에서 보여요. 방문 기록을 지우거나 오래 안 들어오면 사라질 수 있으니 원본은 꼭 따로 보관하세요.</p>}

      {!folder && !secret && !q && (
        <ul className="folders">
          <li><button onClick={() => setFolderId(PRIVATE)}>
            <Lock size={22} aria-hidden /><strong>나만 보기</strong><small>{mine ? `${mine.length}개 · ` : ''}이 기기에만</small>
          </button></li>
          {data.folders.map((f) => (
            <li key={f.id}><button onClick={() => setFolderId(f.id)}>
              <FolderIcon size={22} aria-hidden /><strong>{f.name}</strong><small>{data.files.filter((x) => x.folder_id === f.id).length}개</small>
            </button></li>
          ))}
        </ul>
      )}

      {files.length > 0 && (
        <ul className="files">
          {!folder && !secret && !q && <li className="files-label">폴더에 넣지 않은 파일</li>}
          {files.map((f) => (
            <li key={f.id}>
              <button className="file" onClick={() => setOpen(f)}>
                {f.mime === 'application/pdf' ? <FileText size={22} aria-hidden /> : <Image size={22} aria-hidden />}
                <span><strong>{f.name}</strong><small>{q && `${isPrivate(f) ? '나만 보기' : data.folders.find((x) => x.id === f.folder_id)?.name ?? '미분류'} · `}{sizeLabel(f.size)}{f.uploader && ` · ${f.uploader}`}</small></span>
              </button>
              <button className="icon-btn" aria-label={`${f.name} 관리`} onClick={() => setEditFile(f)}><MoreHorizontal size={20} /></button>
            </li>
          ))}
        </ul>
      )}
      {files.length === 0 && (q || folder || secret || data.folders.length === 0) && (
        <p className="empty">{q ? '이름이 맞는 파일이 없어요.' : secret ? (mine ? '아직 저장한 파일이 없어요.' : '이 기기에 저장한 파일을 읽지 못했어요. 시크릿 창이라면 일반 창에서 열어 보세요.') : folder ? '빈 폴더예요. 항공권이나 입장권을 올려 두세요.' : '폴더를 만들고 티켓과 항공권을 모아 두세요.'}</p>
      )}

      {editFolder && (
        <Dialog title={editFolder === 'new' ? '새 폴더' : '폴더 관리'} onClose={() => setEditFolder(null)}>
          <Form onSubmit={async (d) => {
            const name = text(d, 'name')
            if (!name) return
            if (await act(() => editFolder === 'new' ? backend.addFolder(roomId, name) : backend.renameFolder(roomId, editFolder.id, name))) setEditFolder(null)
          }}>
            <label>폴더 이름<input name="name" required maxLength={40} data-focus autoComplete="off" defaultValue={editFolder === 'new' ? '' : editFolder.name} placeholder="예: 항공권" /></label>
            <button className="btn primary big">{editFolder === 'new' ? '만들기' : '저장'}</button>
          </Form>
          {editFolder !== 'new' && <button className="btn danger-text" onClick={async () => {
            if (!await confirm(`'${editFolder.name}' 폴더를 삭제할까요? 안에 있던 파일은 지워지지 않고 폴더 밖으로 나와요.`, '폴더 삭제', true)) return
            if (await act(() => backend.deleteFolder(roomId, editFolder.id))) { setEditFolder(null); setFolderId(null) }
          }}>폴더 삭제</button>}
        </Dialog>
      )}

      {editFile && (
        <Dialog title="파일 관리" onClose={() => setEditFile(null)}>
          <Form onSubmit={async (d) => {
            const name = text(d, 'name')
            if (!name) return
            if (isPrivate(editFile)) {
              await renamePrivate(editFile.id, name)
              await loadMine()
              setEditFile(null)
            } else if (await act(() => backend.updateFile(roomId, editFile.id, { name, folder_id: text(d, 'folder') || null }))) setEditFile(null)
          }}>
            <label>파일 이름<input name="name" required maxLength={200} defaultValue={editFile.name} /></label>
            {!isPrivate(editFile) && <label>폴더<select name="folder" defaultValue={editFile.folder_id ?? ''}>
              <option value="">폴더 없음</option>
              {data.folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select></label>}
            <button className="btn primary big">저장</button>
          </Form>
          <button className="btn danger-text" onClick={async () => {
            if (isPrivate(editFile)) {
              if (!await confirm(`'${editFile.name}' 파일을 이 기기에서 삭제할까요? 되돌릴 수 없어요.`, '파일 삭제', true)) return
              try { await deletePrivate(editFile.id); setEditFile(null) } catch (e) { toastError(e) }
              await loadMine()
              return
            }
            if (!await confirm(`'${editFile.name}' 파일을 삭제할까요? 모두에게서 사라지고 되돌릴 수 없어요.`, '파일 삭제', true)) return
            if (await act(() => backend.deleteFile(editFile))) setEditFile(null)
          }}>파일 삭제</button>
        </Dialog>
      )}

      {open && <Suspense fallback={null}><FileViewer file={open} onClose={() => setOpen(null)} /></Suspense>}
    </section>
  )
}
