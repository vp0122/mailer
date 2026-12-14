import { useEffect, useRef, useState } from 'react';
import { isFullDocument, toDocument } from './MailFrame.jsx';

function serialize(doc, source) {
  if (!isFullDocument(source)) {
    const body = doc.body.cloneNode(true);
    body.querySelectorAll('[data-am]').forEach((n) => n.remove());
    return body.innerHTML;
  }
  const root = doc.documentElement.cloneNode(true);
  root.querySelectorAll('[data-am]').forEach((n) => n.remove());
  const doctype = String(source).match(/^\s*<!doctype[^>]*>/i)?.[0].trim();
  return (doctype ? doctype + '\n' : '') + root.outerHTML;
}

const TOOLS = [
  ['bold', <b key="b">B</b>, 'Bold'],
  ['italic', <i key="i">I</i>, 'Italic'],
  ['underline', <u key="u">U</u>, 'Underline'],
  ['createLink', 'Link', 'Insert link'],
  ['unlink', 'Unlink', 'Remove link'],
  ['removeFormat', 'Clear', 'Remove formatting'],
];

export default function EditablePreview({ html, onChange }) {
  const ref = useRef(null);
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(false);
  const lastOut = useRef(null);
  const sourceRef = useRef(html);
  const timer = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  sourceRef.current = html;

  const flush = () => {
    clearTimeout(timer.current);
    const doc = ref.current?.contentDocument;
    if (!doc?.body) return;
    const out = serialize(doc, sourceRef.current);
    if (out === sourceRef.current) return;
    lastOut.current = out;
    onChangeRef.current(out);
  };

  // Reload only when the HTML changed outside the preview, so typing here keeps the caret.
  useEffect(() => {
    if (html === lastOut.current) return;
    ref.current.srcdoc = toDocument(html);
  }, [html]);

  useEffect(() => {
    const frame = ref.current;
    const onInput = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(flush, 250);
    };
    const onLoad = () => {
      const doc = frame.contentDocument;
      if (!doc) return;
      doc.designMode = editingRef.current ? 'on' : 'off';
      doc.addEventListener('input', onInput);
      doc.addEventListener('focusout', flush);
    };
    frame.addEventListener('load', onLoad);
    return () => {
      frame.removeEventListener('load', onLoad);
      clearTimeout(timer.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = () => {
    const next = !editing;
    editingRef.current = next;
    setEditing(next);
    const doc = ref.current?.contentDocument;
    if (doc) doc.designMode = next ? 'on' : 'off';
    if (!next) flush();
    else ref.current?.contentWindow?.focus();
  };

  const run = (cmd) => {
    const doc = ref.current?.contentDocument;
    if (!doc) return;
    let value;
    if (cmd === 'createLink') {
      value = window.prompt('Link URL', 'https://');
      if (!value) return;
    }
    ref.current.contentWindow.focus();
    doc.execCommand(cmd, false, value);
    flush();
  };

  return (
    <div className="html-preview">
      <div className="pane-label preview-head">
        <span>Preview{editing && <span className="editing-tag">Editing</span>}</span>
        <button type="button" className={`mini ${editing ? 'on' : ''}`} onClick={toggle}>
          {editing ? 'Done editing' : 'Edit in preview'}
        </button>
      </div>
      {editing && (
        <div className="rich-toolbar preview-tools">
          {TOOLS.map(([cmd, label, title]) => (
            <button key={cmd} type="button" title={title} onMouseDown={(e) => e.preventDefault()} onClick={() => run(cmd)}>
              {label}
            </button>
          ))}
        </div>
      )}
      <div className={`html-preview-frame ${editing ? 'editing' : ''}`}>
        <iframe
          ref={ref}
          className="mail-frame"
          title="Editable email preview"
          sandbox="allow-same-origin"
          style={{ height: '100%' }}
        />
      </div>
    </div>
  );
}
