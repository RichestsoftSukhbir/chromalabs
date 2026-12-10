'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Link2, LogIn, Users } from 'lucide-react';
import { AppModal } from '@/components/ui/AppModal';
import { toast } from '@/components/ui/Toast';
import { collabConfig, inviteLink, joinSession, leaveSession, refreshSnapshot, startSession, useCollab, type Peer } from '@/lib/compose/collab';
import { useCompose } from '@/lib/compose/store';

const NAME_KEY = 'chromalab.collab.name';
const savedName = () => { try { return localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } };
const rememberName = (n: string) => { try { localStorage.setItem(NAME_KEY, n); } catch { /* storage disabled */ } };
const initials = (n: string) => n.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';

function Avatar({ p, me }: { p: Peer; me?: boolean }) {
  return <span className="cl-avatar" style={{ background: p.color }} title={`${p.name}${me ? ' (you)' : ''}${p.signedIn ? '' : ' · guest'}`}>{initials(p.name)}</span>;
}

/** Header control: avatars of everyone in the session and the Share button. */
export function CollabBar() {
  const doc = useCompose((s) => s.doc);
  const { session, me, peers, status } = useCollab();
  const [open, setOpen] = useState(false);
  const list = Object.values(peers).sort((a, b) => a.joinedAt - b.joinedAt);
  // keep a recent snapshot for people who join later
  useEffect(() => {
    if (!session) return;
    const t = setInterval(() => {
      const first = [useCollab.getState().me, ...Object.values(useCollab.getState().peers)].filter(Boolean).sort((a, b) => a!.joinedAt - b!.joinedAt)[0];
      if (first?.id === useCollab.getState().me?.id) void refreshSnapshot();
    }, 30000);
    return () => clearInterval(t);
  }, [session]);
  if (!doc) return null;
  return <>
    {session && me && <div className="cl-stack" aria-label={`${list.length + 1} people in this document`}>
      <Avatar p={me} me />
      {list.slice(0, 4).map((p) => <Avatar key={p.id} p={p} />)}
      {list.length > 4 && <span className="cl-avatar cl-more">+{list.length - 4}</span>}
    </div>}
    <button type="button" className={`btn btn-sm cl-share ${session ? 'is-live' : 'btn-quiet'}`} onClick={() => setOpen(true)}>
      {status === 'live' ? <span className="cl-live-dot" aria-hidden="true" /> : <Users size={14} aria-hidden="true" />}
      <span className="hide-sm">{session ? 'Live' : 'Share'}</span>
    </button>
    {open && <ShareDialog onClose={() => setOpen(false)} />}
  </>;
}

function ShareDialog({ onClose }: { onClose: () => void }) {
  const { session, me, peers, status, config } = useCollab();
  const [name, setName] = useState(savedName);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => { void collabConfig().then((c) => { if (c.user && !savedName()) setName(c.user.name); }); }, []);

  async function start() {
    setBusy(true);
    try { rememberName(name); await startSession(name || config?.user?.name || 'Host'); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not start sharing.'); }
    finally { setBusy(false); }
  }
  async function copy() {
    if (!session) return;
    await navigator.clipboard.writeText(inviteLink(session)).catch(() => undefined);
    setCopied(true); setTimeout(() => setCopied(false), 1600);
  }

  return (
    <AppModal open onClose={onClose} heading={session ? 'Editing together' : 'Invite people to edit'} className="cx-dialog is-wide">
      <div className="app-modal-form cx-dialog-body">
        {!session ? <>
          <p>Everyone with the link can edit this document with you in real time. You will see who has joined and where they are pointing.</p>
          <p className="muted">Sharing uploads this document to ChromaLab so others can open it. Anyone with the link can view and edit it, so share it only with people you trust.</p>
          {config && !config.enabled && <p className="cx-warn" role="alert">Collaboration is not set up on this server yet.</p>}
          <label className="app-modal-field">Your name
            <input className="app-text-input" value={name} maxLength={40} placeholder={config?.user?.name ?? 'Your name'} onChange={(e) => setName(e.target.value)} />
          </label>
          <footer className="app-modal-actions cx-dialog-foot">
            <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={busy || (config ? !config.enabled : false)} onClick={() => void start()}>
              <Link2 size={15} />{busy || status === 'connecting' ? 'Creating link…' : 'Create invite link'}
            </button>
          </footer>
        </> : <>
          <div className="cl-link">
            <input className="app-text-input mono" readOnly value={inviteLink(session)} aria-label="Invite link" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="btn btn-primary" onClick={() => void copy()}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Copied' : 'Copy link'}</button>
          </div>
          <h3 className="cl-h">In this document</h3>
          <ul className="cl-people">
            {me && <li><Avatar p={me} me /><span>{me.name} (you)</span><span className="muted">{me.signedIn ? 'Signed in' : 'Guest'}</span></li>}
            {Object.values(peers).sort((a, b) => a.joinedAt - b.joinedAt).map((p) => (
              <li key={p.id}><Avatar p={p} /><span>{p.name}</span><span className="muted">{p.signedIn ? 'Signed in' : 'Guest'} · joined {new Date(p.joinedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></li>
            ))}
            {!Object.keys(peers).length && <li className="muted">Nobody else yet. Send the link to invite them.</li>}
          </ul>
          <footer className="app-modal-actions cx-dialog-foot">
            <button type="button" className="btn btn-quiet" onClick={() => { void leaveSession(); onClose(); }}>Stop sharing</button>
            <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
          </footer>
        </>}
      </div>
    </AppModal>
  );
}

/** Opens when the page was reached through an invite link. */
export function JoinGate() {
  const session = useCollab((s) => s.session);
  const [invite, setInvite] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [user, setUser] = useState<{ name: string } | null>(null);
  const [state, setState] = useState<'ask' | 'joining' | 'error'>('ask');
  const [error, setError] = useState('');
  const asked = useRef(false);

  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    const id = new URLSearchParams(location.search).get('collab');
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
    queueMicrotask(() => { setInvite(id); setName(savedName()); });
    void collabConfig().then((c) => { if (c.user) { setUser(c.user); setName((n) => n || c.user!.name); } });
    // after signing in in another tab, pick the account up when this tab is focused again
    const refresh = () => void collabConfig(true).then((c) => { if (c.user) { setUser(c.user); setName(c.user.name); } });
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  if (!invite || session) return null;
  async function join() {
    setState('joining'); setError('');
    try { rememberName(name); await joinSession(invite!, name || user?.name || 'Guest'); setInvite(null); }
    catch (e) { setState('error'); setError(e instanceof Error ? e.message : 'Could not join.'); }
  }
  return (
    <AppModal open onClose={() => setInvite(null)} heading="You're invited to edit together" className="cx-dialog">
      <form className="app-modal-form cx-dialog-body" onSubmit={(e) => { e.preventDefault(); void join(); }}>
        {user ? <p>You are signed in as <strong>{user.name}</strong>. Others in the document will see this name.</p>
          : <p>Choose the name others will see, or sign in to join with your account.</p>}
        <label className="app-modal-field">Name
          <input className="app-text-input" value={name} maxLength={40} required autoFocus placeholder="Your name" onChange={(e) => setName(e.target.value)} />
        </label>
        {error && <p className="cx-warn" role="alert">{error}</p>}
        <footer className="app-modal-actions cx-dialog-foot">
          {!user && <a className="btn btn-quiet" href="/account" target="_blank" rel="noopener"><LogIn size={15} />Sign in or create account</a>}
          <button type="submit" className="btn btn-primary" disabled={state === 'joining' || !name.trim()}>
            {state === 'joining' ? 'Joining…' : user ? `Join as ${name || user.name}` : 'Join as guest'}
          </button>
        </footer>
      </form>
    </AppModal>
  );
}
