import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FileText, Sparkles } from "lucide-react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";

export default function Patients() {
  const { user } = useAuth();
  const isDoctor = user?.role === "doctor";
  const location = useLocation();
  const recordsBase = location.pathname.startsWith("/doctor") ? "/doctor/records" : "/records";
  const [patients, setPatients] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [summaries, setSummaries] = useState({});
  const [summarizingId, setSummarizingId] = useState("");

  useEffect(() => {
    setLoading(true);
    api
      .get("/patients", { params: search.trim() ? { search: search.trim() } : {} })
      .then((res) => setPatients(res.data))
      .catch(() => setPatients([]))
      .finally(() => setLoading(false));
  }, [search]);

  const handleSummarize = async (patientId) => {
    setSummarizingId(patientId);
    try {
      const res = await api.post(`/ai/summarize-patient/${patientId}`);
      setSummaries((prev) => ({ ...prev, [patientId]: res.data }));
    } catch {
      setSummaries((prev) => ({ ...prev, [patientId]: { summary: "Could not load clinical briefing." } }));
    } finally {
      setSummarizingId("");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{isDoctor ? "My Booked Patients" : "Patients"}</h1>
          <p className="text-sm text-slate-500">
            {isDoctor
              ? "Patients who have booked appointments with you — review histories, AI briefings, and EMR records."
              : "View registered patient profiles, contact details, and administrative record links."}
          </p>
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, blood group..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none sm:w-64"
        />
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Loading patients...</p>
      ) : patients.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          {isDoctor ? "No patients have booked appointments with you yet." : "No patients found."}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {patients.map((pt) => (
            <div key={pt._id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-semibold text-slate-900">{pt.user?.name || "Patient"}</h2>
                    <p className="text-xs text-slate-500">{pt.user?.email}</p>
                    {pt.user?.phone && <p className="text-xs text-slate-500">{pt.user.phone}</p>}
                  </div>
                  {pt.bloodGroup && (
                    <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-700">
                      {pt.bloodGroup}
                    </span>
                  )}
                </div>

                <div className="space-y-1 pt-2 text-xs text-slate-600">
                  {pt.gender && (
                    <p className="capitalize">
                      <span className="font-medium text-slate-700">Gender:</span> {pt.gender}
                    </p>
                  )}
                  {pt.allergies?.length > 0 && (
                    <p>
                      <span className="font-medium text-slate-700">Allergies:</span> {pt.allergies.join(", ")}
                    </p>
                  )}
                  {pt.medicalHistory?.length > 0 && (
                    <p>
                      <span className="font-medium text-slate-700">History:</span> {pt.medicalHistory.join(", ")}
                    </p>
                  )}
                  {pt.emergencyContact?.name && (
                    <p>
                      <span className="font-medium text-slate-700">Emergency:</span> {pt.emergencyContact.name} (
                      {pt.emergencyContact.phone})
                    </p>
                  )}
                </div>

                {summaries[pt._id] && (
                  <div className="mt-2 rounded-lg border border-teal-200 bg-teal-50/50 p-2.5 text-xs text-slate-800">
                    <p className="whitespace-pre-wrap">{summaries[pt._id].summary}</p>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <Link
                  to={`${recordsBase}?patientId=${pt._id}`}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-700 hover:underline"
                >
                  <FileText className="h-3.5 w-3.5" />
                  Medical Records
                </Link>
                {isDoctor && (
                  <button
                    type="button"
                    onClick={() => handleSummarize(pt._id)}
                    disabled={summarizingId === pt._id}
                    className="inline-flex items-center gap-1 rounded border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100"
                  >
                    <Sparkles className="h-3 w-3" />
                    {summarizingId === pt._id ? "Summarizing..." : "AI Briefing"}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
