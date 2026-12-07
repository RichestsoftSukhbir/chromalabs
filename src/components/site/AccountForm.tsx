'use client';

import { useState, type FormEvent } from 'react';
import { ArrowRight, GalleryVerticalEnd, Mail, ShieldCheck, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Mode = 'signin' | 'signup' | 'verify' | 'forgot' | 'reset' | 'new-password';
const actions: Record<Mode, string> = {
  signin: 'Sign in',
  signup: 'Create account',
  verify: 'Verify email',
  forgot: 'Send reset email',
  reset: 'Set new password',
  'new-password': 'Set new password',
};

export function AccountForm({ failed, start = 'signin', methods }: {
  failed?: boolean;
  start?: 'signin' | 'signup' | 'new-password';
  methods: ('google' | 'github' | 'email')[];
}) {
  const [mode, setMode] = useState<Mode>(start);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState(failed ? 'This sign-in or email link could not be completed. Try again from this browser.' : '');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const showEmail = methods.includes('email');
  const entryMode = mode === 'signin' || mode === 'signup';
  const social = entryMode && methods.some((method) => method !== 'email');
  const usesCode = mode === 'verify' || mode === 'reset';
  const newPassword = mode === 'signup' || mode === 'reset' || mode === 'new-password';

  function select(next: Mode) {
    setMode(next);
    setPassword('');
    setConfirmation('');
    setCode('');
    setError('');
    setNotice('');
  }

  async function send(action: string, data: Record<string, string>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(`/api/auth/${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      const result = await response.json();
      if (!response.ok) { setError(result.error || 'The request failed. Try again.'); return; }
      if (result.url || result.next === 'account') {
        window.location.assign(result.url || '/account');
        return;
      }
      if (result.next === 'verify' || result.next === 'reset') select(result.next);
      setNotice(result.notice || '');
    } catch { setError('Unable to reach sign-in right now. Try again.'); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword && password !== confirmation) {
      setError('The passwords do not match.');
      return;
    }
    void send(mode, { email, password, code });
  }

  return (
    <section className="account-form account-form-auth" aria-label="Account access" aria-busy={busy}>
      <div className="account-form-kicker"><span><Sparkles size={14} /> ChromaLab identity</span><span className="mono">LOCAL-FIRST</span></div>
      <div className="account-form-intro">
        <div className="account-form-mark"><GalleryVerticalEnd size={22} /></div>
        <div><h2>{entryMode && showEmail ? (mode === 'signup' ? 'Build your personal darkroom' : 'Welcome back to ChromaLab') : actions[mode]}</h2><p>{mode === 'signup' ? 'Save your Pro access and keep your learning journey connected.' : 'Continue editing, learning, and managing your ChromaLab plan.'}</p></div>
      </div>
      {entryMode && showEmail && (
        <div className="account-mode-switch" role="group" aria-label="Account action">
          <Button type="button" variant="ghost" aria-pressed={mode === 'signin'} disabled={busy} onClick={() => select('signin')}>Sign in</Button>
          <Button type="button" variant="ghost" aria-pressed={mode === 'signup'} disabled={busy} onClick={() => select('signup')}>Create account</Button>
        </div>
      )}
      {social && <div className="account-providers">
        {methods.includes('google') && <Button type="button" variant="outline" disabled={busy} onClick={() => void send('oauth', { provider: 'google' })}><span className="provider-icon">G</span>Continue with Google</Button>}
        {methods.includes('github') && <Button type="button" variant="outline" disabled={busy} onClick={() => void send('oauth', { provider: 'github' })}><span className="provider-icon">⌘</span>Continue with GitHub</Button>}
      </div>}
      {social && showEmail && <p className="account-email-divider">or use email</p>}
      {showEmail && <form onSubmit={submit} noValidate className="app-modal-form">
        {mode !== 'new-password' && <label className="app-modal-field">Email address
          <input className="app-text-input" name="email" type="email" inputMode="email" autoComplete={entryMode ? 'username' : 'email'} maxLength={254} required
            value={email} onChange={(event) => setEmail(event.currentTarget.value)} />
        </label>}
        {usesCode && <label className="app-modal-field">{mode === 'verify' ? 'Verification code' : 'Reset code'}
          <input className="app-text-input" name="code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required
            value={code} onChange={(event) => setCode(event.currentTarget.value.replace(/[^0-9]/g, ''))} />
        </label>}
        {(mode === 'signin' || newPassword) && <label className="app-modal-field">{mode === 'reset' || mode === 'new-password' ? 'New password' : 'Password'}
          <input key={mode} className="app-text-input" name="password" type="password" maxLength={128} autoComplete={newPassword ? 'new-password' : 'current-password'} required
            value={password} onChange={(event) => setPassword(event.currentTarget.value)} />
          {newPassword && <span className="text-xs text-fg-3">Use at least eight characters.</span>}
        </label>}
        {newPassword && <label className="app-modal-field">Confirm password
          <input className="app-text-input" name="confirm-password" type="password" maxLength={128} autoComplete="new-password" required
            value={confirmation} onChange={(event) => setConfirmation(event.currentTarget.value)} />
        </label>}
        {error && <p role="alert" className="app-field-error">{error}</p>}
        {notice && <p role="status" className="text-sm text-fg-2">{notice}</p>}
        <Button type="submit" className="site-cta justify-self-start" disabled={busy}>{busy ? 'Please wait…' : actions[mode]} <ArrowRight /></Button>
      </form>}
      {!showEmail && error && <p role="alert" className="app-field-error">{error}</p>}
      {showEmail && mode !== 'new-password' && <div className="account-secondary">
        {mode === 'signin' && <Button type="button" variant="ghost" disabled={busy} onClick={() => select('forgot')}>Forgot password?</Button>}
        {!entryMode && <Button type="button" variant="outline" disabled={busy} onClick={() => select('signin')}>Back to sign in</Button>}
        {entryMode && <Button type="button" variant="ghost" disabled={busy} onClick={() => select('verify')}>I have a verification code</Button>}
        {mode === 'verify' && <Button type="button" variant="ghost" disabled={busy} onClick={() => void send('resend', { email })}><Mail size={15} />Resend verification email</Button>}
        {mode === 'reset' && <Button type="button" variant="ghost" disabled={busy} onClick={() => void send('forgot', { email })}>Send another reset email</Button>}
      </div>}
      <div className="account-trust"><ShieldCheck size={15} /><span>Your photos stay on this device. Account data is used for sign-in and billing access only.</span></div>
    </section>
  );
}
