import { useEffect, useRef } from 'react';
import MailFrame from './MailFrame.jsx';
import { cleanPastedHtml, htmlToText, looksLikeHtml, textToHtml } from '../util.js';

const MODES = [
  ['text', 'Plain text'],
  ['rich', 'Rich text'],
  ['html', 'HTML'],
];

export function convertBody(body, next) {
  if (body.mode === next) return body;
  if (next === 'text') return { mode: next, text: htmlToText(body.html), html: body.html };
  if (body.mode === 'text') return { mode: next, text: body.text, html: textToHtml(body.text) };
  if (next === 'rich' && /<(html|head|table|style)[\s>]/i.test(body.html)) {
    const ok = window.confirm('The rich text editor may change the layout of this HTML email. Switch anyway?');
    if (!ok) return body;
  }
  return { ...body, mode: next };
}

export const bodyIsEmpty = (b) => !String(b.mode === 'text' ? b.text : htmlToText(b.html)).trim() && !/<img/i.test(b.html || '');

export default function Editor({ body, onChange, onSubject, compact = false, modes = MODES }) {
  const setMode = (m) => onChange(convertBody(body, m));
  return (
    <div className={`editor ${compact ? 'editor-compact' : ''}`}>
      <div className="editor-tabs">
        {modes.map(([m, label]) => (
          <button key={m} type="button" className={body.mode === m ? 'active' : ''} onClick={() => setMode(m)}>
            {label}
          </button>
        ))}
      </div>
      {body.mode === 'text' && (
        <textarea
          className="editor-text"
          placeholder="Write your email…"
          value={body.text}
          onChange={(e) => onChange({ ...body, text: e.target.value })}
        />
      )}
      {body.mode === 'rich' && <RichArea html={body.html} onChange={(html) => onChange({ ...body, html })} />}
      {body.mode === 'html' && (
        <HtmlArea html={body.html} onChange={(html) => onChange({ ...body, html })} onSubject={onSubject} />
      )}
    </div>
  );
}

function RichArea({ html, onChange }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (el && document.activeElement !== el && el.innerHTML !== (html || '')) el.innerHTML = html || '';
  }, [html]);

  const cmd = (name, value) => {
    document.execCommand(name, false, value);
    ref.current?.focus();
    onChange(ref.current.innerHTML);
  };

  const onPaste = (e) => {
    const plain = e.clipboardData.getData('text/plain');
    if (!e.clipboardData.types.includes('text/html') && looksLikeHtml(plain)) {
      e.preventDefault();
      cmd('insertHTML', cleanPastedHtml(plain).html);
    }
  };

  const tool = (label, title, fn) => (
    <button type="button" title={title} onMouseDown={(e) => e.preventDefault()} onClick={fn}>
      {label}
    </button>
  );

  return (
    <div className="rich">
      <div className="rich-toolbar">
        {tool(<b>B</b>, 'Bold', () => cmd('bold'))}
        {tool(<i>I</i>, 'Italic', () => cmd('italic'))}
        {tool(<u>U</u>, 'Underline', () => cmd('underline'))}
        <span className="sep" />
        {tool('H', 'Heading', () => cmd('formatBlock', 'h2'))}
        {tool('¶', 'Paragraph', () => cmd('formatBlock', 'p'))}
        {tool('• List', 'Bulleted list', () => cmd('insertUnorderedList'))}
        {tool('1. List', 'Numbered list', () => cmd('insertOrderedList'))}
        <span className="sep" />
        {tool('Link', 'Insert link', () => {
          const url = window.prompt('Link URL', 'https://');
          if (url) cmd('createLink', url);
        })}
        {tool('Clear', 'Remove formatting', () => cmd('removeFormat'))}
      </div>
      <div
        ref={ref}
        className="rich-area"
        contentEditable
        suppressContentEditableWarning
        onInput={() => onChange(ref.current.innerHTML)}
        onPaste={onPaste}
      />
    </div>
  );
}

function HtmlArea({ html, onChange, onSubject }) {
  const onPaste = (e) => {
    const plain = e.clipboardData.getData('text/plain');
    const cleaned = cleanPastedHtml(plain);
    if (cleaned.html === plain.trim() && !cleaned.subject) return;
    e.preventDefault();
    const el = e.target;
    const next = html.slice(0, el.selectionStart) + cleaned.html + html.slice(el.selectionEnd);
    onChange(next);
    if (cleaned.subject) onSubject?.(cleaned.subject);
  };

  return (
    <div className="html-split">
      <div className="html-code">
        <div className="pane-label">HTML code</div>
        <textarea
          spellCheck={false}
          placeholder="Paste or write HTML here…"
          value={html}
          onChange={(e) => onChange(e.target.value)}
          onPaste={onPaste}
        />
      </div>
      <div className="html-preview">
        <div className="pane-label">Preview</div>
        <div className="html-preview-frame">
          <MailFrame html={html} fill />
        </div>
      </div>
    </div>
  );
}
