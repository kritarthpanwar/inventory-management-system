import { useState } from 'react';

// The bar above the list: the group's name and invite code, or a note that
// this is a personal list with a way back to the group options.
export default function FloorPanel({ floor, onLeave, onSwitchToGroup, busy }) {
  const [copied, setCopied] = useState(false);

  if (floor) {
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(floor.invite_code);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      } catch {
        /* clipboard blocked; the code is visible anyway */
      }
    };
    return (
      <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Group list</p>
          <h2 className="text-lg font-semibold text-slate-900">{floor.name}</h2>
          <p className="mt-1 text-sm text-slate-500">
            {floor.members.length} {floor.members.length === 1 ? 'resident' : 'residents'}:{' '}
            {floor.members.map((m) => m.name).join(', ')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600">Invite code</span>
          <code className="rounded-md bg-slate-100 px-3 py-1.5 font-mono text-sm tracking-widest text-slate-900">
            {floor.invite_code}
          </code>
          <button type="button" className="btn-secondary" onClick={copy}>
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" className="btn-secondary" onClick={onLeave} disabled={busy}>
            Leave group
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Personal list</p>
        <p className="mt-1 text-sm text-slate-500">Only you can see these items.</p>
      </div>
      <button type="button" className="btn-secondary" onClick={onSwitchToGroup} disabled={busy}>
        Switch to a group list
      </button>
    </section>
  );
}
