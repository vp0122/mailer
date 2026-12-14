// Thin client for the Resend REST API.
// Keeps requests under the team rate limit (10 req/s) and remembers the latest quota headers.

const BASE = 'https://api.resend.com';
const MAX_PER_SECOND = 8;

export const lastQuota = { daily: null, monthly: null, updatedAt: null };

const stamps = [];
async function slot() {
  for (;;) {
    const now = Date.now();
    while (stamps.length && now - stamps[0] >= 1000) stamps.shift();
    if (stamps.length < MAX_PER_SECOND) {
      stamps.push(now);
      return;
    }
    await new Promise((r) => setTimeout(r, 1000 - (now - stamps[0]) + 5));
  }
}

export async function resend(method, path, body, retried = false) {
  await slot();
  const res = await fetch(BASE + path, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'User-Agent': 'automailer/0.1',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const daily = res.headers.get('x-resend-daily-quota');
  const monthly = res.headers.get('x-resend-monthly-quota');
  if (daily || monthly) {
    if (daily) lastQuota.daily = Number(daily);
    if (monthly) lastQuota.monthly = Number(monthly);
    lastQuota.updatedAt = new Date().toISOString();
  }

  const raw = await res.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : null;
  } catch {
    data = { message: raw };
  }

  if (res.status === 429 && !retried && !/quota/i.test(data?.name || '')) {
    const wait = Number(res.headers.get('retry-after') || 1) * 1000;
    await new Promise((r) => setTimeout(r, wait));
    return resend(method, path, body, true);
  }

  if (!res.ok) {
    const err = new Error(data?.message || `${res.status} ${res.statusText}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}
