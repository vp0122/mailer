import StatusBadge from './StatusBadge.jsx';
import { fmtAddr, shortAddr, timeAgo } from '../util.js';

export default function ThreadList({ folder, items, loading, onOpen }) {
  const outgoing = folder === 'sent' || folder === 'drafts';
  const showStatus = folder === 'sent';

  if (!loading && !items.length) {
    return (
      <div className="empty">
        <h3>No emails here</h3>
        <p className="muted">{folder === 'spam' ? 'Replies flagged as spam show up here. Check it now and then.' : 'Nothing to show yet.'}</p>
      </div>
    );
  }

  return (
    <div className="table">
      <div className={`row head ${showStatus ? 'with-status' : ''}`}>
        <span>{outgoing ? 'To' : 'From'}</span>
        {showStatus && <span>Status</span>}
        <span>Subject</span>
        <span className="right">{folder === 'drafts' ? 'Updated' : outgoing ? 'Sent' : 'Received'}</span>
      </div>
      {items.map((t) => {
        const who = outgoing ? fmtAddr(t.to) : shortAddr(t.from);
        const when = t.received_at || t.updated_at || t.created_at;
        const unread = !outgoing && t.read === false;
        return (
          <button key={t.id} className={`row ${showStatus ? 'with-status' : ''} ${unread ? 'unread' : ''}`} onClick={() => onOpen(t)}>
            <span className="who" title={fmtAddr(outgoing ? t.to : t.from)}>
              {unread && <i className="dot" />}
              {who || <span className="muted">(no recipient)</span>}
            </span>
            {showStatus && (
              <span>
                {t.status ? <StatusBadge status={t.status} /> : <span className="muted" title="No tracking data for this email">—</span>}
              </span>
            )}
            <span className="subject">
              {t.subject || <span className="muted">(no subject)</span>}
              {t.email_count > 1 && <span className="count">{t.email_count}</span>}
            </span>
            <span className="right muted">{timeAgo(when)}</span>
          </button>
        );
      })}
    </div>
  );
}
