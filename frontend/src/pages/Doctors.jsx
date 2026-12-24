import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CalendarPlus, Clock } from "lucide-react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";

export default function Doctors() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState([]);
  const [search, setSearch] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const params = {};
    if (search.trim()) params.search = search.trim();
    if (availableOnly) params.available = "true";

    api
      .get("/doctors", { params })
      .then((res) => setDoctors(res.data))
      .catch(() => setDoctors([]))
      .finally(() => setLoading(false));
  }, [search, availableOnly]);

  const currentUserId = user?.id || user?._id;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Doctors</h1>
          <p className="text-sm text-slate-500">Browse specialists, availability schedules, and consultation fees.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={availableOnly}
              onChange={(e) => setAvailableOnly(e.target.checked)}
              className="rounded border-slate-300 text-teal-600 focus:ring-teal-600"
            />
            Available only
          </label>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or specialization..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none sm:w-64"
          />
        </div>
      </div>

      {loading ? (
        <p className="text-sm text-slate-500">Loading doctors...</p>
      ) : doctors.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No doctors found.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {doctors.map((doc) => {
            const isOwnProfile = currentUserId && doc.user?._id === currentUserId;
            return (
              <div key={doc._id} className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <h2 className="font-semibold text-slate-900">{doc.user?.name || "Doctor"}</h2>
                        {doc.isVerified !== false && (
                          <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700">
                            Verified
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-teal-700">{doc.specialization}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        doc.isAvailable ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {doc.isAvailable ? "Available" : "Unavailable"}
                    </span>
                  </div>

                  <p className="mt-2 text-sm text-slate-600">{doc.qualification || "MBBS, MD"}</p>
                  {doc.bio && <p className="mt-2 text-xs text-slate-500">{doc.bio}</p>}

                  {Array.isArray(doc.availability) && doc.availability.length > 0 && (
                    <div className="mt-3 space-y-1 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
                      <div className="flex items-center gap-1 font-medium text-slate-700">
                        <Clock className="h-3.5 w-3.5 text-teal-700" />
                        Schedule
                      </div>
                      {doc.availability.map((slot, idx) => (
                        <div key={idx} className="flex justify-between">
                          <span>{slot.day}</span>
                          <span>
                            {slot.startTime} - {slot.endTime}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-slate-500">{doc.experienceYears || 0} yrs exp</span>
                    <span className="font-semibold text-slate-900">₹{doc.consultationFee}</span>
                  </div>

                  {isOwnProfile ? (
                    <Link
                      to="/profile"
                      className="block w-full rounded-lg border border-teal-600 py-2 text-center text-xs font-medium text-teal-700 hover:bg-teal-50"
                    >
                      Manage My Schedule & Profile
                    </Link>
                  ) : (
                    doc.isAvailable && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate("/appointments", {
                            state: { doctorId: doc._id, openBooking: user?.role === "admin" },
                          })
                        }
                        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-600 py-2 text-xs font-medium text-white hover:bg-teal-700"
                      >
                        <CalendarPlus className="h-3.5 w-3.5" />
                        Book Appointment
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
