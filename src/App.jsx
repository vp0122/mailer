import { useCallback, useEffect, useRef, useState } from 'react';
import Compose from './components/Compose.jsx';
import ThreadList from './components/ThreadList.jsx';
import ThreadView from './components/ThreadView.jsx';
import { api } from './api.js';
import { isPending, usePolling } from './usePolling.js';

const FOLDERS = [
  ['inbox', 'Inbox', '📥'],
  ['sent', 'Sent', '➤'],
  ['drafts', 'Drafts', '📝'],
  ['archive', 'Archive', '🗄'],
  ['spam', 'Spam', '⚠'],
  ['trash', 'Trash', '🗑'],
];

export default function App() {
  const [config, setConfig] = useState(null);
  const [inbox, setInbox] = useState(null);
  const [folder, setFolder] = useState('inbox');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [view, setView] = useState({ type: 'list' });
  const [toast, setToast] = useState(null);
  const [unread, setUnread] = useState({});

  const notify = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((t) => (t === msg ? null : t)), 3000);
  }, []);

  const loadConfig = useCallback(async () => {
    try {
      const c = await api.config();
      setConfig(c);
      setInbox((cur) => cur || c.inboxes[0]?.address || null);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const listRequest = useRef(0);
  const loadList = useCallback(async (silent = false) => {
    if (!inbox) return;
    const reqId = ++listRequest.current;
    if (!silent) setLoading(true);
    try {
      let rows;
      if (folder === 'drafts' && !search) {
        const [drafts, data] = await Promise.all([api.drafts(inbox), api.threads(inbox, 'inbox').catch(() => null)]);
        rows = drafts;
        if (data?.unread) setUnread(data.unread);
      } else {
        const data = await api.threads(inbox, folder, search);
        rows = data.threads;
        if (data.unread) setUnread(data.unread);
      }
      if (reqId !== listRequest.current) return;
      setItems(rows);
      setError(null);
    } catch (e) {
      if (reqId === listRequest.current) setError(e.message);
    } finally {
      if (reqId === listRequest.current) setLoading(false);
    }
  }, [inbox, folder, search]);

  useEffect(() => {
    if (view.type === 'list') loadList();
  }, [loadList, view.type]);

  usePolling(() => loadList(true), {
    active: view.type === 'list',
    fast: items.some((i) => isPending(i.status, i.received_at || i.updated_at || i.created_at)),
  });

  const openFolder = (f) => {
    setFolder(f);
    setSearch('');
    setQuery('');
    setItems([]);
    setView({ type: 'list' });
  };

  const backToList = () => {
    setView({ type: 'list' });
    loadConfig();
  };

  const open = async (item) => {
    if (folder !== 'drafts' || search) return setView({ type: 'thread', thread: item });
    try {
      setView({ type: 'compose', draft: await api.draft(inbox, item.id) });
    } catch (e) {
      setError(`Could not open the draft: ${e.message}`);
    }
  };

  if (config && !config.inboxes.length) {
    return (
      <div className="empty full">
        <h3>No inbox found</h3>
        <p className="muted">Create an inbox in the Resend dashboard, then reload this page.</p>
      </div>
    );
  }

  const quota = config?.quota;

  if (view.type === 'compose') {
    return (
      <>
        <Compose
          inboxes={config?.inboxes || []}
          inbox={inbox}
          draft={view.draft}
          prefill={view.prefill}
          quota={quota}
          notify={notify}
          onClose={backToList}
          onSent={() => {
            backToList();
            openFolder(view.draft ? 'drafts' : 'sent');
          }}
        />
        {toast && <div className="toast">{toast}</div>}
      </>
    );
  }

  return (
    <div className="app">
      <nav className="sidebar">
        <button className="btn-primary compose-btn" onClick={() => setView({ type: 'compose' })} disabled={!inbox}>
          ✎ Compose
        </button>
        {FOLDERS.map(([key, label, icon]) => (
          <button key={key} className={`nav ${folder === key && !search ? 'active' : ''}`} onClick={() => openFolder(key)}>
            <span className="icon">{icon}</span>
            {label}
            {unread[key] > 0 && <span className={`count ${key === 'spam' ? 'warn' : ''}`}>{unread[key]}</span>}
          </button>
        ))}
        {quota && (quota.daily != null || quota.monthly != null) && (
          <div className="quota">
            {quota.daily != null && <div>Today: {quota.daily} / 100</div>}
            {quota.monthly != null && <div>This month: {quota.monthly} / 3,000</div>}
          </div>
        )}
      </nav>

      <main className="main">
        <header className="topbar">
          <div className="crumb">
            <span className="muted">Inboxes</span>
            <span className="muted">/</span>
            <select className="inbox-select" value={inbox || ''} onChange={(e) => { setInbox(e.target.value); openFolder('inbox'); }}>
              {config?.inboxes.map((i) => (
                <option key={i.id} value={i.address}>
                  {i.address}
                </option>
              ))}
            </select>
          </div>
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault();
              setSearch(query.trim());
              setView({ type: 'list' });
            }}
          >
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" />
          </form>
          <button className="btn" onClick={() => (view.type === 'list' ? loadList() : backToList())}>
            Refresh
          </button>
        </header>

        {error && <div className="error">{error}</div>}

        {view.type === 'thread' ? (
          <ThreadView
            key={view.thread.id}
            inbox={inbox}
            thread={{ ...view.thread, folder: view.thread.folder || folder }}
            notify={notify}
            onBack={backToList}
            onChanged={loadConfig}
            onFollowUp={(prefill) => setView({ type: 'compose', prefill })}
          />
        ) : (
          <section className="list">
            <h1 className="page-title">
              {search ? `Search: “${search}”` : FOLDERS.find(([k]) => k === folder)[1]}
              {loading && <span className="muted small"> · loading</span>}
            </h1>
            <ThreadList folder={search ? 'search' : folder} items={items} loading={loading} onOpen={open} />
          </section>
        )}
      </main>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
