import { useState } from 'react';

// First screen after signing in, for anyone not already in a group:
// pick a personal list or a group list, then join with a code or create a group.
export default function HomeMenu({ userName, step, onStepChange, onPersonal, onCreate, onJoin, busy }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const firstName = userName?.split(' ')[0];

  if (step === 'group') {
    return (
      <section className="mx-auto w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <button
          type="button"
          className="text-sm text-slate-500 hover:text-slate-800"
          onClick={() => onStepChange('choose')}
        >
          ← Back
        </button>
        <h2 className="mt-3 text-xl font-semibold text-slate-900">Group list</h2>
        <p className="mt-1 text-sm text-slate-500">Everyone in the group sees the same list, live.</p>

        <form
          className="mt-6"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.trim()) onJoin(code.trim());
          }}
        >
          <label className="label" htmlFor="home-code">Have an invite code?</label>
          <div className="flex gap-2">
            <input
              id="home-code"
              className="input flex-1 font-mono uppercase tracking-widest"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="ABCD2345"
              maxLength={16}
              autoFocus
            />
            <button type="submit" className="btn-primary" disabled={busy || !code.trim()}>Join</button>
          </div>
        </form>

        <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400">
          <span className="h-px flex-1 bg-slate-200" />
          No code?
          <span className="h-px flex-1 bg-slate-200" />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (name.trim()) onCreate(name.trim());
          }}
        >
          <label className="label" htmlFor="home-group-name">Create a group</label>
          <div className="flex gap-2">
            <input
              id="home-group-name"
              className="input flex-1"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Shell House 4th floor"
              maxLength={80}
            />
            <button type="submit" className="btn-secondary" disabled={busy || !name.trim()}>Create</button>
          </div>
          <p className="mt-2 text-xs text-slate-500">You'll get an invite code to share with the others.</p>
        </form>
      </section>
    );
  }

  return (
    <section className="mx-auto w-full max-w-2xl text-center">
      <h2 className="text-xl font-semibold text-slate-900">
        {firstName ? `Hi ${firstName}, who` : 'Who'} is this list for?
      </h2>
      <p className="mt-1 text-sm text-slate-500">You can switch later.</p>
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <button
          type="button"
          className="rounded-xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:border-brand-500 hover:shadow-md"
          onClick={onPersonal}
        >
          <span className="text-lg font-semibold text-slate-900">Just me</span>
          <span className="mt-1 block text-sm text-slate-500">A personal list only you can see.</span>
        </button>
        <button
          type="button"
          className="rounded-xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:border-brand-500 hover:shadow-md"
          onClick={() => onStepChange('group')}
        >
          <span className="text-lg font-semibold text-slate-900">A group</span>
          <span className="mt-1 block text-sm text-slate-500">
            One shared list for your floor, so nobody buys a second kettle.
          </span>
        </button>
      </div>
    </section>
  );
}
