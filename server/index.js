import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { resend, lastQuota } from './resend.js';

if (!process.env.RESEND_API_KEY) {
  console.error('RESEND_API_KEY is missing. Add it to the .env file in the project folder.');
  process.exit(1);
}

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '127.0.0.1';
const app = express();

// The API sends mail with your key, so only answer requests addressed to this machine (blocks DNS rebinding).
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
app.use((req, res, next) => {
  const host = String(req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  if (HOST === '127.0.0.1' && !LOCAL_HOSTS.has(host)) return res.status(403).send('Forbidden');
  next();
});
app.use(express.json({ limit: '5mb' }));

const enc = encodeURIComponent;
const httpError = (status, msg) => Object.assign(new Error(msg), { status });
const wrap = (fn) => (req, res) =>
  fn(req, res).catch((err) => {
    console.error(`[${req.method} ${req.path}]`, err.status || 500, err.message);
    res.status(err.status || 500).json({ error: err.message, details: err.data ?? null });
  });

const splitAddrs = (v) =>
  (Array.isArray(v) ? v : String(v || '').split(/[,;\n]/)).map((s) => s.trim()).filter(Boolean);

const htmlToText = (html) =>
  String(html || '')
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr|table)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '- ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Plain-text emails can't record opens, so every send gets an HTML part.
const bodyParts = ({ html, text }) => {
  if (String(html || '').trim()) return { html, text: String(text || '').trim() ? text : htmlToText(html) };
  const t = String(text || '');
  const asHtml = t
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
  return { html: `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.5">${asHtml}</div>`, text: t };
};

const time = (v) =>
  new Date(String(v || '').replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).getTime();
const firstAddr = (v) => String(Array.isArray(v) ? v[0] : v || '').toLowerCase();

// ---------- inboxes ----------

let inboxCache = { at: 0, list: [] };
async function inboxes() {
  if (Date.now() - inboxCache.at < 60_000 && inboxCache.list.length) return inboxCache.list;
  const data = await resend('GET', '/inboxes?limit=20');
  inboxCache = { at: Date.now(), list: data?.data || [] };
  return inboxCache.list;
}

async function inboxBase(req) {
  const addr = String(req.params.inbox || '').toLowerCase();
  const found = (await inboxes()).find((i) => i.email_address.toLowerCase() === addr || i.id === addr);
  if (!found) throw httpError(404, `Inbox ${addr} not found.`);
  return `/inboxes/${enc(found.email_address)}`;
}

// ---------- tracking (Emails API) ----------

let recentCache = { at: 0, list: [] };
async function recentEmails() {
  if (Date.now() - recentCache.at < 3_000) return recentCache.list;
  const data = await resend('GET', '/emails?limit=100');
  recentCache = { at: Date.now(), list: data?.data || [] };
  return recentCache.list;
}

async function statusById(ids) {
  const out = new Map();
  let recent = [];
  try {
    recent = await recentEmails();
  } catch (e) {
    console.warn('Could not load email statuses:', e.message);
  }
  for (const e of recent) if (ids.includes(e.id)) out.set(e.id, e.last_event);
  const missing = ids.filter((id) => !out.has(id)).slice(0, 10);
  await Promise.all(
    missing.map((id) =>
      resend('GET', `/emails/${enc(id)}`)
        .then((e) => out.set(id, e.last_event))
        .catch(() => {}),
    ),
  );
  return out;
}

const normSubject = (s) => String(s || '').replace(/^\s*((re|fw|fwd)\s*:\s*)+/i, '').trim().toLowerCase();

// Thread lists don't include email ids, so match the latest sent email by recipient and subject.
function statusForThread(thread, recent) {
  const t = time(thread.received_at) + 3000;
  const to = firstAddr(thread.to);
  const subject = normSubject(thread.subject);
  const hit = recent.find(
    (e) => firstAddr(e.to) === to && normSubject(e.subject) === subject && !(time(e.created_at) > t),
  );
  return hit?.last_event || null;
}

const FOLDERS = ['inbox', 'archive', 'spam', 'trash'];

// ---------- routes ----------

app.get('/api/config', wrap(async (_req, res) => {
  const list = await inboxes();
  res.json({
    inboxes: list.map((i) => ({ id: i.id, address: i.email_address, name: i.from_name, unread: i.unread })),
    quota: lastQuota,
  });
}));

app.get('/api/inboxes/:inbox/threads', wrap(async (req, res) => {
  const folder = String(req.query.folder || 'inbox');
  const q = String(req.query.q || '').trim();
  const base = await inboxBase(req);
  if (!q && folder !== 'sent' && !FOLDERS.includes(folder)) throw httpError(400, `Unknown folder ${folder}.`);
  const [all, other] = await Promise.all([
    resend('GET', `${base}/threads?folders=${FOLDERS.join(',')}&limit=100`).then((d) => d?.data || []),
    q
      ? resend('GET', `${base}/threads/search?query=${enc(q)}&limit=50`).then((d) => d?.data || [])
      : folder === 'sent'
        ? resend('GET', `${base}/threads?folders=sent&limit=50`).then((d) => d?.data || [])
        : null,
  ]);
  // The folders filter can return a thread whose own folder field has since changed, so trust the field.
  const threads = other || all.filter((t) => (t.folder || 'inbox') === folder);
  const unread = Object.fromEntries(FOLDERS.map((f) => [f, all.filter((t) => t.folder === f && t.read === false).length]));
  if (folder === 'sent' || q) {
    const recent = await recentEmails().catch(() => []);
    for (const t of threads) t.status = statusForThread(t, recent);
  }
  res.json({ threads, unread });
}));

app.get('/api/inboxes/:inbox/threads/:id', wrap(async (req, res) => {
  const base = await inboxBase(req);
  const data = await resend('GET', `${base}/threads/${enc(req.params.id)}/emails?limit=100`);
  const emails = data?.data || [];
  const outIds = emails.filter((e) => e.direction === 'outbound').map((e) => e.id);
  const statuses = await statusById(outIds);
  for (const e of emails) if (e.direction === 'outbound') e.status = statuses.get(e.id) || 'sent';
  res.json(emails);
}));

app.patch('/api/inboxes/:inbox/threads/:id', wrap(async (req, res) => {
  const body = {};
  if (req.body?.folder) {
    if (!FOLDERS.includes(req.body.folder)) throw httpError(400, `Unknown folder ${req.body.folder}.`);
    body.folder = req.body.folder;
  }
  if (typeof req.body?.read === 'boolean') body.read = req.body.read;
  res.json(await resend('PATCH', `${await inboxBase(req)}/threads/${enc(req.params.id)}`, body));
}));

app.delete('/api/inboxes/:inbox/threads/:id', wrap(async (req, res) => {
  res.json(await resend('DELETE', `${await inboxBase(req)}/threads/${enc(req.params.id)}`));
}));

app.post('/api/inboxes/:inbox/threads/:id/reply', wrap(async (req, res) => {
  const { emailId, html, text } = req.body || {};
  if (!emailId) throw httpError(400, 'emailId is required.');
  if (!String(html || text || '').trim()) throw httpError(400, 'The reply is empty.');
  const base = await inboxBase(req);
  const data = await resend(
    'POST',
    `${base}/threads/${enc(req.params.id)}/emails/${enc(emailId)}/reply`,
    bodyParts({ html, text }),
  );
  recentCache.at = 0;
  res.json({ ...data, quota: lastQuota });
}));

const draftBody = (b = {}) => {
  const out = {};
  if (b.to !== undefined) out.to = splitAddrs(b.to);
  if (b.cc !== undefined) out.cc = splitAddrs(b.cc);
  if (b.subject !== undefined) out.subject = b.subject;
  if (b.html !== undefined || b.text !== undefined) Object.assign(out, bodyParts(b));
  return out;
};

app.get('/api/inboxes/:inbox/drafts', wrap(async (req, res) => {
  const data = await resend('GET', `${await inboxBase(req)}/drafts?limit=50`);
  res.json(data?.data || []);
}));

app.get('/api/inboxes/:inbox/drafts/:id', wrap(async (req, res) => {
  res.json(await resend('GET', `${await inboxBase(req)}/drafts/${enc(req.params.id)}`));
}));

app.post('/api/inboxes/:inbox/drafts', wrap(async (req, res) => {
  res.json(await resend('POST', `${await inboxBase(req)}/drafts`, draftBody(req.body)));
}));

app.patch('/api/inboxes/:inbox/drafts/:id', wrap(async (req, res) => {
  res.json(await resend('PATCH', `${await inboxBase(req)}/drafts/${enc(req.params.id)}`, draftBody(req.body)));
}));

app.delete('/api/inboxes/:inbox/drafts/:id', wrap(async (req, res) => {
  res.json(await resend('DELETE', `${await inboxBase(req)}/drafts/${enc(req.params.id)}`));
}));

// New email: save as a draft, then send it, so it lands in Sent and in its thread.
app.post('/api/inboxes/:inbox/send', wrap(async (req, res) => {
  const { to, cc, subject, html, text, draftId } = req.body || {};
  const toList = splitAddrs(to);
  if (!toList.length) throw httpError(400, 'Add at least one recipient.');
  if (toList.length > 50) throw httpError(400, 'Resend accepts at most 50 recipients per email.');
  if (!String(subject || '').trim()) throw httpError(400, 'Add a subject.');
  if (!String(html || text || '').trim()) throw httpError(400, 'The email body is empty.');

  const base = await inboxBase(req);
  const body = draftBody({ to: toList, cc: cc ?? [], subject, html, text });
  let id = draftId;
  if (id) await resend('PATCH', `${base}/drafts/${enc(id)}`, body);
  else id = (await resend('POST', `${base}/drafts`, body)).id;
  try {
    const sent = await resend('POST', `${base}/drafts/${enc(id)}/send`);
    recentCache.at = 0;
    res.json({ ...sent, quota: lastQuota });
  } catch (err) {
    err.data = { ...(err.data || {}), draftId: id };
    throw err;
  }
}));

const dist = path.resolve('dist');
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(PORT, HOST, () => console.log(`AutoMailer on http://localhost:${PORT}`));
