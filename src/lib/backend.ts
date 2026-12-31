import { createDemoBackend } from './demoBackend'
import { createSupabaseBackend } from './supabaseBackend'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_KEY?.trim()

// 비밀 키는 모든 보안 규칙을 무시하므로 브라우저에 실리면 안 됩니다.
if (key?.startsWith('sb_secret_')) {
  throw new Error('VITE_SUPABASE_KEY 에 비밀 키(sb_secret_)가 들어 있어요. sb_publishable_ 로 시작하는 키로 바꿔 주세요.')
}

export const backend = url && key ? createSupabaseBackend(url, key) : createDemoBackend()
