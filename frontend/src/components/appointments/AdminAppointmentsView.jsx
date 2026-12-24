import { useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Plus,
  Search,
  Sparkles,
  Video,
  X,
} from "lucide-react";
import { SlotPicker, TriagePanel, statusBadge } from "./AppointmentShared";

export default function AdminAppointmentsView({
  appointments,
  doctors,
  patients,
  liveQueue,
  form,
  setForm,
  slotInfo,
  todayStr,
  submitting,
  onBook,
  triageInput,
  setTriageInput,
  triageResult,
  triaging,
  onTriage,
  notesById,
  setNotesById,
  onStatusChange,
  onStartReschedule,
  onOpenVideo,
  feedback,
  rescheduleSlot,
  initialOpenBooking = false,
}) {
  const [showBookingDrawer, setShowBookingDrawer] = useState(initialOpenBooking);
  const [showPhoneTriage, setShowPhoneTriage] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [visitFilter, setVisitFilter] = useState("all");
  const [highRiskOnly, setHighRiskOnly] = useState(false);

  const stats = useMemo(
    () => ({
      activeToday: liveQueue.length,
      pending: appointments.filter((a) => a.status === "pending").length,
      highRisk: appointments.filter((a) => a.noShowRisk === "high" && ["pending", "confirmed"].includes(a.status)).length,
      video: appointments.filter((a) => a.visitType === "video" && ["pending", "confirmed"].includes(a.status)).length,
    }),
    [appointments, liveQueue]
  );

  const filteredAppointments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return appointments.filter((appt) => {
      if (statusFilter !== "all" && appt.status !== statusFilter) return false;
      if (visitFilter !== "all" && (appt.visitType || "in_person") !== visitFilter) return false;
      if (highRiskOnly && appt.noShowRisk !== "high") return false;
      if (!q) return true;
      const haystack = [
        appt.patient?.user?.name,
        appt.patient?.user?.email,
        appt.patient?.user?.phone,
        appt.doctor?.user?.name,
        appt.doctor?.specialization,
        appt.tokenNumber ? `#${appt.tokenNumber}` : "",
        appt.reason,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [appointments, searchQuery, statusFilter, visitFilter, highRiskOnly]);

  const handleBookAndClose = async (e) => {
    const ok = await onBook(e);
    if (ok) {
      setShowBookingDrawer(false);
      setShowPhoneTriage(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Admin Executive Front-Desk Header */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl bg-slate-900 p-6 text-white shadow-sm sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-slate-200">
            Admin Front-Desk Operations
          </span>
          <h1 className="mt-2.5 text-2xl font-bold tracking-tight">Scheduling & Live OPD Control</h1>
          <p className="mt-1 text-sm text-slate-300">
            Manage hospital-wide tokens, confirm pending visits, flag no-show risks, and book walk-in or phone patients.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowBookingDrawer((v) => !v)}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-teal-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-400"
        >
          {showBookingDrawer ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
          {showBookingDrawer ? "Close Booking Desk" : "New Walk-In / Phone Booking"}
        </button>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Live Queue Today</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{stats.activeToday}</p>
          </div>
          <div className="rounded-xl bg-teal-50 p-2.5 text-teal-700">
            <Clock className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Pending Confirmation</p>
            <p className="mt-1 text-2xl font-bold text-amber-700">{stats.pending}</p>
          </div>
          <div className="rounded-xl bg-amber-50 p-2.5 text-amber-700">
            <CheckCircle2 className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
          <div>
            <p className="text-xs font-medium text-slate-500">High No-Show Risk</p>
            <p className="mt-1 text-2xl font-bold text-red-700">{stats.highRisk}</p>
          </div>
          <div className="rounded-xl bg-red-50 p-2.5 text-red-700">
            <AlertTriangle className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4">
          <div>
            <p className="text-xs font-medium text-slate-500">Active Video Visits</p>
            <p className="mt-1 text-2xl font-bold text-indigo-700">{stats.video}</p>
          </div>
          <div className="rounded-xl bg-indigo-50 p-2.5 text-indigo-700">
            <Video className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Collapsible Walk-In / Phone Booking Desk */}
      {showBookingDrawer && (
        <div className="space-y-4 rounded-2xl border border-slate-300 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-semibold text-slate-900">Front-Desk Booking (Walk-In / Phone)</h2>
              <p className="text-xs text-slate-500">Schedule an OPD or video slot on behalf of a registered patient.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowPhoneTriage((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Sparkles className="h-3.5 w-3.5 text-teal-700" />
              {showPhoneTriage ? "Hide Phone Triage Helper" : "Phone Triage Helper"}
            </button>
          </div>

          {showPhoneTriage && (
            <TriagePanel
              compact
              showQuickChips={false}
              title="Quick Phone Triage Helper"
              subtitle="Optional routing aid when a caller describes symptoms over the phone."
              buttonLabel="Suggest Dept"
              triageInput={triageInput}
              setTriageInput={setTriageInput}
              triageResult={triageResult}
              triaging={triaging}
              onSubmit={onTriage}
              onSelectDoctor={(doc) => setForm((p) => ({ ...p, doctorId: doc._id, reason: triageInput.trim() }))}
            />
          )}

          <form onSubmit={handleBookAndClose} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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

              <div className="sm:col-span-2 lg:col-span-4">
                <label className="mb-1 block text-xs font-medium text-slate-600">Reason / Intake Note</label>
                <input
                  type="text"
                  value={form.reason}
                  onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="e.g., Walk-in request, phone booking from CRM lead, follow-up review"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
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
                onClick={() => setShowBookingDrawer(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || (slotInfo && !slotInfo.isWorkingDay)}
                className="rounded-lg bg-slate-900 px-5 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {submitting ? "Booking..." : "Create Booking"}
              </button>
            </div>
          </form>
        </div>
      )}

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

      {rescheduleSlot}

      {/* All-Hospital Live OPD Queue */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Clock className="h-4 w-4 text-teal-700" />
            All-Hospital Live OPD Queue (Today)
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            {liveQueue.length} active
          </span>
        </div>
        {liveQueue.length === 0 ? (
          <p className="text-xs text-slate-500">No active OPD tokens queued for today yet.</p>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {liveQueue.slice(0, 12).map((q) => (
              <div
                key={q._id}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs"
              >
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-teal-700">#{q.tokenNumber}</span>
                    <span className="font-semibold text-slate-900">{q.patientName}</span>
                  </div>
                  <div className="mt-0.5 text-slate-500">
                    {q.doctorName} • {q.visitType === "video" ? "Video" : "OPD"}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-medium text-slate-700">{q.timeSlot}</div>
                  <div className="text-[11px] text-amber-700">~{q.estimatedWaitMinutes}m wait</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Filters & Search Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 lg:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search patient, doctor, or #token..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-slate-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {["all", "pending", "confirmed", "completed", "cancelled"].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                statusFilter === st
                  ? "bg-slate-900 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {st}
            </button>
          ))}

          <select
            value={visitFilter}
            onChange={(e) => setVisitFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
          >
            <option value="all">All Modes</option>
            <option value="in_person">In-Person</option>
            <option value="video">Video</option>
          </select>

          <button
            type="button"
            onClick={() => setHighRiskOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              highRiskOnly
                ? "border-red-300 bg-red-50 text-red-700"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" /> High Risk Only
          </button>
        </div>
      </div>

      {/* Master Schedule Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-semibold">Patient</th>
              <th className="px-4 py-3 font-semibold">Doctor & Mode</th>
              <th className="px-4 py-3 font-semibold">Date, Slot & Token</th>
              <th className="px-4 py-3 font-semibold">Reason / Desk Note</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Desk Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredAppointments.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  No appointments match your current filters.
                </td>
              </tr>
            ) : (
              filteredAppointments.map((appt) => (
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
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{appt.doctor?.user?.name || "Doctor"}</div>
                    <div className="text-xs text-teal-700">{appt.doctor?.specialization}</div>
                    <span
                      className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${
                        appt.visitType === "video"
                          ? "bg-indigo-50 text-indigo-700"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {appt.visitType === "video" ? "Video Call" : "In-Person"}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <div className="font-medium text-slate-800">{new Date(appt.date).toLocaleDateString()}</div>
                    <div className="text-xs text-slate-500">{appt.timeSlot}</div>
                    {appt.tokenNumber && (
                      <div className="mt-0.5 text-xs font-semibold text-teal-700">Token #{appt.tokenNumber}</div>
                    )}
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
                        placeholder="Add front-desk note..."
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
                          <Video className="h-3 w-3" /> Video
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
