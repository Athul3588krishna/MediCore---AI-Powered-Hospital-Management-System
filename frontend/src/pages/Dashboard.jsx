import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Calendar, Stethoscope, Receipt, Bot } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

export default function Dashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState({ doctors: 0, appointments: 0, invoices: 0 });

  useEffect(() => {
    Promise.allSettled([
      api.get("/doctors"),
      api.get("/appointments"),
      api.get("/invoices"),
    ]).then(([docs, appts, invs]) => {
      setStats({
        doctors: docs.status === "fulfilled" ? docs.value.data.length : 0,
        appointments: appts.status === "fulfilled" ? appts.value.data.length : 0,
        invoices: invs.status === "fulfilled" ? invs.value.data.length : 0,
      });
    });
  }, []);

  const cards = [
    { label: "Available Doctors", value: stats.doctors, to: "/doctors", icon: Stethoscope, color: "text-teal-700 bg-teal-50" },
    { label: "Appointments", value: stats.appointments, to: "/appointments", icon: Calendar, color: "text-blue-700 bg-blue-50" },
    { label: "Invoices", value: stats.invoices, to: "/billing", icon: Receipt, color: "text-amber-700 bg-amber-50" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Welcome, {user?.name}</h1>
        <p className="text-sm text-slate-500">Overview of your MediCore AI hospital portal.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {cards.map(({ label, value, to, icon: Icon, color }) => (
          <Link
            key={label}
            to={to}
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-teal-300"
          >
            <div>
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
            </div>
            <div className={`rounded-xl p-3 ${color}`}>
              <Icon className="h-6 w-6" />
            </div>
          </Link>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-teal-50 p-3 text-teal-700">
              <Bot className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-semibold text-slate-900">MediCore AI Assistant</h2>
              <p className="text-sm text-slate-500">Ask questions about hospital departments, policies, and services.</p>
            </div>
          </div>
          <Link
            to="/ai-assistant"
            className="inline-flex items-center justify-center rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
          >
            Open Assistant
          </Link>
        </div>
      </div>
    </div>
  );
}
