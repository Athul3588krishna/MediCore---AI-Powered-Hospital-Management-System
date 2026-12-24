import { createContext, useContext, useEffect, useState } from "react";
import api from "../services/api";

const AuthContext = createContext(null);

const clearUserChatHistory = (currentUser) => {
  try {
    const userId = currentUser?.id || currentUser?._id;
    if (userId) {
      localStorage.removeItem(`medicore_ai_chat_${userId}`);
    }
    localStorage.removeItem("medicore_ai_chat_guest");
  } catch {
    // ignore storage errors
  }
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshAuth = async () => {
    const res = await api.get("/auth/me");
    setUser(res.data.user);
    setProfile(res.data.profile || null);
    return res.data;
  };

  useEffect(() => {
    const handleExpired = () => {
      setUser(null);
      setProfile(null);
    };
    window.addEventListener("medicore:auth-expired", handleExpired);

    const token = localStorage.getItem("medicore_token");
    if (!token) {
      setLoading(false);
      return () => window.removeEventListener("medicore:auth-expired", handleExpired);
    }

    refreshAuth()
      .catch(() => {
        localStorage.removeItem("medicore_token");
        setUser(null);
        setProfile(null);
      })
      .finally(() => setLoading(false));

    return () => window.removeEventListener("medicore:auth-expired", handleExpired);
  }, []);

  const login = async (email, password, portal) => {
    const res = await api.post("/auth/login", { email, password, portal });
    localStorage.setItem("medicore_token", res.data.token);
    setUser(res.data.user);
    setProfile(res.data.profile || null);
    return res.data.user;
  };

  const register = async (payload) => {
    const res = await api.post("/auth/register", payload);
    localStorage.setItem("medicore_token", res.data.token);
    setUser(res.data.user);
    setProfile(res.data.profile || null);
    return res.data.user;
  };

  const logout = () => {
    clearUserChatHistory(user);
    localStorage.removeItem("medicore_token");
    setUser(null);
    setProfile(null);
  };

  return (
    <AuthContext.Provider value={{ user, profile, loading, login, register, logout, refreshAuth }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
