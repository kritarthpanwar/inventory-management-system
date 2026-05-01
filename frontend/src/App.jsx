import { useCallback, useEffect, useMemo, useState } from 'react';
import { itemsApi, STATUSES } from './api.js';
import { clearSession, loadSession } from './auth.js';
import ItemForm from './components/ItemForm.jsx';
import ItemTable from './components/ItemTable.jsx';
import LoginModal from './components/LoginModal.jsx';

export default function App() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [editing, setEditing] = useState(null);

  const [session, setSession] = useState(() => loadSession());
  const [loginOpen, setLoginOpen] = useState(false);

  const refresh = useCallback(async () => {
    if (!session) {
      setItems([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await itemsApi.list({ category: categoryFilter, status: statusFilter });
      setItems(data);
    } catch (err) {
      // 401 means our cached session is stale (e.g. server restarted with a
      // new JWT_SECRET) -- drop it so the user can sign in again.
      if (err.status === 401) {
        clearSession();
        setSession(null);
        setItems([]);
        setError('Your session expired. Please sign in again.');
      } else {
        setError(err.message || 'Failed to load items');
      }
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, statusFilter, session]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const categories = useMemo(() => {
    const set = new Set(items.map((i) => i.category).filter(Boolean));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const stats = useMemo(() => {
    const totals = { total: items.length, packed: 0, unpacked: 0 };
    items.forEach((item) => {
      if (totals[item.status] !== undefined) totals[item.status] += 1;
    });
    return totals;
  }, [items]);

  const handleCreate = async (payload) => {
    setSubmitting(true);
    setError(null);
    try {
      await itemsApi.create(payload);
      await refresh();
    } catch (err) {
      setError(err.message || 'Failed to add item');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (payload) => {
    if (!editing) return;
    setSubmitting(true);
    setError(null);
    try {
      await itemsApi.update(editing.id, payload);
      setEditing(null);
      await refresh();
    } catch (err) {
      setError(err.message || 'Failed to update item');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (item) => {
    const ok = window.confirm(`Delete "${item.name}"? This can't be undone.`);
    if (!ok) return;
    setError(null);
    try {
      await itemsApi.remove(item.id);
      if (editing?.id === item.id) setEditing(null);
      await refresh();
    } catch (err) {
      setError(err.message || 'Failed to delete item');
    }
  };

  const handleLogout = () => {
    clearSession();
    setSession(null);
    setItems([]);
    setEditing(null);
  };

  const userLabel = session?.user?.name || session?.user?.email;

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Dorm Inventory Manager</h1>
            <p className="text-sm text-slate-500">Keep track of every box, book, and gadget on the way to your new dorm.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            {session && (
              <>
                <span className="rounded-full bg-slate-100 px-3 py-1">Total: <strong>{stats.total}</strong></span>
                <span className="rounded-full bg-emerald-100 px-3 py-1 text-emerald-800">Packed: <strong>{stats.packed}</strong></span>
                <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-800">Unpacked: <strong>{stats.unpacked}</strong></span>
                <span
                  className="hidden sm:inline-block max-w-[180px] truncate rounded-full bg-brand-50 px-3 py-1 text-brand-700"
                  title={session.user?.email}
                >
                  {userLabel}
                </span>
                <button type="button" className="btn-secondary" onClick={handleLogout}>
                  Log out
                </button>
              </>
            )}
            {!session && (
              <button type="button" className="btn-primary" onClick={() => setLoginOpen(true)}>
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
        {error && (
          <div className="rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {!session ? (
          <SignInPrompt onSignIn={() => setLoginOpen(true)} />
        ) : (
          <>
            <ItemForm
              key={editing?.id ?? 'new'}
              initialItem={editing}
              submitting={submitting}
              onSubmit={editing ? handleUpdate : handleCreate}
              onCancel={editing ? () => setEditing(null) : undefined}
            />

            <section className="flex flex-col gap-4">
              <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end sm:justify-between">
                <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 sm:max-w-md">
                  <div>
                    <label className="label" htmlFor="category-filter">Filter by category</label>
                    <select
                      id="category-filter"
                      className="input"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                    >
                      <option value="">All categories</option>
                      {categories.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="label" htmlFor="status-filter">Filter by status</label>
                    <select
                      id="status-filter"
                      className="input"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                    >
                      <option value="">All statuses</option>
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => { setCategoryFilter(''); setStatusFilter(''); }}
                    disabled={!categoryFilter && !statusFilter}
                  >
                    Clear filters
                  </button>
                  <button type="button" className="btn-secondary" onClick={refresh}>
                    Refresh
                  </button>
                </div>
              </div>

              <ItemTable
                items={items}
                loading={loading}
                onEdit={(item) => {
                  setEditing(item);
                  if (typeof window !== 'undefined') {
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                }}
                onDelete={handleDelete}
              />
            </section>
          </>
        )}
      </main>

      <footer className="mx-auto max-w-6xl px-4 py-6 text-center text-xs text-slate-400">
        Built with FastAPI and React. Happy moving!
      </footer>

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => setSession(loadSession())}
      />
    </div>
  );
}

function SignInPrompt({ onSignIn }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
      <h2 className="text-lg font-semibold text-slate-800">Your inventory lives behind a sign-in</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
        Sign in with your Google account to start tracking your own boxes and items. Your list is
        private to you and only visible to your account.
      </p>
      <button type="button" className="btn-primary mt-6" onClick={onSignIn}>
        Sign in with Google
      </button>
    </div>
  );
}
