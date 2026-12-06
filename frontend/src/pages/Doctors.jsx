import { useEffect, useState } from "react";
import api from "../services/api";

export default function Doctors() {
  const [doctors, setDoctors] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get("/doctors", { params: search ? { specialization: search } : {} })
      .then((res) => setDoctors(res.data))
      .catch(() => setDoctors([]))
      .finally(() => setLoading(false));
  }, [search]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Doctors</h1>
          <p className="text-sm text-slate-500">Browse specialists and consultation fees.</p>
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by specialization..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none sm:w-64"
        />
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Loading doctors...</p>
      ) : doctors.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No doctors found.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {doctors.map((doc) => (
            <div key={doc._id} className="rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="font-semibold text-slate-900">{doc.user?.name || "Doctor"}</h2>
                  <p className="text-sm text-teal-700">{doc.specialization}</p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    doc.isAvailable ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {doc.isAvailable ? "Available" : "Unavailable"}
                </span>
              </div>
              <p className="mt-3 text-sm text-slate-600">{doc.qualification || "MBBS, MD"}</p>
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
                <span className="text-slate-500">{doc.experienceYears || 0} yrs exp</span>
                <span className="font-semibold text-slate-900">₹{doc.consultationFee}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
