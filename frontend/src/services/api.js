import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("medicore_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const requestUrl = String(error.config?.url || "");
    const isAuthAttempt = requestUrl.includes("/auth/login") || requestUrl.includes("/auth/register");
    if (status === 401 && !isAuthAttempt && localStorage.getItem("medicore_token")) {
      localStorage.removeItem("medicore_token");
      window.dispatchEvent(new CustomEvent("medicore:auth-expired"));
    }
    return Promise.reject(error);
  }
);

export default api;
