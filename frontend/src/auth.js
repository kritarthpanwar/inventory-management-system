// Tiny localStorage-backed session helper.
//
// The JWT issued by the backend's POST /auth/google is stored under
// SESSION_KEY. We also cache the user object so we can render the header
// instantly on page load without waiting for /auth/me.

const SESSION_KEY = 'inventory.session';

export function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.token) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

export function getToken() {
  return loadSession()?.token ?? null;
}
