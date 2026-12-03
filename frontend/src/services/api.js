// src/services/api.js: one axios instance for the whole app.
// The backend always answers { success, message, data?, errors? }.
import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/v1',
  headers: { 'Content-Type': 'application/json' },
});

// The API is protected by one password (APP_PASSWORD on the backend), kept in this browser.
const PASSWORD_KEY = 'naukri:password';
export const getPassword = () => localStorage.getItem(PASSWORD_KEY);
export const setPassword = (p) => localStorage.setItem(PASSWORD_KEY, p);
export const clearPassword = () => localStorage.removeItem(PASSWORD_KEY);

api.interceptors.request.use((cfg) => {
  const password = getPassword();
  if (password) cfg.headers.Authorization = `Bearer ${password}`;
  return cfg;
});

// Unwrap errors into a plain Error with the backend's message.
// 401 → tell <AuthGate> to show the login screen.
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) window.dispatchEvent(new Event('auth:required'));
    const message = err.response?.data?.message || err.message || 'Something went wrong';
    const error = new Error(message);
    error.status = err.response?.status;
    error.errors = err.response?.data?.errors;
    return Promise.reject(error);
  }
);
