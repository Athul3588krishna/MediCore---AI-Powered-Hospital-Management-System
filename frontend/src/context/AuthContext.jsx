import { createContext, useContext, useEffect, useState } from "react";
import api from "../services/api";

const AuthContext = createContext(null);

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
    const token = localStorage.getItem("medicore_token");
    if (!token) {
      setLoading(false);
      return;
    }

    refreshAuth()
      .catch(() => {
        localStorage.removeItem("medicore_token");
        setUser(null);
        setProfile(null);
      })
      .finally(() => setLoading(false));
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
