import { useState } from 'react';
import { GoogleLogin } from '@react-oauth/google';
import { authApi } from '../api.js';
import { saveSession } from '../auth.js';

export default function LoginPage({ onLoggedIn }) {
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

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
    } catch (err) {
      setError(err.message || 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleError = () => {
    setError('Google sign-in was cancelled or blocked.');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-slate-900">Dorm Inventory Manager</h1>
          <p className="mt-2 text-sm text-slate-500">
            Sign in with your Google account to track every box, book, and gadget on the way to your new dorm.
          </p>
        </div>

        <div className="mt-8 flex flex-col items-center gap-4">
          <GoogleLogin
            onSuccess={handleSuccess}
            onError={handleError}
            theme="filled_blue"
            size="large"
            text="signin_with"
            shape="rectangular"
          />
          {busy && <p className="text-xs text-slate-500">Verifying with the server...</p>}
          {error && (
            <div className="w-full rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-center text-sm text-rose-800">
              {error}
            </div>
          )}
        </div>

        <p className="mt-8 text-center text-xs text-slate-400">
          We only use your Google account to identify you. No password is stored.
        </p>
      </div>
    </div>
  );
}
