import { useState } from "react";
import { Link } from "react-router-dom";
import { Activity, KeyRound } from "lucide-react";
import api from "../services/api";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setResult(null);
    setSubmitting(true);
    try {
      const res = await api.post("/auth/forgot-password", { email });
      setResult(res.data);
    } catch (err) {
      setError(err.response?.data?.message || "Could not process password reset request.");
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
          <KeyRound className="h-5 w-5 text-slate-700" />
          <h2 className="text-lg font-semibold text-slate-900">Forgot Password</h2>
        </div>
        <p className="mb-6 text-sm text-slate-500">
          Enter your registered email address to generate a single-use password reset link (valid for 15 minutes).
        </p>

        {error && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        {result && (
          <div className="mb-4 space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
            <p>{result.message}</p>
            {result.demoResetUrl && (
              <div className="rounded border border-emerald-200 bg-white p-2.5 text-xs text-slate-700">
                <p className="mb-1.5 font-semibold text-slate-900">Demo Mode Reset Link (no SMTP configured):</p>
                <Link
                  to={result.demoResetUrl}
                  className="inline-flex rounded-lg bg-teal-600 px-3 py-1.5 font-medium text-white hover:bg-teal-700"
                >
                  Open Reset Password Page
                </Link>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-slate-700">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
              placeholder="name@example.com"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-teal-600 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {submitting ? "Generating link..." : "Send Reset Link"}
          </button>
        </form>

        <div className="mt-6 flex justify-between border-t border-slate-100 pt-4 text-xs text-slate-600">
          <Link to="/login" className="font-medium text-teal-700 hover:underline">
            Back to Patient/Admin Login
          </Link>
          <Link to="/doctor/login" className="font-medium text-slate-600 hover:underline">
            Doctor Portal
          </Link>
        </div>
      </div>
    </div>
  );
}
