// Thin wrapper around fetch() so swapping the backend URL is a one-line change.
//
// VITE_API_BASE_URL is read from .env. In local dev it defaults to "/api"
// which Vite proxies to the FastAPI server on port 8000. In production set it
// to your deployed API origin (e.g. https://your-service.onrender.com).

import { getToken } from './auth.js';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

async function request(path, { method = 'GET', body, query, auth = false } = {}) {
  const url = new URL(`${BASE_URL}${path}`, window.location.origin);
  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, value);
      }
    });
  }

  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const init = { method, headers };
  if (body !== undefined) init.body = JSON.stringify(body);

  const response = await fetch(url.toString().replace(window.location.origin, ''), init);

  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`;
    try {
      const data = await response.json();
      if (data?.detail) message = typeof data.detail === 'string' ? data.detail : JSON.stringify(data.detail);
    } catch (_) {
      /* ignore non-JSON error bodies */
    }
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  if (response.status === 204) return null;
  return response.json();
}

export const itemsApi = {
  list: ({ category, status } = {}) =>
    request('/items', { query: { category, status }, auth: true }),
  create: (item) => request('/items', { method: 'POST', body: item, auth: true }),
  update: (id, item) => request(`/items/${id}`, { method: 'PUT', body: item, auth: true }),
  remove: (id) => request(`/items/${id}`, { method: 'DELETE', auth: true }),
};

export const authApi = {
  // Either { credential } (ID token from <GoogleLogin />) or { accessToken }
  // (from useGoogleLogin) is accepted -- we send only the one provided.
  google: ({ credential, accessToken }) => {
    const body = credential ? { credential } : { access_token: accessToken };
    return request('/auth/google', { method: 'POST', body });
  },
  me: () => request('/auth/me', { auth: true }),
};

export const STATUSES = ['packed', 'unpacked'];
