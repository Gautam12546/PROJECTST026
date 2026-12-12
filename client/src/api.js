import axios from 'axios';

export const API_URL = (
  import.meta.env.VITE_API_URL || 'https://restro-27c7.onrender.com'
).replace(/\/+$/, '');

export const SITE_URL = (
  import.meta.env.VITE_SITE_URL || 'https://restro-zeta.vercel.app'
).replace(/\/+$/, '');

export const api = axios.create({
  baseURL: API_URL,
});

function clearTokenCookie() {
  document.cookie = 'token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
  document.cookie = 'token=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.config?._protected && error.response?.status === 401) {
      clearTokenCookie();
      if (window.location.pathname !== '/') {
        window.location.replace('/');
      }
    }
    return Promise.reject(error);
  }
);

export function authConfig(token, extraConfig = {}) {
  return {
    ...extraConfig,
    _protected: true,
    headers: {
      ...(extraConfig.headers || {}),
      Authorization: `Bearer ${token}`,
    },
  };
}
