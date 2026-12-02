// src/services/api.js: one axios instance for the whole app.
// The backend always answers { success, message, data?, errors? }.
import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api/v1',
  headers: { 'Content-Type': 'application/json' },
});

// Unwrap errors into a plain Error with the backend's message.
api.interceptors.response.use(
  (res) => res,
  (err) => {
    const message = err.response?.data?.message || err.message || 'Something went wrong';
    const error = new Error(message);
    error.status = err.response?.status;
    error.errors = err.response?.data?.errors;
    return Promise.reject(error);
  }
);
