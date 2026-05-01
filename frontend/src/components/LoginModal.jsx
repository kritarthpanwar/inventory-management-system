import { useEffect, useState } from 'react';
import { useGoogleLogin } from '@react-oauth/google';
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

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  // Implicit flow opens a real popup window (not the FedCM/iframe button),
  // which is more reliable across browsers and gives us actionable errors.
  const login = useGoogleLogin({
    flow: 'implicit',
    onSuccess: async (tokenResponse) => {
      setError(null);
      const accessToken = tokenResponse?.access_token;
      if (!accessToken) {
        setError('Google did not return an access token. Try again.');
        return;
      }
      setBusy(true);
      try {
        const data = await authApi.google({ accessToken });
        saveSession({ token: data.access_token, user: data.user });
        onLoggedIn?.(data.user);
        onClose?.();
      } catch (err) {
        setError(err.message || 'Sign-in failed');
      } finally {
        setBusy(false);
      }
    },
    onError: (errorResponse) => {
      const detail =
        errorResponse?.error_description ||
        errorResponse?.error ||
        'Unknown error from Google.';
      setError(`Google sign-in failed: ${detail}`);
    },
    onNonOAuthError: (err) => {
      // Fires for popup_closed, popup_failed_to_open, etc.
      const map = {
        popup_failed_to_open:
          'Your browser blocked the Google sign-in popup. Click the blocked-popup ' +
            'icon at the right edge of the address bar (or your browser\'s site settings) ' +
            `and allow popups for ${origin}, then try again.`,
        popup_closed: 'You closed the Google sign-in window before finishing.',
        idpiframe_initialization_failed:
          `Google rejected this origin. Add "${origin}" to "Authorized JavaScript origins" ` +
            'on your OAuth client in Google Cloud Console.',
      };
      setError(map[err?.type] || `Sign-in error: ${err?.type || 'unknown'}`);
    },
  });

  if (!open) return null;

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
              and restart <code>npm run dev</code> (or set it in Vercel project settings and redeploy).
            </div>
          ) : (
            <button
              type="button"
              onClick={() => login()}
              disabled={busy}
              className="flex w-full items-center justify-center gap-3 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.99.66-2.25 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                <path fill="#FBBC05" d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.61z"/>
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z"/>
              </svg>
              {busy ? 'Signing in...' : 'Sign in with Google'}
            </button>
          )}

          {error && (
            <div className="w-full rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {error}
            </div>
          )}

          <details className="w-full text-xs text-slate-500">
            <summary className="cursor-pointer select-none">Button does nothing or popup blocked?</summary>
            <div className="mt-2 space-y-2">
              <p>
                <strong>1. Allow popups for this site.</strong> When you click "Sign in with Google",
                most browsers show a small "popup blocked" icon at the right edge of the address bar.
                Click it, choose "Always allow popups and redirects from {origin}", and click the
                button again.
              </p>
              <p>
                <strong>2. Authorize this origin in Google Cloud Console.</strong> Add the following
                under <em>Authorized JavaScript origins</em> for your OAuth client:
              </p>
              <code className="block break-all rounded bg-slate-100 px-2 py-1 text-slate-700">{origin}</code>
              <p>
                <strong>3. Still nothing?</strong> Open DevTools &rarr; Console while clicking. Lines
                starting with <code>[GSI_LOGGER]</code> contain the precise reason from Google.
              </p>
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
