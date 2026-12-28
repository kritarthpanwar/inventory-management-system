import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { authApi, floorsApi, itemsApi, STATUSES } from './api.js';
import { clearSession, loadSession, saveSession } from './auth.js';
import { takeGoogleSignInResult } from './googleSignIn.js';
import FloorPanel from './components/FloorPanel.jsx';
import HomeMenu from './components/HomeMenu.jsx';
import ItemForm from './components/ItemForm.jsx';
import ItemTable from './components/ItemTable.jsx';
import LoginModal from './components/LoginModal.jsx';

// How often an open tab checks for changes made by other residents. Each poll
// is a conditional GET, so it costs a tiny 304 unless something changed.
const POLL_MS = 4000;
const FLOOR_POLL_MS = 20000;

// Remembers that a user picked "Just me" on the home menu, so it isn't shown
// every visit. Kept per user in case several people share a computer.
const personalKey = (user) => `inventory.personalList.${user?.id ?? user?.email}`;

export default function App() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [duplicate, setDuplicate] = useState(null);
  const [lastSync, setLastSync] = useState(null);

  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [editing, setEditing] = useState(null);
  const [formNonce, setFormNonce] = useState(0);

  const [session, setSession] = useState(() => loadSession());
  const [loginOpen, setLoginOpen] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  const [floor, setFloor] = useState(null);
  // False until /floors/me has answered, so the home menu doesn't flash for
  // people who are already in a group.
  const [floorLoaded, setFloorLoaded] = useState(false);
  const [floorBusy, setFloorBusy] = useState(false);

  const [personalChosen, setPersonalChosen] = useState(false);
  const [homeStep, setHomeStep] = useState('choose');

  useEffect(() => {
    setPersonalChosen(Boolean(session && localStorage.getItem(personalKey(session.user))));
    setHomeStep('choose');
  }, [session]);

  const choosePersonal = useCallback(
    (chosen) => {
      setPersonalChosen(chosen);
      if (!session) return;
      if (chosen) localStorage.setItem(personalKey(session.user), '1');
      else localStorage.removeItem(personalKey(session.user));
    },
    [session],
  );

  const etagRef = useRef(null);
  const requestRef = useRef(0);

  // Finish a Google sign-in when Google sends this tab back with a token.
  useEffect(() => {
    const result = takeGoogleSignInResult();
    if (!result) return;
    if (result.error) {
      setError(result.error);
      return;
    }
    setSigningIn(true);
    authApi
      .google({ credential: result.credential })
      .then((data) => {
        saveSession({ token: data.access_token, user: data.user });
        setSession(loadSession());
      })
      .catch((err) => setError(`Sign-in failed: ${err.message}`))
      .finally(() => setSigningIn(false));
  }, []);

  const handleAuthError = useCallback((err) => {
    // 401 means our cached session is stale (e.g. server restarted with a
    // new JWT_SECRET) -- drop it so the user can sign in again.
    if (err?.status !== 401) return false;
    clearSession();
    setSession(null);
    setItems([]);
    setFloor(null);
    setError('Your session expired. Please sign in again.');
    return true;
  }, []);

  const refresh = useCallback(async ({ silent = false } = {}) => {
    if (!session) {
      setItems([]);
      return;
    }
    const requestId = ++requestRef.current;
    if (!silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const res = await itemsApi.list(
        { category: categoryFilter, status: statusFilter },
        silent ? etagRef.current : null,
      );
      // A newer request (e.g. a filter change) started while this one ran.
      if (requestId !== requestRef.current) return;
      if (!res.notModified) {
        setItems(res.data);
        etagRef.current = res.etag;
      }
      setLastSync(new Date());
    } catch (err) {
      if (!handleAuthError(err) && !silent) setError(err.message || 'Failed to load items');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [categoryFilter, statusFilter, session, handleAuthError]);

  const loadFloor = useCallback(async () => {
    if (!session) {
      setFloor(null);
      setFloorLoaded(false);
      return;
    }
    try {
      setFloor(await floorsApi.me());
      setFloorLoaded(true);
    } catch (err) {
      handleAuthError(err);
    }
  }, [session, handleAuthError]);

  useEffect(() => {
    etagRef.current = null;
    refresh();
  }, [refresh]);

  useEffect(() => {
    loadFloor();
  }, [loadFloor]);

  // Live sync: poll while the tab is visible, and catch up as soon as it
  // becomes visible or focused again.
  useEffect(() => {
    if (!session) return undefined;
    const tick = () => {
      if (document.visibilityState === 'visible') refresh({ silent: true });
    };
    const itemsTimer = setInterval(tick, POLL_MS);
    const floorTimer = setInterval(() => {
      if (document.visibilityState === 'visible') loadFloor();
    }, FLOOR_POLL_MS);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(itemsTimer);
      clearInterval(floorTimer);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [session, refresh, loadFloor]);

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

  // Someone else saved the item you're editing since you opened it.
  const editingLatest = editing ? items.find((i) => i.id === editing.id) : null;
  const editingStale = Boolean(editingLatest && editingLatest.version > editing.version);

  const handleCreate = async (payload, { allowDuplicate = false } = {}) => {
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await itemsApi.create(payload, { allowDuplicate });
      setDuplicate(null);
      setFormNonce((n) => n + 1);
      await refresh({ silent: true });
      return true;
    } catch (err) {
      if (err.status === 409 && err.detail?.code === 'duplicate') {
        setDuplicate({ payload, message: err.detail.message });
      } else if (!handleAuthError(err)) {
        setError(err.message || 'Failed to add item');
      }
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async (payload) => {
    if (!editing) return false;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await itemsApi.update(editing.id, payload, editing.version);
      setEditing(null);
      await refresh({ silent: true });
      return true;
    } catch (err) {
      if (err.status === 409 && err.detail?.item) {
        // Load the winning copy into the form so nothing is lost silently.
        setEditing(err.detail.item);
        setNotice(`${err.detail.message} Their version is loaded below. Make your change again and save.`);
        refresh({ silent: true });
      } else if (err.status === 404) {
        setEditing(null);
        setError('Someone deleted this item while you were editing it.');
        refresh({ silent: true });
      } else if (!handleAuthError(err)) {
        setError(err.message || 'Failed to update item');
      }
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (item) => {
    const ok = window.confirm(`Delete "${item.name}"? This can't be undone.`);
    if (!ok) return;
    setError(null);
    setNotice(null);
    try {
      await itemsApi.remove(item.id, item.version);
      if (editing?.id === item.id) setEditing(null);
    } catch (err) {
      if (err.status === 409) setNotice(err.message);
      else if (err.status !== 404 && !handleAuthError(err)) setError(err.message || 'Failed to delete item');
    } finally {
      refresh({ silent: true });
    }
  };

  const changeFloor = async (action) => {
    setFloorBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await action();
      setFloor(result ?? null);
      setEditing(null);
      setDuplicate(null);
      setCategoryFilter('');
      setStatusFilter('');
      etagRef.current = null;
      await refresh();
    } catch (err) {
      if (!handleAuthError(err)) setError(err.message || 'Could not update your floor');
    } finally {
      setFloorBusy(false);
    }
  };

  const handleLeaveFloor = () => {
    const ok = window.confirm(
      `Leave "${floor?.name}"? Items stay with the group for everyone else, and your personal list comes back.`,
    );
    if (!ok) return;
    choosePersonal(true);
    changeFloor(() => floorsApi.leave());
  };

  const handleLogout = () => {
    clearSession();
    setSession(null);
    setItems([]);
    setFloor(null);
    setFloorLoaded(false);
    setEditing(null);
  };

  const userLabel = session?.user?.name || session?.user?.email;

  return (
    <div className="min-h-screen">
      <header className="print:hidden border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Dorm Inventory Manager</h1>
            <p className="text-sm text-slate-500">
              One live list for your floor, so nothing gets lost and nobody buys it twice.
            </p>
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
              <button type="button" className="btn-primary" onClick={() => setLoginOpen(true)} disabled={signingIn}>
                Sign in
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 print:max-w-none print:p-0">
        {error && (
          <div className="print:hidden rounded-md border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}
        {notice && (
          <div className="print:hidden flex items-start justify-between gap-4 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span>{notice}</span>
            <button type="button" className="text-amber-700 hover:underline" onClick={() => setNotice(null)}>Dismiss</button>
          </div>
        )}

        {!session ? (
          <SignInPrompt signingIn={signingIn} onSignIn={() => setLoginOpen(true)} />
        ) : !floorLoaded ? (
          <p className="py-10 text-center text-sm text-slate-500">Loading your lists...</p>
        ) : !floor && !personalChosen ? (
          <HomeMenu
            userName={session.user?.name}
            step={homeStep}
            onStepChange={setHomeStep}
            busy={floorBusy}
            onPersonal={() => choosePersonal(true)}
            onCreate={(name) => changeFloor(() => floorsApi.create(name))}
            onJoin={(code) => changeFloor(() => floorsApi.join(code))}
          />
        ) : (
          <>
            {/* Everything above the table is for editing, so it stays off the printout. */}
            <div className="flex flex-col gap-6 print:hidden">
              <FloorPanel
                floor={floor}
                busy={floorBusy}
                onLeave={handleLeaveFloor}
                onSwitchToGroup={() => {
                  choosePersonal(false);
                  setHomeStep('group');
                }}
              />

              {duplicate && (
                <div className="flex flex-col gap-3 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
                  <span>{duplicate.message} Add another one anyway?</span>
                  <div className="flex gap-2">
                    <button type="button" className="btn-secondary" onClick={() => setDuplicate(null)}>Don't add</button>
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={submitting}
                      onClick={() => handleCreate(duplicate.payload, { allowDuplicate: true })}
                    >
                      Add anyway
                    </button>
                  </div>
                </div>
              )}

              {editingStale && (
                <div className="flex flex-col gap-3 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    {editingLatest.updated_by || 'Someone'} just changed this item. Load their version before saving
                    so you don't work from an old copy.
                  </span>
                  <button type="button" className="btn-secondary" onClick={() => setEditing(editingLatest)}>
                    Load latest
                  </button>
                </div>
              )}

              <ItemForm
                key={editing?.id ?? `new-${formNonce}`}
                initialItem={editing}
                submitting={submitting}
                onSubmit={editing ? handleUpdate : handleCreate}
                onCancel={editing ? () => setEditing(null) : undefined}
              />
            </div>

            <section className="flex flex-col gap-4">
              <PrintHeading
                title={floor ? floor.name : 'Personal inventory'}
                count={items.length}
                category={categoryFilter}
                status={statusFilter}
                lastSync={lastSync}
              />
              <div className="print:hidden flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end sm:justify-between">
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
                <div className="flex flex-wrap items-center gap-2">
                  <SyncIndicator lastSync={lastSync} />
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => { setCategoryFilter(''); setStatusFilter(''); }}
                    disabled={!categoryFilter && !statusFilter}
                  >
                    Clear filters
                  </button>
                  <button type="button" className="btn-secondary" onClick={() => refresh()}>
                    Refresh
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => window.print()}
                    disabled={loading || !items.length}
                    title="Print the items shown below, with the current filters"
                  >
                    Print
                  </button>
                </div>
              </div>

              <ItemTable
                items={items}
                loading={loading}
                shared={Boolean(floor)}
                onEdit={(item) => {
                  setEditing(item);
                  setNotice(null);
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

      <footer className="print:hidden mx-auto max-w-6xl px-4 py-6 text-center text-xs text-slate-400">
        Built with FastAPI and React. Happy moving!
      </footer>

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
    </div>
  );
}

// Title block that only appears on paper (or in "Save as PDF").
function PrintHeading({ title, count, category, status, lastSync }) {
  const details = [
    `${count} ${count === 1 ? 'item' : 'items'}`,
    category && `Category: ${category}`,
    status && `Status: ${status}`,
    lastSync && `As of ${lastSync.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}`,
  ].filter(Boolean);
  return (
    <div className="hidden print:block">
      <h1 className="text-xl font-bold text-slate-900">{title}</h1>
      <p className="text-sm text-slate-600">{details.join(' · ')}</p>
    </div>
  );
}

function SyncIndicator({ lastSync }) {
  if (!lastSync) return null;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs text-emerald-800"
      title={`Checks for changes every ${POLL_MS / 1000}s while this tab is open`}
    >
      <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
      Live · synced {lastSync.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}
    </span>
  );
}

function SignInPrompt({ signingIn, onSignIn }) {
  if (signingIn) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-sm">
        <h2 className="text-lg font-semibold text-slate-800">Signing you in...</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
          This can take up to a minute if the server has been asleep.
        </p>
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center shadow-sm">
      <h2 className="text-lg font-semibold text-slate-800">Your inventory lives behind a sign-in</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
        Sign in with your Google account to keep a personal list, or join your floor's shared list with an
        invite code so everyone can see what's already been bought.
      </p>
      <button type="button" className="btn-primary mt-6" onClick={onSignIn}>
        Sign in with Google
      </button>
    </div>
  );
}
