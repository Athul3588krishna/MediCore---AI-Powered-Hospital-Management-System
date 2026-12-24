import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, Bot, Calendar, Clock, FileText, HeartHandshake, PhoneCall, Receipt, Stethoscope } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";

const modules = [
  {
    title: "Doctors & Teleconsult",
    description: "Find verified specialists, view live OPD schedules, and book in-person or video visits.",
    icon: Stethoscope,
  },
  {
    title: "Smart Appointments",
    description: "Schedule-synced slots, conflict prevention, rescheduling, and live OPD token queue tracking.",
    icon: Calendar,
  },
  {
    title: "EMR & PDF Prescriptions",
    description: "Access diagnoses, prescriptions, protected lab reports, and downloadable PDF summaries.",
    icon: FileText,
  },
  {
    title: "Automated Billing",
    description: "Itemized hospital invoices, multi-method payment settlement, and instant PDF receipts.",
    icon: Receipt,
  },
  {
    title: "Healthcare CRM & Support",
    description: "Inquiry callback capture, post-visit follow-up recalls, AI sentiment feedback, and helpdesk tickets.",
    icon: HeartHandshake,
  },
  {
    title: "Multimodal AI Assistant",
    description: "Symptom-to-department triage, hospital RAG Q&A, record explainers, and doctor clinical briefings.",
    icon: Bot,
  },
];

export default function Home() {
  const { user } = useAuth();
  const portalHome = user?.role === "doctor" ? "/doctor" : user?.role === "admin" ? "/admin" : "/dashboard";

  const [leadForm, setLeadForm] = useState({
    name: "",
    phone: "",
    email: "",
    department: "General Medicine",
    notes: "",
  });
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadFeedback, setLeadFeedback] = useState({ type: "", text: "" });
  const [doctorsPreview, setDoctorsPreview] = useState([]);

  useEffect(() => {
    api
      .get("/doctors", { params: { available: "true" } })
      .then((res) => setDoctorsPreview((res.data || []).slice(0, 4)))
      .catch(() => setDoctorsPreview([]));
  }, []);

  const handleLeadSubmit = async (e) => {
    e.preventDefault();
    setLeadSubmitting(true);
    setLeadFeedback({ type: "", text: "" });
    try {
      await api.post("/crm/leads", { ...leadForm, source: "web_form" });
      setLeadForm({ name: "", phone: "", email: "", department: "General Medicine", notes: "" });
      setLeadFeedback({
        type: "success",
        text: "Callback inquiry received! Our hospital care coordinator will reach out shortly.",
      });
    } catch (err) {
      setLeadFeedback({
        type: "error",
        text: err.response?.data?.message || "Could not submit inquiry. Please try again.",
      });
    } finally {
      setLeadSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-teal-700">
            <Activity className="h-5 w-5" />
            <span>MediCore AI</span>
          </Link>

          <div className="flex items-center gap-2">
            {user ? (
              <Link
                to={portalHome}
                className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
              >
                {user.role === "doctor" ? "Doctor Portal" : user.role === "admin" ? "Admin Console" : "Dashboard"}
              </Link>
            ) : (
              <>
                <Link
                  to="/doctor/login"
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Doctor Portal
                </Link>
                <Link
                  to="/login"
                  className="rounded-lg px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="rounded-lg bg-teal-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-teal-700"
                >
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-10 sm:px-6">
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="rounded-xl border border-slate-200 bg-white p-8 sm:p-10 lg:col-span-3">
            <span className="inline-block rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700">
              HMS + Healthcare CRM + RAG AI
            </span>
            <h1 className="mt-3 text-3xl font-bold text-slate-900">MediCore Hospital & Patient Care Portal</h1>
            <p className="mt-3 text-base text-slate-600">
              A unified role-based platform for patients, doctors, and hospital administrators—connecting inquiry
              management, live OPD scheduling, video teleconsultations, EMR, billing, and AI clinical assistance.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              {user ? (
                <Link
                  to={portalHome}
                  className="rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-700"
                >
                  {user.role === "doctor" ? "Open Doctor Portal" : user.role === "admin" ? "Open Admin Console" : "Go to Dashboard"}
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-teal-700"
                  >
                    Patient / Admin Sign In
                  </Link>
                  <Link
                    to="/doctor"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800"
                  >
                    <Stethoscope className="h-4 w-4 text-teal-400" />
                    Doctor Portal
                  </Link>
                  <Link
                    to="/register"
                    className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Create Patient Account
                  </Link>
                </>
              )}
            </div>
          </div>

          <form
            onSubmit={handleLeadSubmit}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2"
          >
            <div className="flex items-center gap-2">
              <PhoneCall className="h-4 w-4 text-teal-700" />
              <h2 className="font-semibold text-slate-900">Request a Callback / Checkup</h2>
            </div>
            <p className="text-xs text-slate-500">
              New visitor? Leave your details and our CRM care team will help schedule your visit.
            </p>

            {leadFeedback.text && (
              <div
                className={`rounded-lg px-3 py-2 text-xs ${
                  leadFeedback.type === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"
                }`}
              >
                {leadFeedback.text}
              </div>
            )}

            <input
              required
              value={leadForm.name}
              onChange={(e) => setLeadForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Your full name"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                required
                value={leadForm.phone}
                onChange={(e) => setLeadForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="Phone number"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="email"
                value={leadForm.email}
                onChange={(e) => setLeadForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="Email (optional)"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <select
              value={leadForm.department}
              onChange={(e) => setLeadForm((p) => ({ ...p, department: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="General Medicine">General Medicine</option>
              <option value="Cardiology">Cardiology</option>
              <option value="Orthopedics">Orthopedics</option>
              <option value="Pediatrics">Pediatrics</option>
              <option value="Neurology">Neurology</option>
              <option value="Health Checkup Package">Health Checkup Package</option>
            </select>
            <input
              value={leadForm.notes}
              onChange={(e) => setLeadForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Preferred time or inquiry notes..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={leadSubmitting}
              className="w-full rounded-lg bg-teal-600 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {leadSubmitting ? "Submitting..." : "Request Callback"}
            </button>
          </form>
        </div>

        {doctorsPreview.length > 0 && (
          <div>
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-slate-800">Meet Our Verified Specialists</h2>
                <p className="text-xs text-slate-500">Live OPD availability and consultation fees — sign in to book a slot.</p>
              </div>
              <Link
                to={user ? "/appointments" : "/login"}
                className="text-xs font-semibold text-teal-700 hover:underline"
              >
                {user ? "Book Appointment →" : "Sign in to Book →"}
              </Link>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {doctorsPreview.map((doc) => (
                <div key={doc._id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">{doc.user?.name || "Doctor"}</h3>
                      <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700">
                        Verified
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs font-medium text-teal-700">{doc.specialization}</p>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      {doc.qualification || "MBBS, MD"} • {doc.experienceYears || 0} yrs exp
                    </p>
                    {Array.isArray(doc.availability) && doc.availability.length > 0 && (
                      <p className="mt-2 inline-flex items-center gap-1 rounded bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600">
                        <Clock className="h-3 w-3 text-teal-600" />
                        {doc.availability.map((s) => s.day.slice(0, 3)).join(", ")}
                      </p>
                    )}
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
                    <span className="font-semibold text-slate-900">₹{doc.consultationFee}</span>
                    <Link
                      to={user ? "/appointments" : "/login"}
                      state={user ? { doctorId: doc._id, openBooking: user.role === "admin" } : undefined}
                      className="font-medium text-teal-700 hover:underline"
                    >
                      Book Visit
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div>
          <h2 className="mb-4 text-lg font-semibold text-slate-800">Platform Capabilities</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {modules.map(({ title, description, icon: Icon }) => (
              <div key={title} className="rounded-xl border border-slate-200 bg-white p-5">
                <div className="mb-3 flex items-center gap-2.5">
                  <Icon className="h-5 w-5 text-teal-700" />
                  <h3 className="font-semibold text-slate-900">{title}</h3>
                </div>
                <p className="text-sm text-slate-600">{description}</p>
              </div>
            ))}
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200 bg-white py-5 text-center text-sm text-slate-500">
        MediCore AI — Hospital Management, Healthcare CRM & RAG Platform
      </footer>
    </div>
  );
}
