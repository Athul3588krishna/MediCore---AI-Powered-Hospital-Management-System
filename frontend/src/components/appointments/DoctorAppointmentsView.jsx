import { useMemo, useState } from "react";
import { CalendarClock, Clock, Plus, Stethoscope, Video, X } from "lucide-react";
import { SlotPicker, statusBadge } from "./AppointmentShared";

export default function DoctorAppointmentsView({
  appointments,
  doctors,
  patients,
  doctorProfileId,
  liveQueue,
  form,
  setForm,
  slotInfo,
  todayStr,
  submitting,
  onBook,
  notesById,
  setNotesById,
  onStatusChange,
  onStartReschedule,
  onStartComplete,
  onOpenVideo,
  feedback,
  rescheduleSlot,
  completeSlot,
}) {
  const [showFollowUpForm, setShowFollowUpForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");

  const counts = useMemo(
    () => ({
      all: appointments.length,
      pending: appointments.filter((a) => a.status === "pending").length,
      confirmed: appointments.filter((a) => a.status === "confirmed").length,
      completed: appointments.filter((a) => a.status === "completed").length,
      cancelled: appointments.filter((a) => a.status === "cancelled").length,
    }),
    [appointments]
  );

  const visibleAppointments = appointments.filter((a) => statusFilter === "all" || a.status === statusFilter);

  const toggleFollowUpForm = () => {
    setShowFollowUpForm((prev) => {
      const next = !prev;
      if (next && doctorProfileId && !form.doctorId) {
        setForm((f) => ({ ...f, doctorId: doctorProfileId }));
      }
      return next;
    });
  };

  const handleBookAndClose = async (e) => {
    const ok = await onBook(e);
    if (ok) setShowFollowUpForm(false);
  };

  return (
    <div className="space-y-6">
      {/* Clinical Doctor Header */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-teal-600 p-2.5 text-white">
            <Stethoscope className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">My OPD Schedule & Consultations</h1>
            <p className="text-sm text-slate-500">
              Manage waiting-room tokens, start video calls, and complete consultations with 1-click EMR & billing.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleFollowUpForm}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-800 transition hover:bg-teal-100"
        >
          {showFollowUpForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showFollowUpForm ? "Close Form" : "Book Follow-Up Visit"}
        </button>
      </div>

      {/* Collapsible Follow-Up Booking Form */}
      {showFollowUpForm && (
        <form onSubmit={handleBookAndClose} className="space-y-4 rounded-2xl border border-teal-200 bg-teal-50/30 p-5">
          <div>
            <h2 className="font-semibold text-slate-900">Schedule Patient Follow-Up</h2>
            <p className="text-xs text-slate-500">Assign a new OPD or video slot for one of your patients.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Patient</label>
              <select
                required
                value={form.patientId}
                onChange={(e) => setForm((p) => ({ ...p, patientId: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select Patient</option>
                {patients.map((pt) => (
                  <option key={pt._id} value={pt._id}>
                    {pt.user?.name} ({pt.user?.email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Doctor (Self)</label>
              <select
                required
                disabled={Boolean(doctorProfileId)}
                value={doctorProfileId || form.doctorId}
                onChange={(e) => setForm((p) => ({ ...p, doctorId: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100 disabled:text-slate-600"
              >
                <option value="">Select Doctor</option>
                {doctors.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.user?.name} ({d.specialization})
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
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Visit Mode</label>
              <select
                value={form.visitType}
                onChange={(e) => setForm((p) => ({ ...p, visitType: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="in_person">In-Person OPD</option>
                <option value="video">Video Call</option>
              </select>
            </div>
            <div className="sm:col-span-2 lg:col-span-4">
              <label className="mb-1 block text-xs font-medium text-slate-600">Reason</label>
              <input
                type="text"
                value={form.reason}
                onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
                placeholder="e.g., Post-medication review, lab report discussion"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>

          <SlotPicker
            slotInfo={slotInfo}
            selectedSlot={form.timeSlot}
            onSelect={(slot) => setForm((p) => ({ ...p, timeSlot: slot }))}
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowFollowUpForm(false)}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || (slotInfo && !slotInfo.isWorkingDay)}
              className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {submitting ? "Booking..." : "Schedule Follow-Up"}
            </button>
          </div>
        </form>
      )}

      {/* Today's Waiting Room Queue */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Clock className="h-4 w-4 text-teal-700" />
            My Waiting Room Queue (Today)
          </div>
          <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-700">
            {liveQueue.length} waiting
          </span>
        </div>
        {liveQueue.length === 0 ? (
          <p className="text-xs text-slate-500">No patients waiting in your OPD queue right now.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {liveQueue.map((q) => (
              <div key={q._id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <span className="font-bold text-teal-700">Token #{q.tokenNumber}</span> •{" "}
                <span className="font-semibold text-slate-800">{q.patientName}</span>{" "}
                <span className="text-slate-500">
                  ({q.timeSlot} • {q.visitType === "video" ? "Video" : "OPD"} • ~{q.estimatedWaitMinutes}m)
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {feedback.text && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            feedback.type === "error"
              ? "border-red-200 bg-red-50 text-red-700"
              : "border-emerald-200 bg-emerald-50 text-emerald-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {completeSlot}
      {rescheduleSlot}

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {["all", "pending", "confirmed", "completed", "cancelled"].map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
              statusFilter === st
                ? "bg-teal-600 text-white"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            {st} ({counts[st]})
          </button>
        ))}
      </div>

      {/* Doctor Consultation Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Patient</th>
              <th className="px-4 py-3 font-semibold">Date, Slot & Mode</th>
              <th className="px-4 py-3 font-semibold">Reason / Clinical Notes</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Consultation Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visibleAppointments.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                  No appointments in this view.
                </td>
              </tr>
            ) : (
              visibleAppointments.map((appt) => (
                <tr key={appt._id} className="align-top hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{appt.patient?.user?.name || "Patient"}</div>
                    <div className="text-xs text-slate-500">{appt.patient?.user?.phone || appt.patient?.user?.email}</div>
                    {appt.noShowRisk === "high" && (
                      <span className="mt-1 inline-block rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                        High No-Show Risk
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <div className="font-medium text-slate-800">{new Date(appt.date).toLocaleDateString()}</div>
                    <div className="text-xs text-slate-500">{appt.timeSlot}</div>
                    <div className="mt-1 flex items-center gap-1.5">
                      {appt.tokenNumber && (
                        <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-700">
                          Token #{appt.tokenNumber}
                        </span>
                      )}
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                          appt.visitType === "video"
                            ? "bg-indigo-50 text-indigo-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {appt.visitType === "video" ? "Video" : "OPD"}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-slate-700">{appt.reason || "—"}</div>
                    {appt.notes && <div className="mt-1 text-xs text-slate-500">Notes: {appt.notes}</div>}
                    {appt.cancellationReason && (
                      <div className="mt-1 text-xs text-red-700">Cancelled: {appt.cancellationReason}</div>
                    )}
                    {(appt.status === "pending" || appt.status === "confirmed") && (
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
                          onClick={() => onOpenVideo(appt)}
                          className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                        >
                          <Video className="h-3 w-3" /> Join Video
                        </button>
                      )}
                      {appt.status === "pending" && (
                        <button
                          type="button"
                          onClick={() => onStatusChange(appt._id, "confirmed")}
                          className="rounded bg-teal-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-700"
                        >
                          Confirm
                        </button>
                      )}
                      {(appt.status === "pending" || appt.status === "confirmed") && (
                        <>
                          <button
                            type="button"
                            onClick={() => onStartComplete(appt)}
                            className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700"
                          >
                            Complete & EMR
                          </button>
                          <button
                            type="button"
                            onClick={() => onStartReschedule(appt)}
                            className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
                          >
                            <CalendarClock className="h-3 w-3" /> Reschedule
                          </button>
                          <button
                            type="button"
                            onClick={() => onStatusChange(appt._id, "cancelled")}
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
