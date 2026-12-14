import { useEffect, useRef, useState } from 'react';

// Elements marked data-am are added for display only and stripped when the preview is serialized.
const BASE = '<base target="_blank" data-am>';
const BASE_STYLE =
  BASE +
  '<style data-am>body{margin:0;padding:4px;font-family:Arial,sans-serif;font-size:14px;line-height:1.5;color:#111;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>';

export const isFullDocument = (html) => /<html[\s>]/i.test(String(html || ''));

export function toDocument(html) {
  const src = String(html || '');
  if (isFullDocument(src)) {
    return /<head[^>]*>/i.test(src) ? src.replace(/<head[^>]*>/i, (m) => m + BASE) : src;
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8" data-am>${BASE_STYLE}</head><body>${src}</body></html>`;
}

// Scripts never run (no allow-scripts); same-origin is only used to measure the height.
export default function MailFrame({ html, minHeight = 80, fill = false }) {
  const ref = useRef(null);
  const [height, setHeight] = useState(minHeight);

  useEffect(() => {
    if (fill) return;
    const frame = ref.current;
    let observer;
    const measure = () => {
      const doc = frame?.contentDocument;
      if (doc?.documentElement) setHeight(Math.max(minHeight, doc.documentElement.scrollHeight + 4));
    };
    const onLoad = () => {
      measure();
      const body = frame.contentDocument?.body;
      if (body && 'ResizeObserver' in window) {
        observer = new ResizeObserver(measure);
        observer.observe(body);
      }
    };
    frame.addEventListener('load', onLoad);
    return () => {
      frame.removeEventListener('load', onLoad);
      observer?.disconnect();
    };
  }, [html, fill, minHeight]);

  return (
    <iframe
      ref={ref}
      className="mail-frame"
      title="Email content"
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      srcDoc={toDocument(html)}
      style={fill ? { height: '100%' } : { height }}
    />
  );
}
