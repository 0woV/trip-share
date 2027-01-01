import { ExternalLink } from 'lucide-react'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { useEffect, useRef, useState } from 'react'
import { backend } from '../lib/backend'
import { isPrivate, privateUrl } from '../lib/privateFiles'
import type { TripFile } from '../lib/types'
import { Dialog } from './ui'

GlobalWorkerOptions.workerSrc = workerUrl
const MAX_PAGES = 30

export default function FileViewer({ file, onClose }: { file: TripFile; onClose: () => void }) {
  const [url, setUrl] = useState('')
  const [status, setStatus] = useState('여는 중')
  const pages = useRef<HTMLDivElement>(null)
  const isPdf = file.mime === 'application/pdf'

  useEffect(() => {
    let live = true
    let local = ''
    const get = isPrivate(file) ? privateUrl(file).then((u) => {
      if (live) local = u
      else URL.revokeObjectURL(u)
      return u
    }) : backend.fileUrl(file)
    get.then((u) => { if (live) setUrl(u) }, (e: Error) => { if (live) setStatus(e.message) })
    return () => { live = false; if (local) URL.revokeObjectURL(local) }
  }, [file])

  // 휴대폰 브라우저는 화면 안에 PDF를 띄우지 못하는 경우가 많아 직접 그립니다.
  useEffect(() => {
    if (!url || !isPdf) return
    let live = true
    const box = pages.current!
    const base = `${import.meta.env.BASE_URL}pdfjs/`
    const task = getDocument({
      url, cMapUrl: `${base}cmaps/`, standardFontDataUrl: `${base}standard_fonts/`, wasmUrl: `${base}wasm/`,
    })
    void (async () => {
      try {
        const pdf = await task.promise
        const count = Math.min(pdf.numPages, MAX_PAGES)
        for (let n = 1; n <= count && live; n++) {
          const page = await pdf.getPage(n)
          const raw = page.getViewport({ scale: 1 })
          const width = Math.min(box.clientWidth * Math.min(devicePixelRatio, 2), 1800)
          const viewport = page.getViewport({ scale: width / raw.width })
          const canvas = document.createElement('canvas')
          canvas.width = viewport.width
          canvas.height = viewport.height
          canvas.setAttribute('role', 'img')
          canvas.setAttribute('aria-label', `${file.name} ${n}쪽`)
          await page.render({ canvas, viewport }).promise
          if (!live) return
          box.append(canvas)
          setStatus('')
        }
        if (live && pdf.numPages > MAX_PAGES) setStatus(`${MAX_PAGES}쪽까지만 보여드려요. 전체는 원본 열기로 확인하세요.`)
      } catch (e) {
        if (live) setStatus((e as Error).name === 'PasswordException'
          ? '비밀번호가 걸린 PDF예요. 원본 열기로 확인해 주세요.' : '미리보기를 열지 못했어요. 원본 열기를 눌러 주세요.')
      }
    })()
    return () => { live = false; void task.destroy(); box.replaceChildren() }
  }, [url, isPdf, file.name])

  return (
    <Dialog title={file.name} onClose={onClose} full>
      <div className="viewer">
        {status && <p className="empty">{status}</p>}
        {isPdf ? <div ref={pages} className="pdf" /> : url && (
          <img src={url} alt={file.name} onLoad={() => setStatus('')} onError={() => setStatus('이미지를 열지 못했어요.')} />
        )}
      </div>
      {url && <a className="btn big" href={url} target="_blank" rel="noreferrer"><ExternalLink size={17} />원본 열기</a>}
    </Dialog>
  )
}
