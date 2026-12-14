async function req(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw Object.assign(new Error(data?.error || `${res.status} ${res.statusText}`), { details: data?.details });
  }
  return data;
}

const e = encodeURIComponent;

export const api = {
  config: () => req('GET', '/api/config'),
  threads: (inbox, folder, q) =>
    req('GET', `/api/inboxes/${e(inbox)}/threads?folder=${e(folder)}${q ? `&q=${e(q)}` : ''}`),
  thread: (inbox, id) => req('GET', `/api/inboxes/${e(inbox)}/threads/${e(id)}`),
  updateThread: (inbox, id, b) => req('PATCH', `/api/inboxes/${e(inbox)}/threads/${e(id)}`, b),
  deleteThread: (inbox, id) => req('DELETE', `/api/inboxes/${e(inbox)}/threads/${e(id)}`),
  reply: (inbox, id, b) => req('POST', `/api/inboxes/${e(inbox)}/threads/${e(id)}/reply`, b),
  drafts: (inbox) => req('GET', `/api/inboxes/${e(inbox)}/drafts`),
  draft: (inbox, id) => req('GET', `/api/inboxes/${e(inbox)}/drafts/${e(id)}`),
  createDraft: (inbox, b) => req('POST', `/api/inboxes/${e(inbox)}/drafts`, b),
  updateDraft: (inbox, id, b) => req('PATCH', `/api/inboxes/${e(inbox)}/drafts/${e(id)}`, b),
  deleteDraft: (inbox, id) => req('DELETE', `/api/inboxes/${e(inbox)}/drafts/${e(id)}`),
  send: (inbox, b) => req('POST', `/api/inboxes/${e(inbox)}/send`, b),
};
