import { useEffect, useState } from "react";
import api from "../services/api";

export default function Appointments() {
  const [appointments, setAppointments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [form, setForm] = useState({ doctorId: "", date: "", timeSlot: "10:00 AM", reason: "" });
  const [message, setMessage] = useState("");

  const loadData = () => {
    api.get("/appointments").then((res) => setAppointments(res.data)).catch(() => {});
    api.get("/doctors").then((res) => setDoctors(res.data)).catch(() => {});
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleBook = async (e) => {
    e.preventDefault();
    setMessage("");
    try {
      await api.post("/appointments", form);
      setForm({ doctorId: "", date: "", timeSlot: "10:00 AM", reason: "" });
      setMessage("Appointment booked successfully.");
      loadData();
    } catch (err) {
      setMessage(err.response?.data?.message || "Failed to book appointment.");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Appointments</h1>
        <p className="text-sm text-slate-500">Schedule and track your appointments.</p>
      </div>

      <form onSubmit={handleBook} className="grid gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:grid-cols-4">
        <select
          required
          value={form.doctorId}
          onChange={(e) => setForm((p) => ({ ...p, doctorId: e.target.value }))}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="">Select Doctor</option>
          {doctors.map((d) => (
            <option key={d._id} value={d._id}>
              {d.user?.name} ({d.specialization})
            </option>
          ))}
        </select>
        <input
          type="date"
          required
          value={form.date}
          onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          type="text"
          required
          value={form.timeSlot}
          onChange={(e) => setForm((p) => ({ ...p, timeSlot: e.target.value }))}
          placeholder="10:00 AM"
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">
          Book Appointment
        </button>
      </form>

      {message && <p className="text-sm text-teal-700">{message}</p>}

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-medium">Doctor</th>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Time</th>
              <th className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {appointments.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                  No appointments yet.
                </td>
              </tr>
            ) : (
              appointments.map((appt) => (
                <tr key={appt._id}>
                  <td className="px-4 py-3">{appt.doctor?.user?.name || "Doctor"}</td>
                  <td className="px-4 py-3">{new Date(appt.date).toLocaleDateString()}</td>
                  <td className="px-4 py-3">{appt.timeSlot}</td>
                  <td className="px-4 py-3 capitalize">{appt.status}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
