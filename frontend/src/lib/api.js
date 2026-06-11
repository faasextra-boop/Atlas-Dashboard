import axios from "axios";

const BASE = process.env.REACT_APP_BACKEND_URL;
export const API_BASE = `${BASE}/api`;
export const AUTH_TOKEN_KEY = "atlas-auth-token";

export const getAuthToken = () => {
  try { return sessionStorage.getItem(AUTH_TOKEN_KEY); } catch { return null; }
};
export const setAuthToken = (token) => {
  try {
    if (token) sessionStorage.setItem(AUTH_TOKEN_KEY, token);
    else sessionStorage.removeItem(AUTH_TOKEN_KEY);
  } catch { /* ignore */ }
};

export const api = axios.create({
  baseURL: API_BASE,
  // No cookies — strict login every browser session via sessionStorage Bearer token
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
