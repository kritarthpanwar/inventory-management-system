// Thin wrapper around fetch() so swapping the backend URL is a one-line change.
//
// VITE_API_BASE_URL is read from .env. In local dev it defaults to "/api"
// which Vite proxies to the FastAPI server on port 8000. In production set it
// to your deployed API origin (e.g. https://your-service.onrender.com).

import { getToken } from './auth.js';

const BASE_URL = import.meta.env.VITE_API_BASE_URL || '/api';

async function request(path, { method = 'GET', body, query, auth = false, headers: extra, raw = false } = {}) {
  const url = new URL(`${BASE_URL}${path}`, window.location.origin);
  if (query) {
    Object.entries(query).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, value);
      }
    });
  }

  const headers = { 'Content-Type': 'application/json', ...extra };
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  // no-store: we handle ETag revalidation ourselves when polling.
  const init = { method, headers, cache: 'no-store' };
  if (body !== undefined) init.body = JSON.stringify(body);

  const response = await fetch(url.toString().replace(window.location.origin, ''), init);

  if (response.status === 304) return raw ? { notModified: true, etag: response.headers.get('ETag') } : null;

  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`;
    let detail;
    try {
      const data = await response.json();
      detail = data?.detail;
      if (typeof detail === 'string') message = detail;
      else if (detail?.message) message = detail.message;
      else if (detail) message = JSON.stringify(detail);
    } catch (_) {
      /* ignore non-JSON error bodies */
    }
    const error = new Error(message);
    error.status = response.status;
    // For 409s: { code: 'conflict' | 'duplicate', message, item }
    error.detail = typeof detail === 'object' ? detail : undefined;
    throw error;
  }

  const data = response.status === 204 ? null : await response.json();
  return raw ? { data, etag: response.headers.get('ETag') } : data;
}

export const itemsApi = {
  // Resolves to { notModified: true } when the list hasn't changed since `etag`,
  // otherwise { data: items, etag }.
  list: ({ category, status } = {}, etag) =>
    request('/items', {
      query: { category, status },
      auth: true,
      raw: true,
      headers: etag ? { 'If-None-Match': etag } : undefined,
    }),
  create: (item, { allowDuplicate = false } = {}) =>
    request('/items', { method: 'POST', body: { ...item, allow_duplicate: allowDuplicate }, auth: true }),
  // `version` is the copy the user was looking at; a stale one gets a 409.
  update: (id, item, version) =>
    request(`/items/${id}`, { method: 'PUT', body: { ...item, version }, auth: true }),
  remove: (id, version) => request(`/items/${id}`, { method: 'DELETE', query: { version }, auth: true }),
};

export const floorsApi = {
  me: () => request('/floors/me', { auth: true }),
  create: (name) => request('/floors', { method: 'POST', body: { name }, auth: true }),
  join: (inviteCode) => request('/floors/join', { method: 'POST', body: { invite_code: inviteCode }, auth: true }),
  leave: () => request('/floors/leave', { method: 'POST', auth: true }),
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
