import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarClock, CheckCircle2, ClipboardList, FileText, Users } from "lucide-react";
import api from "../services/api";
import { useRealtime } from "../hooks/useRealtime";

const statusBadge = {
  pending: "bg-amber-50 text-amber-700",
  confirmed: "bg-teal-50 text-teal-700",
  completed: "bg-emerald-50 text-emerald-700",
  cancelled: "bg-slate-100 text-slate-600",
};

export default function DoctorDashboard() {
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState("all");
  const [notesById, setNotesById] = useState({});
  const [feedback, setFeedback] = useState("");
  const [loading, setLoading] = useState(true);

  const loadDashboard = () => {
    setLoading(true);
    api
      .get("/doctors/me/dashboard")
      .then((res) => setData(res.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  useRealtime((evt) => {
    if (evt.type === "queue:updated") {
      loadDashboard();
    }
  });

  const toggleAvailability = async () => {
    if (!data?.doctor) return;
    try {
      await api.put(`/doctors/${data.doctor._id}`, { isAvailable: !data.doctor.isAvailable });
      setFeedback(`Status updated to ${!data.doctor.isAvailable ? "Available" : "Unavailable"}.`);
      loadDashboard();
    } catch (err) {
      setFeedback(err.response?.data?.message || "Failed to update availability.");
    }
  };

  const handleStatusChange = async (apptId, status) => {
    try {
      const payload = { status };
      if (notesById[apptId]?.trim()) {
        payload.notes = notesById[apptId].trim();
      }
      await api.patch(`/appointments/${apptId}`, payload);
      setFeedback(`Appointment updated to ${status}.`);
      loadDashboard();
    } catch (err) {
      setFeedback(err.response?.data?.message || "Could not update appointment.");
    }
  };

  if (loading && !data) {
    return <p className="text-sm text-slate-500">Loading Doctor Workspace...</p>;
  }

  const doctor = data?.doctor;
  const stats = data?.stats || { pending: 0, confirmed: 0, completed: 0, recordsCreated: 0, patientsCount: 0 };
  const appointments = (data?.appointments || []).filter((a) => filter === "all" || a.status === filter);

  const statCards = [
    { label: "Pending Requests", value: stats.pending, icon: CalendarClock, color: "text-amber-700 bg-amber-50" },
    { label: "Confirmed Visits", value: stats.confirmed, icon: CheckCircle2, color: "text-teal-700 bg-teal-50" },
    { label: "Completed Visits", value: stats.completed, icon: ClipboardList, color: "text-emerald-700 bg-emerald-50" },
    { label: "Records Created", value: stats.recordsCreated, icon: FileText, color: "text-purple-700 bg-purple-50" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wide text-teal-700">
            {doctor?.specialization || "Specialist"} • ₹{doctor?.consultationFee ?? 500} Consultation
          </span>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{doctor?.user?.name || "Doctor Workspace"}</h1>
          <p className="text-sm text-slate-500">
            {doctor?.qualification || "MBBS, MD"} • {doctor?.experienceYears || 0} yrs experience
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={toggleAvailability}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
              doctor?.isAvailable
                ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 hover:bg-emerald-100"
                : "bg-slate-100 text-slate-700 ring-1 ring-slate-300 hover:bg-slate-200"
            }`}
          >
            {doctor?.isAvailable ? "● Accepting Bookings" : "○ Unavailable"}
          </button>
          <Link
            to="/doctor/profile"
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Edit Schedule
          </Link>
        </div>
      </div>

      {doctor && doctor.isVerified === false && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-3.5 text-sm text-amber-900">
          <span className="font-semibold">Pending Admin Approval:</span> Your doctor profile is hidden from the patient
          directory and cannot receive bookings until an Administrator verifies your credentials. You can configure your
          profile and schedule in the meantime.
        </div>
      )}

      {feedback && <div className="rounded-lg bg-teal-50 px-4 py-2.5 text-sm text-teal-800">{feedback}</div>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5">
            <div>
              <p className="text-sm text-slate-500">{label}</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
            </div>
            <div className={`rounded-xl p-3 ${color}`}>
              <Icon className="h-6 w-6" />
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-semibold text-slate-900">Consultation Queue</h2>
            <p className="text-xs text-slate-500">Manage appointments assigned exclusively to you.</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["all", "pending", "confirmed", "completed"].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize ${
                  filter === tab ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-medium">Patient</th>
                <th className="px-4 py-3 font-medium">Date & Slot</th>
                <th className="px-4 py-3 font-medium">Reason & Notes</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {appointments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    No appointments in this view.
                  </td>
                </tr>
              ) : (
                appointments.map((appt) => (
                  <tr key={appt._id} className="align-top">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{appt.patient?.user?.name || "Patient"}</div>
                      <div className="text-xs text-slate-500">{appt.patient?.user?.phone || appt.patient?.user?.email}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div>{new Date(appt.date).toLocaleDateString()}</div>
                      <div className="text-xs text-slate-500">{appt.timeSlot}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{appt.reason || "General consultation"}</div>
                      {appt.notes && <div className="mt-1 text-xs text-slate-500">Note: {appt.notes}</div>}
                      {(appt.status === "pending" || appt.status === "confirmed") && (
                        <input
                          type="text"
                          value={notesById[appt._id] ?? ""}
                          onChange={(e) => setNotesById((p) => ({ ...p, [appt._id]: e.target.value }))}
                          placeholder="Add clinical note..."
                          className="mt-1.5 w-full rounded border border-slate-200 px-2 py-1 text-xs"
                        />
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                          statusBadge[appt.status] || "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {appt.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {appt.status === "pending" && (
                          <button
                            type="button"
                            onClick={() => handleStatusChange(appt._id, "confirmed")}
                            className="rounded bg-teal-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-700"
                          >
                            Confirm
                          </button>
                        )}
                        {(appt.status === "pending" || appt.status === "confirmed") && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleStatusChange(appt._id, "completed")}
                              className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                            >
                              Complete
                            </button>
                            <button
                              type="button"
                              onClick={() => handleStatusChange(appt._id, "cancelled")}
                              className="rounded border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                        {appt.patient?._id && (
                          <Link
                            to={`/doctor/records?patientId=${appt.patient._id}`}
                            className="rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            EMR
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-teal-50 p-3 text-teal-700">
            <Users className="h-6 w-6" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">Booked Patients & Records</h3>
            <p className="text-sm text-slate-500">
              {stats.patientsCount} booked patients — review histories, AI briefings, prescriptions, or attach lab reports.
            </p>
          </div>
        </div>
        <Link
          to="/doctor/patients"
          className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
        >
          Open Patients
        </Link>
      </div>
    </div>
  );
}
