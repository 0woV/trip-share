import { createReadStream, existsSync } from 'node:fs'
import { readdir, readFile, rm } from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * PDF 뷰어가 한글·일본어 글꼴과 특수 이미지를 표시할 때 쓰는 파일을 /pdfjs/ 로 제공합니다.
 * public 폴더에 복사하지 않는 이유: Windows에서 한글 경로의 폴더를 복사하면 Node가 종료되는 문제가 있습니다.
 */
function pdfAssets(): Plugin {
  const dirs = ['cmaps', 'standard_fonts', 'wasm']
  const root = 'node_modules/pdfjs-dist'
  return {
    name: 'pdf-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const m = req.url?.match(/^\/pdfjs\/([a-z_]+)\/([\w.-]+)$/)
        const file = m && dirs.includes(m[1]) ? `${root}/${m[1]}/${m[2]}` : ''
        if (!file || !existsSync(file)) return next()
        if (file.endsWith('.wasm')) res.setHeader('Content-Type', 'application/wasm')
        createReadStream(file).pipe(res)
      })
    },
    async generateBundle() {
      for (const dir of dirs) {
        for (const f of await readdir(`${root}/${dir}`, { withFileTypes: true })) {
          if (f.isFile()) this.emitFile({ type: 'asset', fileName: `pdfjs/${dir}/${f.name}`, source: await readFile(`${root}/${dir}/${f.name}`) })
        }
      }
    },
  }
}

/** Vite 기본 정리 기능도 한글 경로에서 Node를 종료시켜, 비동기 삭제로 대신합니다. */
function cleanDist(): Plugin {
  return { name: 'clean-dist', apply: 'build', buildStart: () => rm('dist', { recursive: true, force: true }) }
}

export default defineConfig({
  // GitHub Pages 는 /저장소이름/ 아래에 사이트를 띄웁니다. 배포할 때만 값이 들어옵니다.
  base: process.env.BASE_PATH || '/',
  plugins: [react(), pdfAssets(), cleanDist()],
  server: { port: 5173 },
  // 아이콘은 작아도 파일로 내보냅니다. 그림이 바뀌면 파일 이름도 바뀌어 브라우저가 새 그림을 받습니다.
  build: { emptyOutDir: false, assetsInlineLimit: (file) => file.endsWith('cat.png') ? false : undefined, chunkSizeWarningLimit: 600 },
})
