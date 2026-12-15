import { useState } from 'react';

// Create, join, or leave a shared floor inventory.
export default function FloorPanel({ floor, onCreate, onJoin, onLeave, busy }) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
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
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Shared floor</p>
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
            Leave floor
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-base font-semibold text-slate-900">Share a list with your floor</h2>
      <p className="mt-1 text-sm text-slate-500">
        Everyone on a floor sees the same list live, so nobody buys a second kettle. Your personal list
        is kept and comes back if you leave.
      </p>
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onCreate(name.trim());
          }}
        >
          <div className="flex-1">
            <label className="label" htmlFor="floor-name">Start a floor</label>
            <input
              id="floor-name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Shell House 4th floor"
              maxLength={80}
            />
          </div>
          <button type="submit" className="btn-primary" disabled={busy || !name.trim()}>Create</button>
        </form>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) onJoin(code.trim());
          }}
        >
          <div className="flex-1">
            <label className="label" htmlFor="floor-code">Join with an invite code</label>
            <input
              id="floor-code"
              className="input font-mono uppercase tracking-widest"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="ABCD2345"
              maxLength={16}
            />
          </div>
          <button type="submit" className="btn-secondary" disabled={busy || !code.trim()}>Join</button>
        </form>
      </div>
    </section>
  );
}
