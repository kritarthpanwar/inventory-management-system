// Google sign-in in the same tab, so it works even when pop-ups are blocked.
//
// 1. startGoogleSignIn() sends the whole page to Google's sign-in screen.
// 2. Google sends the browser back to REDIRECT_URI with a signed ID token in
//    the URL fragment (#id_token=...). The fragment never reaches any server.
// 3. takeGoogleSignInResult() reads it once on page load, wipes it from the
//    address bar, and checks `state` and `nonce` so a token can't be planted
//    by another site or replayed. The backend then verifies the token itself
//    (signature, expiry, audience) at POST /auth/google.
//
// REDIRECT_URI must be listed under "Authorized redirect URIs" on the OAuth
// client in Google Cloud Console, exactly as written (with the trailing slash).

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const STORAGE_KEY = 'inventory.googleSignIn';

export const REDIRECT_URI = `${window.location.origin}/`;

function randomString() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function startGoogleSignIn(clientId) {
  const state = randomString();
  const nonce = randomString();
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ state, nonce }));

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    response_type: 'id_token',
    scope: 'openid email profile',
    prompt: 'select_account',
    state,
    nonce,
  });
  window.location.assign(`${AUTH_URL}?${params}`);
}

function decodeJwtPayload(token) {
  const part = token.split('.')[1];
  if (!part) return null;
  const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  try {
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

const ERROR_MESSAGES = {
  access_denied: 'Google sign-in was cancelled.',
  interaction_required: 'Google needs you to finish signing in. Try again.',
};

let handled = false;

// Returns null when this page load isn't a return from Google, otherwise
// { credential } on success or { error } with a message to show.
// Only the first call per page load gets the result (React may run effects twice).
export function takeGoogleSignInResult() {
  if (handled) return null;
  handled = true;

  const hash = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
  const params = new URLSearchParams(hash);
  if (!params.has('id_token') && !params.has('error')) return null;

  // Get the token out of the address bar and history straight away.
  window.history.replaceState(null, '', window.location.pathname + window.location.search);

  let saved = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
  } catch {
    /* treated as missing below */
  }
  sessionStorage.removeItem(STORAGE_KEY);

  if (!saved?.state || params.get('state') !== saved.state) {
    return { error: "That sign-in didn't start from this tab, so it was ignored. Try signing in again." };
  }

  const error = params.get('error');
  if (error) {
    return { error: ERROR_MESSAGES[error] || `Google sign-in failed: ${error}` };
  }

  const credential = params.get('id_token');
  if (decodeJwtPayload(credential)?.nonce !== saved.nonce) {
    return { error: "Google's response didn't match this sign-in attempt. Try again." };
  }
  return { credential };
}
