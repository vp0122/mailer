import { useEffect, useRef } from 'react';
import { parseTime } from './util.js';

const PENDING = new Set(['queued', 'scheduled', 'sent', 'delivery_delayed']);

// True for an email sent in the last 15 minutes that has not reached delivered/bounced yet.
export const isPending = (status, when) =>
  PENDING.has(status) && Date.now() - parseTime(when) < 15 * 60_000;

export function usePolling(fn, { active = true, fast = false } = {}) {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (!active) return;
    let last = Date.now();
    const run = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 2_000) return;
      last = Date.now();
      fnRef.current();
    };
    const timer = setInterval(run, fast ? 5_000 : 15_000);
    document.addEventListener('visibilitychange', run);
    window.addEventListener('focus', run);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('focus', run);
    };
  }, [active, fast]);
}
