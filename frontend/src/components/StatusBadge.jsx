const STYLES = {
  packed: 'bg-emerald-100 text-emerald-800',
  unpacked: 'bg-amber-100 text-amber-800',
  'in-transit': 'bg-sky-100 text-sky-800',
};

export default function StatusBadge({ status }) {
  const className = STYLES[status] || 'bg-slate-100 text-slate-700';
  return <span className={`badge ${className}`}>{status}</span>;
}
