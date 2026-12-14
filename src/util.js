// Read the first present field (Inbox API field names are not all documented).
export const pick = (obj, ...keys) => {
  for (const k of keys) if (obj && obj[k] != null && obj[k] !== '') return obj[k];
  return undefined;
};

export const fmtAddr = (v) => {
  if (!v) return '';
  if (Array.isArray(v)) return v.map(fmtAddr).filter(Boolean).join(', ');
  if (typeof v === 'object') return v.name ? `${v.name} <${v.email || v.address}>` : v.email || v.address || '';
  return String(v);
};

export const shortAddr = (v) => {
  const s = fmtAddr(Array.isArray(v) ? v[0] : v);
  const m = s.match(/^\s*"?([^"<]+?)"?\s*<[^>]+>/);
  return m ? m[1] : s;
};

export const parseTime = (v) =>
  new Date(String(v || '').replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).getTime();

export function timeAgo(iso) {
  if (!iso) return '';
  const t = parseTime(iso);
  if (Number.isNaN(t)) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(t).toLocaleDateString();
}

export const fullDate = (iso) => {
  const t = parseTime(iso);
  return Number.isNaN(t) ? '' : new Date(t).toLocaleString();
};

export const escapeHtml = (s) =>
  String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const textToHtml = (text) =>
  String(text || '')
    .split(/\n{2,}/)
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`)
    .join('\n');

export function htmlToText(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  doc.querySelectorAll('style,script,head').forEach((n) => n.remove());
  doc.querySelectorAll('br').forEach((n) => n.replaceWith('\n'));
  doc.querySelectorAll('p,div,h1,h2,h3,h4,h5,h6,li,tr,table').forEach((n) => n.append('\n'));
  return (doc.body?.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Cleans HTML pasted from chat tools: strips ``` fences and pulls out a leading "Subject:" line.
export function cleanPastedHtml(raw) {
  let text = String(raw || '').replace(/\r\n/g, '\n').trim();
  let subject = null;
  const lines = text.split('\n');
  const first = lines[0] || '';
  if (/^[\s*_#>]*subject[\s*_]*[:：]/i.test(first)) {
    subject = first
      .replace(/^[\s*_#>]*subject[\s*_]*[:：][\s*_]*/i, '')
      .replace(/```[\w-]*\s*$/, '')
      .replace(/[*_]+$/, '')
      .trim();
    const fenceOnFirst = /```[\w-]*\s*$/.test(first);
    lines.shift();
    text = (fenceOnFirst ? '```html\n' : '') + lines.join('\n').trim();
  }
  text = text.replace(/^```[\w-]*\s*\n?/, '').replace(/\n?```\s*$/, '').trim();
  return { html: text, subject: subject || null };
}

export const looksLikeHtml = (s) => /<\s*(html|body|table|div|p|span|br|a|img|h[1-6]|ul|ol|style)\b/i.test(String(s || ''));

export const splitAddrs = (v) =>
  String(v || '')
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);

export const STATUS = {
  sent: { label: 'Sent', tone: 'grey' },
  queued: { label: 'Queued', tone: 'grey' },
  scheduled: { label: 'Scheduled', tone: 'grey' },
  delivered: { label: 'Delivered', tone: 'green' },
  opened: { label: 'Opened', tone: 'blue' },
  clicked: { label: 'Clicked', tone: 'purple' },
  delivery_delayed: { label: 'Delayed', tone: 'amber' },
  bounced: { label: 'Bounced', tone: 'red' },
  failed: { label: 'Failed', tone: 'red' },
  complained: { label: 'Marked spam', tone: 'red' },
  suppressed: { label: 'Suppressed', tone: 'red' },
  canceled: { label: 'Canceled', tone: 'grey' },
};

export const STATUS_HELP = {
  sent: 'Resend accepted the email. Delivery not confirmed yet.',
  delivered: "The recipient's mail server accepted it. It may still be in their spam folder.",
  opened: 'A tracking image loaded. Some mail apps load images automatically, so this can be a false open.',
  clicked: 'A link was clicked. Security scanners can also click links.',
  bounced: 'The recipient address rejected the email.',
  complained: 'The recipient marked the email as spam.',
  delivery_delayed: 'Delivery is being retried.',
};
