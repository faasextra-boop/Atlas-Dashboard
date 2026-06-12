import axios from "axios";

const BASE = process.env.REACT_APP_BACKEND_URL;
export const API_BASE = `${BASE}/api`;
export const AUTH_TOKEN_KEY = "atlas-auth-token";
export const AUTH_EXPIRY_KEY = "atlas-auth-expiry";
// Keep users signed in for 16 hours. Mirrors the backend JWT exp.
export const SESSION_MAX_AGE_MS = 16 * 60 * 60 * 1000;

export const getAuthToken = () => {
  try {
    const token = localStorage.getItem(AUTH_TOKEN_KEY);
    const exp = parseInt(localStorage.getItem(AUTH_EXPIRY_KEY) || "0", 10);
    if (!token || !exp || Date.now() > exp) {
      if (token) {
        // expired locally — wipe so the app forces a fresh sign-in
        localStorage.removeItem(AUTH_TOKEN_KEY);
        localStorage.removeItem(AUTH_EXPIRY_KEY);
      }
      return null;
    }
    return token;
  } catch { return null; }
};

export const setAuthToken = (token) => {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
      localStorage.setItem(AUTH_EXPIRY_KEY, String(Date.now() + SESSION_MAX_AGE_MS));
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
      localStorage.removeItem(AUTH_EXPIRY_KEY);
    }
  } catch { /* ignore */ }
};

export const api = axios.create({
  baseURL: API_BASE,
  // Bearer token from localStorage (16-hour session). No cookies.
  withCredentials: false,
});

api.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err?.response?.status === 401) {
      // Token invalid/expired → wipe it so the app forces a re-login
      setAuthToken(null);
    }
    return Promise.reject(err);
  }
);
