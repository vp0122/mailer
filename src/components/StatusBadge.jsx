import { STATUS, STATUS_HELP } from '../util.js';

export default function StatusBadge({ status }) {
  if (!status) return null;
  const s = STATUS[status] || { label: status, tone: 'grey' };
  return (
    <span className={`badge badge-${s.tone}`} title={STATUS_HELP[status] || ''}>
      {s.label}
    </span>
  );
}
