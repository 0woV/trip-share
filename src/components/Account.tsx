import { useState } from 'react'
import { backend } from '../lib/backend'
import { movePrivate } from '../lib/privateFiles'
import { confirm, Dialog, Form, text, toast, toastError } from './ui'

export interface AccountInfo {
  /** 로그인한 이메일. 가입하지 않고 쓰는 중이면 null */
  email: string | null
  uid: string
  open: () => void
  /** 가입하거나 로그인한 뒤 앱에 알립니다. */
  refresh: () => Promise<void>
}

/** 폼에 적은 내용으로 가입하거나 로그인합니다. */
export async function submitAccount(d: FormData, mode: 'up' | 'in') {
  const mail = text(d, 'email'), password = String(d.get('password') ?? '')
  if (mode === 'up' && password !== String(d.get('again') ?? '')) throw new Error('비밀번호가 서로 달라요. 다시 확인해 주세요.')
  if (mode === 'up') return backend.signUp(mail, password)
  const before = await backend.init(), guest = !await backend.email()
  await backend.signIn(mail, password)
  const after = await backend.init()
  // '나만 보기' 파일을 못 옮겨도 로그인은 끝났으므로 알리기만 합니다.
  if (guest && before !== after) await movePrivate(before, after).catch(() => toast('로그인했지만 나만 보기 파일은 옮기지 못했어요.'))
}

export function AccountFields({ mode }: { mode: 'up' | 'in' }) {
  const up = mode === 'up'
  return (
    <>
      <label>이메일<input name="email" type="email" required maxLength={200} autoComplete="email" inputMode="email" /></label>
      <label>비밀번호<input name="password" type="password" required minLength={up ? 8 : undefined} maxLength={72} autoComplete={up ? 'new-password' : 'current-password'} placeholder={up ? '8자 이상' : ''} /></label>
      {up && <label>비밀번호 확인<input name="again" type="password" required maxLength={72} autoComplete="new-password" /></label>}
    </>
  )
}

export function AccountDialog({ email, onClose, onChange }: { email: string | null; onClose: () => void; onChange: () => Promise<void> }) {
  const [mode, setMode] = useState<'up' | 'in'>('up')

  if (email) {
    return (
      <Dialog title="내 계정" onClose={onClose}>
        <p className="account-email">{email}</p>
        <p className="hint">다른 휴대폰이나 컴퓨터에서도 이 이메일로 로그인하면 내 여행이 모두 보여요.</p>
        <button className="btn" onClick={async () => {
          if (!await confirm('로그아웃할까요? 여행은 계정에 그대로 남아 있어요.', '로그아웃')) return
          try { await backend.signOut(); await onChange(); onClose() } catch (e) { toastError(e) }
        }}>로그아웃</button>
      </Dialog>
    )
  }

  const up = mode === 'up'
  return (
    <Dialog title="계정" onClose={onClose}>
      <div className="segment" role="group" aria-label="계정">
        <button aria-pressed={up} onClick={() => setMode('up')}>회원가입</button>
        <button aria-pressed={!up} onClick={() => setMode('in')}>로그인</button>
      </div>
      <Form key={mode} onSubmit={async (d) => {
        await submitAccount(d, mode)
        await onChange()
        toast(up ? '가입했어요. 이제 어디서든 로그인하면 내 여행이 보여요.' : '로그인했어요.')
        onClose()
      }}>
        <AccountFields mode={mode} />
        <button className="btn primary big">{up ? '가입하기' : '로그인'}</button>
      </Form>
      <p className="hint">{up
        ? '지금 이 브라우저에 있는 여행은 그대로 내 계정에 담겨요. 비밀번호를 잊으면 앱에서 되찾을 수 없으니 꼭 기억해 두세요.'
        : '지금 이 브라우저에 있는 여행도 로그인한 계정으로 함께 옮겨요.'}</p>
    </Dialog>
  )
}
