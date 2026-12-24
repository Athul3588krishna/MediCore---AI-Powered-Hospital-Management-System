import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Stethoscope } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function DoctorLogin() {
  const { user, login, logout } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (user?.role === "doctor") {
    return <Navigate to="/doctor" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email, password, "doctor");
      navigate("/doctor");
    } catch (err) {
      setError(err.response?.data?.message || "Doctor login failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-900 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-white p-8 shadow-lg">
        <div className="mb-6 flex items-center justify-between">
          <div className="flex items-center gap-2 text-teal-700">
            <Stethoscope className="h-7 w-7" />
            <h1 className="text-2xl font-bold">MediCore MD</h1>
          </div>
          <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700">
            Doctor Portal
          </span>
        </div>

        <h2 className="mb-1 text-lg font-semibold text-slate-900">Doctor Sign In</h2>
        <p className="mb-6 text-sm text-slate-500">
          Access your clinical schedule, patient records, and consultations.
        </p>

        {user && user.role !== "doctor" && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            Currently signed in as <span className="font-semibold capitalize">{user.role}</span>.{" "}
            <button type="button" onClick={logout} className="font-semibold underline">
              Sign out
            </button>{" "}
            to log in with a doctor account, or{" "}
            <Link to="/dashboard" className="font-semibold underline">
              return to dashboard
            </Link>
            .
          </div>
        )}

        {error && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Doctor Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              placeholder="doctor@medicore.com"
            />
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-sm font-medium text-slate-700">Password</label>
              <Link to="/forgot-password" className="text-xs font-medium text-teal-700 hover:underline">
                Forgot password?
              </Link>
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              placeholder="••••••••"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-teal-600 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {submitting ? "Signing in..." : "Sign in to Doctor Portal"}
          </button>
        </form>

        <div className="mt-6 space-y-2 border-t border-slate-100 pt-4 text-center text-sm text-slate-600">
          <p>
            New clinician?{" "}
            <Link to="/doctor/register" className="font-medium text-teal-700 hover:underline">
              Register as Doctor
            </Link>
          </p>
          <p className="text-xs text-slate-500">
            Patient or Admin?{" "}
            <Link to="/login" className="font-medium text-slate-700 hover:underline">
              Go to Main Login
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
