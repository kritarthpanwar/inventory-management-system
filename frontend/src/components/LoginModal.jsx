import { useEffect, useState } from 'react';
import { GoogleLogin } from '@react-oauth/google';
import { authApi } from '../api.js';
import { saveSession } from '../auth.js';

export default function LoginModal({ open, onClose, onLoggedIn }) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) {
      setError(null);
      setBusy(false);
    }
  }, [open]);

  // Close the modal when the user presses Escape.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const handleSuccess = async (credentialResponse) => {
    setError(null);
    const credential = credentialResponse?.credential;
    if (!credential) {
      setError('Google did not return a credential. Try again.');
      return;
    }
    setBusy(true);
    try {
      const data = await authApi.google(credential);
      saveSession({ token: data.access_token, user: data.user });
      onLoggedIn?.(data.user);
      onClose?.();
    } catch (err) {
      setError(err.message || 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleError = () => {
    // GoogleLogin's onError fires for popup-blocked / cancelled / unknown
    // failures. We can't get a richer reason from Google here.
    setError(
      `Sign-in failed. Most often this means "${origin}" is not listed under ` +
        '"Authorized JavaScript origins" for your OAuth client in Google Cloud Console.'
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="login-modal-title" className="text-lg font-semibold text-slate-900">
              Sign in
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Use your Google account. The app works without signing in too.
            </p>
          </div>
          <button
            type="button"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            onClick={onClose}
            aria-label="Close"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="mt-6 flex flex-col items-center gap-4">
          {!clientId ? (
            <div className="w-full rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <strong>VITE_GOOGLE_CLIENT_ID is not set.</strong> Add it to
              <code className="mx-1 rounded bg-amber-100 px-1">frontend/.env.local</code>
              and restart <code>npm run dev</code>.
            </div>
          ) : (
            <GoogleLogin
              onSuccess={handleSuccess}
              onError={handleError}
              theme="filled_blue"
              size="large"
              text="signin_with"
              shape="rectangular"
              width="320"
            />
          )}

          {busy && <p className="text-xs text-slate-500">Verifying with the server...</p>}
          {error && (
            <div className="w-full rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {error}
            </div>
          )}

          <details className="w-full text-xs text-slate-500">
            <summary className="cursor-pointer select-none">Button does nothing when clicked?</summary>
            <div className="mt-2 space-y-1">
              <p>
                Add this exact origin to your OAuth client in Google Cloud Console under
                <em> Authorized JavaScript origins</em>:
              </p>
              <code className="block rounded bg-slate-100 px-2 py-1 text-slate-700">{origin}</code>
              <p>Then wait ~30 seconds and reload this page.</p>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
