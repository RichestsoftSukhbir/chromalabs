'use client';

import { useState, type FormEvent } from 'react';
import { ArrowRight, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Mode = 'signin' | 'signup' | 'verify' | 'forgot' | 'reset';
const actions: Record<Mode, string> = { signin: 'Sign in', signup: 'Create account', verify: 'Verify email', forgot: 'Send reset code', reset: 'Set new password' };

export function AccountForm({ failed, start = 'signin', methods }: {
  failed: boolean;
  start?: 'signin' | 'signup';
  methods: ('google' | 'github' | 'email')[];
}) {
  const [mode, setMode] = useState<Mode>(start);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState(failed ? 'The sign-in could not be completed. Try again.' : '');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  function select(next: Mode) {
    setMode(next); setPassword(''); setCode(''); setError(''); setNotice('');
  }

  async function send(action: string, data: Record<string, string>) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch(`/api/auth/${action}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      });
      const result = await response.json();
      if (!response.ok) { setError(result.error || 'The request failed. Try again.'); return; }
      if (result.url || result.next === 'account') { window.location.assign(result.url || '/account'); return; }
      if (result.next === 'verify' || result.next === 'reset') select(result.next);
      setNotice(result.notice || '');
    } catch { setError('Unable to reach sign-in right now. Try again.'); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(mode, { email, password, code });
  }

  const showEmail = methods.includes('email');

  return (
    <div className="account-form">
      <h2>{actions[mode]}</h2>
      {(mode === 'signin' || mode === 'signup') && methods.some((method) => method !== 'email') && <div className="account-providers">
        {methods.includes('google') && <Button type="button" variant="outline" disabled={busy} onClick={() => void send('oauth', { provider: 'google' })}>Continue with Google</Button>}
        {methods.includes('github') && <Button type="button" variant="outline" disabled={busy} onClick={() => void send('oauth', { provider: 'github' })}>Continue with GitHub</Button>}
      </div>}
      {showEmail ? <>
      <form onSubmit={submit} noValidate className="app-modal-form">
        <label className="app-modal-field">Email address
          <input className="app-text-input" type="email" inputMode="email" autoComplete="email" maxLength={254}
            value={email} onChange={(event) => setEmail(event.currentTarget.value)} />
        </label>
        {(mode === 'verify' || mode === 'reset') && <label className="app-modal-field">{mode === 'verify' ? 'Verification code' : 'Reset code'}
          <input className="app-text-input" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={8}
            value={code} onChange={(event) => setCode(event.currentTarget.value.replace(/[^0-9]/g, ''))} />
        </label>}
        {(mode === 'signin' || mode === 'signup' || mode === 'reset') && <label className="app-modal-field">{mode === 'reset' ? 'New password' : 'Password'}
          <input className="app-text-input" type="password" maxLength={128} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            value={password} onChange={(event) => setPassword(event.currentTarget.value)} />
          {mode !== 'signin' && <span className="text-xs text-fg-3">At least eight characters.</span>}
        </label>}
        {error && <p role="alert" className="app-field-error">{error}</p>}
        {notice && <p role="status" className="text-sm text-fg-2">{notice}</p>}
        <Button type="submit" className="site-cta justify-self-start" disabled={busy}>{busy ? 'Please wait…' : actions[mode]} <ArrowRight /></Button>
      </form>
      <div className="account-secondary">
        {mode === 'signin' ? <>
          <Button type="button" variant="outline" disabled={busy} onClick={() => select('signup')}>Create an account</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={() => select('forgot')}>Forgot password?</Button>
        </> : <Button type="button" variant="outline" disabled={busy} onClick={() => select('signin')}>Back to sign in</Button>}
        {(mode === 'signin' || mode === 'signup') && <Button type="button" variant="ghost" disabled={busy} onClick={() => select('verify')}>I have a verification code</Button>}
        {mode === 'verify' && <Button type="button" variant="ghost" disabled={busy} onClick={() => void send('resend', { email })}><Mail size={15} />Resend code</Button>}
        {mode === 'reset' && <Button type="button" variant="ghost" disabled={busy} onClick={() => void send('forgot', { email })}>Send another code</Button>}
      </div>
      </> : error && <p role="alert" className="app-field-error">{error}</p>}
    </div>
  );
}
