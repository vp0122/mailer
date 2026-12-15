import { useCallback, useEffect, useState } from 'react';
import Editor, { bodyIsEmpty } from './Editor.jsx';
import MailFrame from './MailFrame.jsx';
import StatusBadge from './StatusBadge.jsx';
import { api } from '../api.js';
import { isPending, usePolling } from '../usePolling.js';
import { fmtAddr, fullDate, shortAddr, timeAgo } from '../util.js';

const emptyReply = () => ({ mode: 'text', text: '', html: '' });

export default function ThreadView({ inbox, thread, onBack, onChanged, onFollowUp, notify }) {
  const [emails, setEmails] = useState(null);
  const [error, setError] = useState(null);
  const [reply, setReply] = useState(emptyReply);
  const [sending, setSending] = useState(false);
  const [folder, setFolder] = useState(thread.folder || 'inbox');

  const load = useCallback(async () => {
    try {
      setEmails(await api.thread(inbox, thread.id));
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, [inbox, thread.id]);

  useEffect(() => {
    load();
    if (thread.read === false) api.updateThread(inbox, thread.id, { read: true }).then(onChanged, () => {});
  }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  usePolling(load, {
    fast: !!emails?.some((e) => e.direction === 'outbound' && isPending(e.status, e.received_at || e.created_at)),
  });

  const move = async (target) => {
    try {
      if (target === 'trash') await api.deleteThread(inbox, thread.id);
      else await api.updateThread(inbox, thread.id, { folder: target });
      setFolder(target);
      notify(`Moved to ${target}`);
      onChanged();
      onBack();
    } catch (e) {
      setError(e.message);
    }
  };

  const markUnread = async () => {
    await api.updateThread(inbox, thread.id, { read: false }).catch((e) => setError(e.message));
    onChanged();
    onBack();
  };

  const lastInbound = emails ? [...emails].reverse().find((e) => e.direction === 'inbound') : null;
  const last = emails?.[emails.length - 1];

  const sendReply = async () => {
    if (bodyIsEmpty(reply)) return setError('The reply is empty.');
    setSending(true);
    setError(null);
    try {
      const content = reply.mode === 'text' ? { text: reply.text } : { html: reply.html };
      await api.reply(inbox, thread.id, { emailId: lastInbound.id, ...content });
      setReply(emptyReply());
      notify('Reply sent');
      await load();
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="thread">
      <div className="thread-bar">
        <button className="btn-ghost" onClick={onBack}>
          ← Back
        </button>
        <div className="thread-actions">
          {folder !== 'inbox' && folder !== 'sent' && (
            <button className="btn" onClick={() => move('inbox')}>
              {folder === 'spam' ? 'Not spam' : folder === 'trash' ? 'Restore' : 'Move to inbox'}
            </button>
          )}
          {folder !== 'archive' && (
            <button className="btn" onClick={() => move('archive')}>
              Archive
            </button>
          )}
          {folder !== 'spam' && (
            <button className="btn" onClick={() => move('spam')}>
              Spam
            </button>
          )}
          {folder !== 'trash' && (
            <button className="btn" onClick={() => move('trash')}>
              Trash
            </button>
          )}
          <button className="btn" onClick={markUnread}>
            Mark unread
          </button>
        </div>
      </div>

      <h1 className="thread-subject">{thread.subject || '(no subject)'}</h1>
      {folder === 'trash' && <div className="note">Emails in Trash are deleted permanently after 30 days.</div>}
      {error && <div className="error">{error}</div>}
      {!emails && !error && <div className="muted pad">Loading…</div>}

      {emails?.map((e) => (
        <article key={e.id} className={`message ${e.direction}`}>
          <header>
            <div>
              <div className="from">{e.direction === 'outbound' ? 'You' : shortAddr(e.from)}</div>
              <div className="muted small">
                {fmtAddr(e.from)} → {fmtAddr(e.to)}
                {e.cc?.length ? `, cc ${fmtAddr(e.cc)}` : ''}
              </div>
            </div>
            <div className="message-meta">
              {e.direction === 'outbound' && <StatusBadge status={e.status} />}
              <span className="muted small" title={fullDate(e.received_at)}>
                {timeAgo(e.received_at)}
              </span>
            </div>
          </header>
          {e.html ? <MailFrame html={e.html} /> : <pre className="plain">{e.text}</pre>}
          {e.attachments?.length > 0 && (
            <div className="muted small">
              Attachments: {e.attachments.map((a) => a.filename || a.name).join(', ')}
            </div>
          )}
        </article>
      ))}

      {emails && lastInbound && (
        <div className="reply">
          <div className="reply-head">
            Reply to <strong>{shortAddr(lastInbound.from)}</strong>
          </div>
          <Editor body={reply} onChange={setReply} compact />
          <div className="reply-actions">
            <button className="btn-primary" onClick={sendReply} disabled={sending}>
              {sending ? 'Sending…' : 'Send reply'}
            </button>
          </div>
        </div>
      )}

      {emails && !lastInbound && last && (
        <div className="note">
          No reply yet.{' '}
          <button className="link-btn" onClick={() => onFollowUp({ to: last.to, subject: /^re:/i.test(thread.subject) ? thread.subject : `Re: ${thread.subject}` })}>
            Send a follow-up email
          </button>
        </div>
      )}
    </div>
  );
}
