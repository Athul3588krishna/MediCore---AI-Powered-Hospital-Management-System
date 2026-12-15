import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { CalendarClock, CheckCircle2, Clock, Sparkles, Stethoscope, Video, X } from "lucide-react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useRealtime } from "../hooks/useRealtime";

const statusBadge = {
  pending: "bg-amber-50 text-amber-700",
  confirmed: "bg-teal-50 text-teal-700",
  completed: "bg-emerald-50 text-emerald-700",
  cancelled: "bg-slate-100 text-slate-600",
};

const defaultSlots = ["09:00 AM", "10:00 AM", "11:30 AM", "02:00 PM", "03:30 PM", "05:00 PM"];

export default function Appointments() {
  const { user } = useAuth();
  const location = useLocation();
  const isStaff = user?.role === "doctor" || user?.role === "admin";

  const [appointments, setAppointments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [patients, setPatients] = useState([]);
  const [liveQueue, setLiveQueue] = useState([]);

  const [form, setForm] = useState({
    doctorId: location.state?.doctorId || "",
    patientId: "",
    date: "",
    timeSlot: "10:00 AM",
    visitType: "in_person",
    reason: "",
  });

  const [slotInfo, setSlotInfo] = useState(null);
  const [triageInput, setTriageInput] = useState("");
  const [triageResult, setTriageResult] = useState(null);
  const [triaging, setTriaging] = useState(false);

  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleForm, setRescheduleForm] = useState({ date: "", timeSlot: "10:00 AM" });

  const [videoAppt, setVideoAppt] = useState(null);
  const [completeTarget, setCompleteTarget] = useState(null);
  const [consultForm, setConsultForm] = useState({
    diagnosis: "",
    symptomsText: "",
    medication: "",
    dosage: "",
    frequency: "Twice daily",
    duration: "5 days",
    notes: "",
    autoInvoice: true,
    followUpDays: "14",
  });

  const [notesById, setNotesById] = useState({});
  const [feedback, setFeedback] = useState({ type: "", text: "" });
  const [submitting, setSubmitting] = useState(false);

  const loadData = () => {
    api.get("/appointments").then((res) => setAppointments(res.data)).catch(() => {});
    api.get("/appointments/queue").then((res) => setLiveQueue(res.data.queue || [])).catch(() => {});
    api.get("/doctors", { params: { available: "true" } }).then((res) => setDoctors(res.data)).catch(() => {});
    if (isStaff) {
      api.get("/patients").then((res) => setPatients(res.data)).catch(() => {});
    }
  };

  useEffect(() => {
    loadData();
  }, [isStaff]);

  useRealtime((evt) => {
    if (evt.type === "queue:updated") {
      loadData();
    }
  });

  useEffect(() => {
    if (!form.doctorId || !form.date) {
      setSlotInfo(null);
      return;
    }
    api
      .get("/appointments/slots", { params: { doctorId: form.doctorId, date: form.date } })
      .then((res) => {
        setSlotInfo(res.data);
        if (res.data.availableSlots?.length > 0 && !res.data.availableSlots.includes(form.timeSlot)) {
          setForm((p) => ({ ...p, timeSlot: res.data.availableSlots[0] }));
        }
      })
      .catch(() => setSlotInfo(null));
  }, [form.doctorId, form.date]);

  const handleTriage = async (e) => {
    e.preventDefault();
    if (!triageInput.trim()) return;
    setTriaging(true);
    try {
      const res = await api.post("/ai/triage", { symptoms: triageInput.trim() });
      setTriageResult(res.data);
    } catch {
      setFeedback({ type: "error", text: "Could not run symptom triage." });
    } finally {
      setTriaging(false);
    }
  };

  const handleBook = async (e) => {
    e.preventDefault();
    setFeedback({ type: "", text: "" });
    setSubmitting(true);
    try {
      await api.post("/appointments", form);
      setForm({ doctorId: "", patientId: "", date: "", timeSlot: "10:00 AM", visitType: "in_person", reason: "" });
      setSlotInfo(null);
      setFeedback({ type: "success", text: "Appointment booked successfully with live OPD token assigned." });
      loadData();
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || "Failed to book appointment." });
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (id, status) => {
    setFeedback({ type: "", text: "" });
    try {
      const payload = { status };
      if (isStaff && notesById[id] !== undefined && notesById[id].trim()) {
        payload.notes = notesById[id].trim();
      }
      await api.patch(`/appointments/${id}`, payload);
      setFeedback({ type: "success", text: `Appointment marked as ${status}.` });
      loadData();
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || "Could not update appointment." });
    }
  };

  const handleReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    setFeedback({ type: "", text: "" });
    try {
      await api.patch(`/appointments/${rescheduleTarget._id}/reschedule`, rescheduleForm);
      setRescheduleTarget(null);
      setFeedback({ type: "success", text: "Appointment rescheduled successfully." });
      loadData();
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || "Failed to reschedule appointment." });
    }
  };

  const handleCompleteConsultation = async (e) => {
    e.preventDefault();
    if (!completeTarget) return;
    setFeedback({ type: "", text: "" });
    try {
      const prescriptions =
        consultForm.medication.trim() && consultForm.dosage.trim()
          ? [
              {
                medication: consultForm.medication.trim(),
                dosage: consultForm.dosage.trim(),
                frequency: consultForm.frequency.trim(),
                duration: consultForm.duration.trim(),
              },
            ]
          : [];
      await api.post(`/appointments/${completeTarget._id}/complete-consultation`, {
        diagnosis: consultForm.diagnosis,
        symptoms: consultForm.symptomsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        prescriptions,
        notes: consultForm.notes,
        autoInvoice: consultForm.autoInvoice,
        followUpDays: consultForm.followUpDays ? Number(consultForm.followUpDays) : undefined,
      });
      setCompleteTarget(null);
      setConsultForm({
        diagnosis: "",
        symptomsText: "",
        medication: "",
        dosage: "",
        frequency: "Twice daily",
        duration: "5 days",
        notes: "",
        autoInvoice: true,
        followUpDays: "14",
      });
      setFeedback({
        type: "success",
        text: "Consultation completed! EMR, itemized invoice, and follow-up recall updated.",
      });
      loadData();
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || "Could not complete consultation." });
    }
  };

  const todayStr = new Date().toISOString().split("T")[0];
  const slotsToRender = slotInfo?.allSlots?.length ? slotInfo.allSlots : defaultSlots;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Appointments, Live Queue & Teleconsultation</h1>
        <p className="text-sm text-slate-500">
          AI symptom triage, schedule-synced booking, live OPD tokens, video rooms, and one-click consultation completion.
        </p>
      </div>

      {/* AI Symptom Triage */}
      <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-5">
        <div className="mb-2 flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-teal-700" />
          <h2 className="font-semibold text-slate-900">AI Symptom Triage & Specialist Finder</h2>
        </div>
        <form onSubmit={handleTriage} className="flex flex-col gap-2 sm:flex-row">
          <input
            value={triageInput}
            onChange={(e) => setTriageInput(e.target.value)}
            placeholder="Describe symptoms (e.g., chest tightness, knee pain, high fever in child)..."
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={triaging}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {triaging ? "Analyzing..." : "Recommend Specialist"}
          </button>
        </form>

        {triageResult && (
          <div className="mt-3 space-y-2 rounded-lg border border-teal-200 bg-white p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                  triageResult.urgency === "emergency"
                    ? "bg-red-100 text-red-700"
                    : triageResult.urgency === "priority"
                    ? "bg-amber-100 text-amber-700"
                    : "bg-emerald-50 text-emerald-700"
                }`}
              >
                {triageResult.urgency} urgency
              </span>
              <span className="text-xs font-medium text-slate-600">
                Suggested Departments: {triageResult.recommended_departments?.join(", ")}
              </span>
            </div>
            <p className="text-slate-700">{triageResult.advice}</p>
            {triageResult.matchedDoctors?.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {triageResult.matchedDoctors.map((doc) => (
                  <button
                    key={doc._id}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, doctorId: doc._id, reason: triageInput }))}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800 hover:bg-teal-100"
                  >
                    <Stethoscope className="h-3.5 w-3.5" />
                    Select {doc.user?.name} ({doc.specialization})
                  </button>
                ))}
              </div>
            )}
            <p className="text-[11px] text-slate-400">{triageResult.disclaimer}</p>
          </div>
        )}
      </div>

      {/* Live OPD Queue */}
      {liveQueue.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Clock className="h-4 w-4 text-teal-700" />
            Today&apos;s Live OPD Queue
          </div>
          <div className="flex flex-wrap gap-2">
            {liveQueue.slice(0, 8).map((q) => (
              <div key={q._id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <span className="font-bold text-teal-700">Token #{q.tokenNumber}</span> •{" "}
                <span className="font-medium text-slate-800">{isStaff ? q.patientName : q.doctorName}</span>{" "}
                <span className="text-slate-500">
                  ({q.timeSlot} • ~{q.estimatedWaitMinutes}m wait)
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Booking Form */}
      <form onSubmit={handleBook} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">Book Appointment</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {isStaff && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Patient</label>
              <select
                required
                value={form.patientId}
                onChange={(e) => setForm((p) => ({ ...p, patientId: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select Patient</option>
                {patients.map((pt) => (
                  <option key={pt._id} value={pt._id}>
                    {pt.user?.name} ({pt.user?.email})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Doctor</label>
            <select
              required
              value={form.doctorId}
              onChange={(e) => setForm((p) => ({ ...p, doctorId: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Select Doctor</option>
              {doctors.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.user?.name} ({d.specialization}) — ₹{d.consultationFee}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Date</label>
            <input
              type="date"
              required
              min={todayStr}
              value={form.date}
              onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Visit Mode</label>
            <select
              value={form.visitType}
              onChange={(e) => setForm((p) => ({ ...p, visitType: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="in_person">In-Person Hospital OPD</option>
              <option value="video">Video Teleconsultation</option>
            </select>
          </div>

          <div className={isStaff ? "sm:col-span-2" : "sm:col-span-2"}>
            <label className="mb-1 block text-xs font-medium text-slate-600">Reason for Visit</label>
            <input
              type="text"
              value={form.reason}
              onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
              placeholder="e.g., Follow-up consultation, fever, chest pain"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-medium text-slate-600">
            Available Time Slots {slotInfo?.dayName ? `(${slotInfo.dayName})` : ""}
          </label>
          {slotInfo && !slotInfo.isWorkingDay ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              {slotInfo.isBlocked
                ? "Selected doctor is on leave on this date."
                : `Doctor has no OPD schedule configured for ${slotInfo.dayName}. Pick another date.`}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {slotsToRender.map((slot) => {
                const isBooked = slotInfo?.bookedSlots?.includes(slot);
                const selected = form.timeSlot === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    disabled={isBooked}
                    onClick={() => setForm((p) => ({ ...p, timeSlot: slot }))}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      isBooked
                        ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through"
                        : selected
                        ? "border-teal-600 bg-teal-600 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:border-teal-400"
                    }`}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting || (slotInfo && !slotInfo.isWorkingDay)}
          className="rounded-lg bg-teal-600 px-5 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
        >
          {submitting ? "Booking..." : "Book Appointment"}
        </button>
      </form>

      {feedback.text && (
        <div
          className={`rounded-lg px-4 py-2.5 text-sm ${
            feedback.type === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Reschedule Drawer */}
      {rescheduleTarget && (
        <form onSubmit={handleReschedule} className="space-y-3 rounded-xl border border-blue-200 bg-blue-50/40 p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-900">
              Reschedule Visit ({rescheduleTarget.doctor?.user?.name})
            </h3>
            <button type="button" onClick={() => setRescheduleTarget(null)} className="text-slate-500">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="date"
              required
              min={todayStr}
              value={rescheduleForm.date}
              onChange={(e) => setRescheduleForm((p) => ({ ...p, date: e.target.value }))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <select
              value={rescheduleForm.timeSlot}
              onChange={(e) => setRescheduleForm((p) => ({ ...p, timeSlot: e.target.value }))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {defaultSlots.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button type="submit" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white">
              Confirm Reschedule
            </button>
          </div>
        </form>
      )}

      {/* One-Click Consultation Complete Drawer */}
      {completeTarget && isStaff && (
        <form onSubmit={handleCompleteConsultation} className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-slate-900">
                Complete Consultation — {completeTarget.patient?.user?.name}
              </h3>
              <p className="text-xs text-slate-500">
                Saves EMR + auto-generates consultation invoice + schedules follow-up recall in one step.
              </p>
            </div>
            <button type="button" onClick={() => setCompleteTarget(null)} className="text-slate-500">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <input
              required
              value={consultForm.diagnosis}
              onChange={(e) => setConsultForm((p) => ({ ...p, diagnosis: e.target.value }))}
              placeholder="Diagnosis (e.g., Viral Fever)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <input
              value={consultForm.symptomsText}
              onChange={(e) => setConsultForm((p) => ({ ...p, symptomsText: e.target.value }))}
              placeholder="Symptoms (comma-separated)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <input
              value={consultForm.medication}
              onChange={(e) => setConsultForm((p) => ({ ...p, medication: e.target.value }))}
              placeholder="Primary Medication (optional)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <input
              value={consultForm.dosage}
              onChange={(e) => setConsultForm((p) => ({ ...p, dosage: e.target.value }))}
              placeholder="Dosage (e.g., 500mg)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <input
              value={consultForm.notes}
              onChange={(e) => setConsultForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Consultation advice & notes"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              type="number"
              min={0}
              value={consultForm.followUpDays}
              onChange={(e) => setConsultForm((p) => ({ ...p, followUpDays: e.target.value }))}
              placeholder="Follow-up in days (e.g. 14)"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={consultForm.autoInvoice}
                onChange={(e) => setConsultForm((p) => ({ ...p, autoInvoice: e.target.checked }))}
              />
              Auto-generate consultation fee invoice (₹{completeTarget.doctor?.consultationFee ?? 500})
            </label>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">
              <CheckCircle2 className="h-4 w-4" /> Complete & Save All
            </button>
          </div>
        </form>
      )}

      {/* Video Consultation Modal */}
      {videoAppt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-3xl space-y-3 rounded-xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="font-semibold text-slate-900">
                  MediCore Teleconsultation Room ({videoAppt.meetingRoomId})
                </h3>
                <p className="text-xs text-slate-500">
                  {videoAppt.doctor?.user?.name} ↔ {videoAppt.patient?.user?.name} • {videoAppt.timeSlot}
                </p>
              </div>
              <button type="button" onClick={() => setVideoAppt(null)} className="rounded-lg border border-slate-200 p-1.5 text-slate-600">
                <X className="h-4 w-4" />
              </button>
            </div>
            <iframe
              title="Teleconsultation Video Room"
              src={`https://meet.jit.si/${encodeURIComponent(videoAppt.meetingRoomId || "medicore-demo")}`}
              allow="camera; microphone; fullscreen; display-capture"
              className="h-96 w-full rounded-lg border border-slate-200 bg-slate-950"
            />
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>End-to-end Jitsi session room: {videoAppt.meetingRoomId}</span>
              <a
                href={`https://meet.jit.si/${encodeURIComponent(videoAppt.meetingRoomId || "medicore-demo")}`}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-teal-700 hover:underline"
              >
                Open in New Tab
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Appointments Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              {isStaff && <th className="px-4 py-3 font-medium">Patient</th>}
              <th className="px-4 py-3 font-medium">Doctor</th>
              <th className="px-4 py-3 font-medium">Date, Slot & Token</th>
              <th className="px-4 py-3 font-medium">Reason / Notes</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {appointments.length === 0 ? (
              <tr>
                <td colSpan={isStaff ? 6 : 5} className="px-4 py-6 text-center text-slate-500">
                  No appointments yet.
                </td>
              </tr>
            ) : (
              appointments.map((appt) => (
                <tr key={appt._id} className="align-top">
                  {isStaff && (
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{appt.patient?.user?.name || "Patient"}</div>
                      <div className="text-xs text-slate-500">{appt.patient?.user?.phone || appt.patient?.user?.email}</div>
                      {appt.noShowRisk === "high" && (
                        <span className="mt-1 inline-block rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                          High No-Show Risk
                        </span>
                      )}
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{appt.doctor?.user?.name || "Doctor"}</div>
                    <div className="text-xs text-teal-700">{appt.doctor?.specialization}</div>
                    <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600">
                      {appt.visitType === "video" ? "Video Call" : "In-Person"}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <div>{new Date(appt.date).toLocaleDateString()}</div>
                    <div className="text-xs text-slate-500">{appt.timeSlot}</div>
                    {appt.tokenNumber && (
                      <div className="mt-0.5 text-xs font-semibold text-teal-700">Token #{appt.tokenNumber}</div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-slate-700">{appt.reason || "—"}</div>
                    {appt.notes && <div className="mt-1 text-xs text-slate-500">Notes: {appt.notes}</div>}
                    {isStaff && (appt.status === "pending" || appt.status === "confirmed") && (
                      <input
                        type="text"
                        value={notesById[appt._id] ?? ""}
                        onChange={(e) => setNotesById((p) => ({ ...p, [appt._id]: e.target.value }))}
                        placeholder="Add consultation note..."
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
                      {appt.visitType === "video" && appt.meetingRoomId && ["pending", "confirmed"].includes(appt.status) && (
                        <button
                          type="button"
                          onClick={() => setVideoAppt(appt)}
                          className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                        >
                          <Video className="h-3 w-3" /> Join Video
                        </button>
                      )}
                      {isStaff && appt.status === "pending" && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(appt._id, "confirmed")}
                          className="rounded bg-teal-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-700"
                        >
                          Confirm
                        </button>
                      )}
                      {isStaff && (appt.status === "pending" || appt.status === "confirmed") && (
                        <button
                          type="button"
                          onClick={() => setCompleteTarget(appt)}
                          className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                        >
                          Complete & EMR
                        </button>
                      )}
                      {(appt.status === "pending" || appt.status === "confirmed") && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setRescheduleTarget(appt);
                              setRescheduleForm({
                                date: new Date(appt.date).toISOString().slice(0, 10),
                                timeSlot: appt.timeSlot,
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700"
                          >
                            <CalendarClock className="h-3 w-3" /> Reschedule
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
                      {(appt.status === "completed" || appt.status === "cancelled") && (
                        <span className="text-xs text-slate-400">Closed</span>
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
  );
}
