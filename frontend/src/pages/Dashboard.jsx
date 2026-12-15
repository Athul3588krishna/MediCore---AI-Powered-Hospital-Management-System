import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bot, Calendar, Clock, FileText, Receipt, Stethoscope, Users } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import { useRealtime } from "../hooks/useRealtime";

const statusColors = {
  pending: "bg-amber-50 text-amber-700",
  confirmed: "bg-teal-50 text-teal-700",
  completed: "bg-emerald-50 text-emerald-700",
  cancelled: "bg-slate-100 text-slate-600",
};

export default function Dashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState({ doctors: 0, appointments: 0, invoices: 0, records: 0, patients: 0 });
  const [recentAppointments, setRecentAppointments] = useState([]);
  const [liveQueue, setLiveQueue] = useState([]);

  const isStaff = user?.role === "doctor" || user?.role === "admin";

  const loadDashboard = () => {
    const requests = [
      api.get("/doctors"),
      api.get("/appointments"),
      api.get("/invoices"),
      api.get("/records"),
      isStaff ? api.get("/patients") : Promise.resolve({ data: [] }),
      api.get("/appointments/queue"),
    ];

    Promise.allSettled(requests).then(([docs, appts, invs, recs, pats, queueRes]) => {
      const apptList = appts.status === "fulfilled" ? appts.value.data : [];
      setRecentAppointments(apptList.slice(0, 5));
      setLiveQueue(queueRes.status === "fulfilled" ? queueRes.value.data.queue || [] : []);
      setStats({
        doctors: docs.status === "fulfilled" ? docs.value.data.length : 0,
        appointments: apptList.length,
        invoices: invs.status === "fulfilled" ? invs.value.data.length : 0,
        records: recs.status === "fulfilled" ? recs.value.data.length : 0,
        patients: pats.status === "fulfilled" ? pats.value.data.length : 0,
      });
    });
  };

  useEffect(() => {
    loadDashboard();
  }, [isStaff]);

  useRealtime((evt) => {
    if (["queue:updated", "invoice:updated"].includes(evt.type)) {
      loadDashboard();
    }
  });

  const cards = [
    { label: "Available Doctors", value: stats.doctors, to: "/doctors", icon: Stethoscope, color: "text-teal-700 bg-teal-50" },
    { label: "Appointments", value: stats.appointments, to: "/appointments", icon: Calendar, color: "text-blue-700 bg-blue-50" },
    { label: "Medical Records", value: stats.records, to: "/records", icon: FileText, color: "text-purple-700 bg-purple-50" },
    { label: "Invoices", value: stats.invoices, to: "/billing", icon: Receipt, color: "text-amber-700 bg-amber-50" },
  ];

  if (isStaff) {
    cards.push({ label: "Patients", value: stats.patients, to: "/patients", icon: Users, color: "text-emerald-700 bg-emerald-50" });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Welcome, {user?.name}</h1>
        <p className="text-sm text-slate-500">Overview of your MediCore AI hospital portal.</p>
      </div>

      <div className={`grid gap-4 sm:grid-cols-2 ${isStaff ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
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
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-teal-700" />
            <h2 className="font-semibold text-slate-900">Today&apos;s Live OPD Queue</h2>
          </div>
          <Link to="/appointments" className="text-sm font-medium text-teal-700 hover:underline">
            Manage visits
          </Link>
        </div>

        {liveQueue.length === 0 ? (
          <p className="text-sm text-slate-500">No active OPD tokens for today.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {liveQueue.slice(0, 6).map((q) => (
              <div key={q._id} className="rounded-lg border border-teal-100 bg-teal-50/40 p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-teal-800">Token #{q.tokenNumber}</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs capitalize text-slate-700">
                    {q.visitType === "video" ? "Video" : "OPD"} • {q.status}
                  </span>
                </div>
                <p className="mt-1 font-medium text-slate-900">{isStaff ? q.patientName : q.doctorName}</p>
                <p className="text-xs text-slate-500">
                  {q.timeSlot} • Queue Pos: #{q.position} (~{q.estimatedWaitMinutes} min wait)
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Recent Appointments</h2>
          <Link to="/appointments" className="text-sm font-medium text-teal-700 hover:underline">
            View all
          </Link>
        </div>

        {recentAppointments.length === 0 ? (
          <p className="text-sm text-slate-500">No appointments scheduled yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentAppointments.map((appt) => (
              <div key={appt._id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-medium text-slate-900">
                    {isStaff ? appt.patient?.user?.name || "Patient" : appt.doctor?.user?.name || "Doctor"}
                  </p>
                  <p className="text-xs text-slate-500">
                    {new Date(appt.date).toLocaleDateString()} at {appt.timeSlot}
                    {appt.reason ? ` — ${appt.reason}` : ""}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                    statusColors[appt.status] || "bg-slate-100 text-slate-600"
                  }`}
                >
                  {appt.status}
                </span>
              </div>
            ))}
          </div>
        )}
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
