import { Link } from "react-router-dom";
import { Activity, Bot, Calendar, FileText, ShieldCheck, Stethoscope } from "lucide-react";
import { useAuth } from "../context/AuthContext";

const features = [
  {
    title: "Doctor & Appointment Scheduling",
    description: "Browse specialists, check availability, and book or manage appointments effortlessly.",
    icon: Calendar,
  },
  {
    title: "Electronic Medical Records",
    description: "Centralized patient history, prescriptions, and lab reports accessible anytime.",
    icon: FileText,
  },
  {
    title: "AI Hospital Assistant",
    description: "RAG-powered chatbot for instant answers from hospital documents and policies.",
    icon: Bot,
  },
  {
    title: "Role-Based Access & Billing",
    description: "Dedicated portals for patients, doctors, and administrators with integrated invoicing.",
    icon: ShieldCheck,
  },
];

export default function Home() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-xl font-bold text-teal-700">
            <Activity className="h-6 w-6 animate-heartbeat" />
            <span>MediCore AI</span>
          </Link>

          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to="/dashboard"
                className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
              >
                Go to Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-lg px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-24">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700">
            <Stethoscope className="h-3.5 w-3.5" />
            AI-Powered Hospital Management System
          </span>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Hospital Operations, Organized in One Place
          </h1>
          <p className="mt-4 text-lg text-slate-600">
            Coordinate appointments, patient records, billing, and clinical staff from a single workspace with an
            integrated hospital assistant.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            {user ? (
              <Link
                to="/dashboard"
                className="rounded-xl bg-teal-600 px-6 py-3 text-sm font-semibold text-white shadow-xs hover:bg-teal-700"
              >
                Open Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/register"
                  className="rounded-xl bg-teal-600 px-6 py-3 text-sm font-semibold text-white shadow-xs hover:bg-teal-700"
                >
                  Create Patient / Doctor Account
                </Link>
                <Link
                  to="/login"
                  className="rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Sign In
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="mx-auto mt-16 max-w-5xl divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white sm:grid sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          {features.map(({ title, description, icon: Icon }, index) => (
            <div
              key={title}
              className={`flex items-start gap-4 p-6 ${index >= 2 ? "sm:border-t sm:border-slate-200" : ""}`}
            >
              <div className="shrink-0 rounded-lg bg-teal-50 p-2.5 text-teal-700">
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-semibold text-slate-900">{title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{description}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-6 text-center text-sm text-slate-500">
        © {new Date().getFullYear()} MediCore AI. All rights reserved.
      </footer>
    </div>
  );
}
