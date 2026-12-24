import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Activity, CheckCircle2, Lock } from "lucide-react";
import api from "../services/api";

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [doneRole, setDoneRole] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!token) {
      setError("Reset token is missing from the link.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post("/auth/reset-password", { token, password });
      setDoneRole(res.data.role || "patient");
    } catch (err) {
      setError(err.response?.data?.message || "Could not reset password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-2 text-teal-700">
          <Activity className="h-7 w-7" />
          <h1 className="text-2xl font-bold">MediCore AI</h1>
        </div>

        <div className="mb-4 flex items-center gap-2">
          <Lock className="h-5 w-5 text-slate-700" />
          <h2 className="text-lg font-semibold text-slate-900">Set New Password</h2>
        </div>

        {doneRole ? (
          <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-800">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-5 w-5" /> Password reset successful!
            </div>
            <p className="text-xs">You can now sign in with your new password.</p>
            <Link
              to={doneRole === "doctor" ? "/doctor/login" : "/login"}
              className="inline-flex rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              Go to {doneRole === "doctor" ? "Doctor Login" : "Sign In"}
            </Link>
          </div>
        ) : (
          <>
            {error && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">New Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  placeholder="At least 6 characters"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Confirm Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  placeholder="Repeat new password"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || !token}
                className="w-full rounded-lg bg-teal-600 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {submitting ? "Updating..." : "Update Password"}
              </button>
            </form>
            {!token && (
              <p className="mt-3 text-xs text-red-600">
                Missing token.{" "}
                <Link to="/forgot-password" className="underline">
                  Request a new reset link
                </Link>
                .
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
