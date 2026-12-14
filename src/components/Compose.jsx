import { useEffect, useMemo, useRef, useState } from 'react';
import Editor, { bodyIsEmpty } from './Editor.jsx';
import { api } from '../api.js';
import { looksLikeHtml, splitAddrs } from '../util.js';

const DAILY_LIMIT = 100;

function initialBody(draft) {
  const html = draft?.html || '';
  const text = draft?.text || '';
  if (!draft) return { mode: 'rich', html: '', text: '' };
  if (/<(html|table|style)[\s>]/i.test(html)) return { mode: 'html', html, text };
  if (html) return { mode: 'rich', html, text };
  return { mode: 'text', html: '', text };
}

const toField = (v) => (Array.isArray(v) ? v.join(', ') : v || '');

export default function Compose({ inboxes, inbox, draft, prefill, quota, onClose, onSent, notify }) {
  const [from, setFrom] = useState(inbox);
  const [to, setTo] = useState(toField(draft?.to ?? prefill?.to));
  const [cc, setCc] = useState(toField(draft?.cc));
  const [showCc, setShowCc] = useState(!!toField(draft?.cc));
  const [subject, setSubject] = useState(draft?.subject ?? prefill?.subject ?? '');
  const [body, setBody] = useState(() => initialBody(draft));
  const [draftId, setDraftId] = useState(draft?.id || null);
  const [separately, setSeparately] = useState(true);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const snapshot = (v) => JSON.stringify(v);
  const saved = useRef(snapshot({ to, cc, subject, body }));
  const sendingRef = useRef(false);

  const recipients = useMemo(() => splitAddrs(to), [to]);
  const invalid = recipients.filter((r) => !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(r.replace(/^.*<([^>]+)>$/, '$1')));
  const dirty = snapshot({ to, cc, subject, body }) !== saved.current;
  const usedToday = quota?.daily ?? null;

  useEffect(() => {
    if (!dirty && !busy) return;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);

  const payload = () => {
    const content = body.mode === 'text' ? { text: body.text } : { html: body.html };
    return { to: recipients, cc: splitAddrs(cc), subject, ...content };
  };

  const close = () => {
    if (dirty && !window.confirm('Discard unsaved changes?')) return;
    onClose();
  };

  const saveDraft = async () => {
    setBusy('Saving…');
    setError(null);
    try {
      if (draftId) await api.updateDraft(from, draftId, payload());
      else setDraftId((await api.createDraft(from, payload())).id);
      saved.current = snapshot({ to, cc, subject, body });
      notify('Draft saved');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const deleteDraft = async () => {
    if (!window.confirm('Delete this draft?')) return;
    try {
      await api.deleteDraft(from, draftId);
      notify('Draft deleted');
      onSent();
    } catch (e) {
      setError(e.message);
    }
  };

  const send = async () => {
    setError(null);
    if (!recipients.length) return setError('Add at least one recipient.');
    if (invalid.length) return setError(`Check these addresses: ${invalid.join(', ')}`);
    if (!subject.trim()) return setError('Add a subject.');
    if (bodyIsEmpty(body)) return setError('The email body is empty.');
    if (body.mode === 'text' && looksLikeHtml(body.text) && !window.confirm('The body looks like HTML code but will be sent as plain text. Send anyway?')) return;

    const batches = separately && recipients.length > 1 ? recipients.map((r) => [r]) : [recipients];
    if (usedToday != null && usedToday + batches.length > DAILY_LIMIT) {
      const ok = window.confirm(`This sends ${batches.length} emails, and ${usedToday} of today's ${DAILY_LIMIT} are already used. Emails over the limit will fail. Continue?`);
      if (!ok) return;
    }

    if (sendingRef.current) return;
    sendingRef.current = true;
    let done = 0;
    try {
      for (const batch of batches) {
        setBusy(batches.length > 1 ? `Sending ${done + 1} of ${batches.length}…` : 'Sending…');
        await api.send(from, { ...payload(), to: batch, draftId: done === 0 ? draftId : undefined });
        done++;
      }
      saved.current = snapshot({ to, cc, subject, body });
      notify(batches.length > 1 ? `Sent ${done} emails` : 'Email sent');
      onSent();
    } catch (e) {
      const left = batches.slice(done).flat();
      setError(done ? `Sent ${done} of ${batches.length}. Not sent yet: ${left.join(', ')}. ${e.message}` : e.message);
      if (done) setTo(left.join(', '));
      // The server keeps the failed email as a draft; reuse it on retry instead of creating another.
      setDraftId(e.details?.draftId || (done ? null : draftId));
    } finally {
      sendingRef.current = false;
      setBusy(null);
    }
  };

  return (
    <div className="compose">
      <header className="topbar">
        <button className="btn-ghost" onClick={close} disabled={!!busy}>
          ← Back
        </button>
        <div className="crumb">
          <span className="muted">{draftId ? 'Drafts' : 'Inboxes'}</span>
          <span className="muted">/</span>
          <strong>{subject.trim() || 'New email'}</strong>
          <span className="pill">Draft</span>
        </div>
        <div className="topbar-actions">
          {draftId && (
            <button className="btn" onClick={deleteDraft} disabled={!!busy}>
              Delete draft
            </button>
          )}
          <button className="btn" onClick={saveDraft} disabled={!!busy}>
            Save draft
          </button>
          <button className="btn-primary" onClick={send} disabled={!!busy}>
            {busy || 'Send'}
          </button>
        </div>
      </header>

      <div className="compose-body">
        <div className="fields">
          <label className="field">
            <span>From</span>
            <select value={from} onChange={(e) => setFrom(e.target.value)} disabled={!!draftId}>
              {inboxes.map((i) => (
                <option key={i.id} value={i.address}>
                  {i.name ? `${i.name} <${i.address}>` : i.address}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>To</span>
            <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="name@example.com, another@example.com" />
            {!showCc && (
              <button type="button" className="link-btn" onClick={() => setShowCc(true)}>
                Cc
              </button>
            )}
          </label>
          {showCc && (
            <label className="field">
              <span>Cc</span>
              <input value={cc} onChange={(e) => setCc(e.target.value)} placeholder="Optional" />
            </label>
          )}
          <label className="field">
            <span>Subject</span>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" />
          </label>
          {recipients.length > 1 && (
            <label className="field-note">
              <input type="checkbox" checked={separately} onChange={(e) => setSeparately(e.target.checked)} />
              Send a separate email to each of the {recipients.length} recipients (each is tracked on its own and
              recipients don't see each other)
            </label>
          )}
          {usedToday != null && (
            <div className="field-note muted">
              {usedToday} of {DAILY_LIMIT} emails used today
            </div>
          )}
        </div>

        {error && <div className="error">{error}</div>}

        <Editor body={body} onChange={setBody} onSubject={(s) => !subject.trim() && setSubject(s)} />
      </div>
    </div>
  );
}
