import { useRef, useState } from "react";
import { Building2, Calendar, CalendarClock, Clock, Lock, ShieldCheck, Stethoscope, Ticket, Video } from "lucide-react";
import { SlotPicker, TriagePanel, statusBadge } from "./AppointmentShared";

export default function PatientAppointmentsView({
  appointments,
  doctors,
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
  onStatusChange,
  onStartReschedule,
  onOpenVideo,
  onPayVideo,
  feedback,
  rescheduleSlot,
}) {
  const [visitTab, setVisitTab] = useState("upcoming");
  const bookingCardRef = useRef(null);

  const upcomingVisits = appointments.filter((a) => ["pending", "confirmed"].includes(a.status));
  const pastVisits = appointments.filter((a) => ["completed", "cancelled"].includes(a.status));
  const visibleVisits = visitTab === "upcoming" ? upcomingVisits : pastVisits;

  const handleSelectDoctorFromTriage = (doc) => {
    setForm((p) => ({ ...p, doctorId: doc._id, reason: triageInput.trim() }));
    bookingCardRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="space-y-6">
      {/* Patient Hero Header */}
      <div className="rounded-2xl bg-gradient-to-r from-teal-700 via-teal-600 to-emerald-600 p-6 text-white shadow-sm">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-teal-50">
              <Stethoscope className="h-3.5 w-3.5" /> Patient Self-Service Booking
            </span>
            <h1 className="mt-2.5 text-2xl font-bold tracking-tight">My Appointments</h1>
            <p className="mt-1 text-sm text-teal-50/90">
              Find the right specialist, book an OPD or video visit, and track your live token in real time.
            </p>
          </div>
          <div className="flex gap-3">
            <div className="rounded-xl bg-white/15 px-4 py-2.5 text-center backdrop-blur-sm">
              <div className="text-xl font-bold">{upcomingVisits.length}</div>
              <div className="text-[11px] text-teal-50">Upcoming</div>
            </div>
            <div className="rounded-xl bg-white/15 px-4 py-2.5 text-center backdrop-blur-sm">
              <div className="text-xl font-bold">{pastVisits.length}</div>
              <div className="text-[11px] text-teal-50">Past / Closed</div>
            </div>
          </div>
        </div>
      </div>

      {/* Patient's Own Live Token Ticket(s) */}
      {liveQueue.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
            <Ticket className="h-4 w-4 text-teal-700" />
            Today&apos;s Live OPD Token
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {liveQueue.map((q) => (
              <div
                key={q._id}
                className="flex items-center justify-between gap-4 rounded-2xl border border-teal-200 bg-white p-4 shadow-sm"
              >
                <div className="flex items-center gap-4">
                  <div className="flex h-14 w-14 flex-col items-center justify-center rounded-xl bg-teal-600 text-white">
                    <span className="text-[10px] font-medium uppercase opacity-80">Token</span>
                    <span className="text-xl font-bold leading-none">#{q.tokenNumber}</span>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900">{q.doctorName}</div>
                    <div className="text-xs text-teal-700">{q.specialization || "OPD Consultation"}</div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                      <span>{q.timeSlot}</span>
                      <span>•</span>
                      <span className="capitalize">{q.visitType === "video" ? "Video Call" : "In-Person"}</span>
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
                    <Clock className="h-3.5 w-3.5" /> ~{q.estimatedWaitMinutes}m wait
                  </div>
                  <div className="mt-1 text-[11px] capitalize text-slate-400">Position #{q.position}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2-Column Booking Studio */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <TriagePanel
            triageInput={triageInput}
            setTriageInput={setTriageInput}
            triageResult={triageResult}
            triaging={triaging}
            onSubmit={onTriage}
            onSelectDoctor={handleSelectDoctorFromTriage}
          />
        </div>

        <form
          ref={bookingCardRef}
          onSubmit={onBook}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Book Your Visit</h2>
            <p className="text-xs text-slate-500">Choose a verified doctor, visit mode, date, and open time slot.</p>
          </div>

          {/* Visual Visit Mode Selector */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setForm((p) => ({ ...p, visitType: "in_person" }))}
              className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                form.visitType === "in_person"
                  ? "border-teal-600 bg-teal-50/70 ring-1 ring-teal-600"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div
                className={`rounded-lg p-2 ${
                  form.visitType === "in_person" ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                <Building2 className="h-4 w-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-900">In-Person OPD</div>
                <div className="text-[11px] text-slate-500">Visit hospital clinic</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setForm((p) => ({ ...p, visitType: "video" }))}
              className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${
                form.visitType === "video"
                  ? "border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-600"
                  : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div
                className={`rounded-lg p-2 ${
                  form.visitType === "video" ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"
                }`}
              >
                <Video className="h-4 w-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-900">Video Call</div>
                <div className="text-[11px] text-slate-500">Built-in WebRTC call</div>
              </div>
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Doctor</label>
              <select
                required
                value={form.doctorId}
                onChange={(e) => setForm((p) => ({ ...p, doctorId: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              >
                <option value="">Select a verified doctor</option>
                {doctors.map((d) => (
                  <option key={d._id} value={d._id}>
                    {d.user?.name} ({d.specialization}) — ₹{d.consultationFee}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Preferred Date</label>
              <input
                type="date"
                required
                min={todayStr}
                value={form.date}
                onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600">Reason for Visit</label>
              <input
                type="text"
                value={form.reason}
                onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
                placeholder="e.g., Fever for 2 days, follow-up review, routine checkup"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
          </div>

          <SlotPicker
            slotInfo={slotInfo}
            selectedSlot={form.timeSlot}
            onSelect={(slot) => setForm((p) => ({ ...p, timeSlot: slot }))}
          />

          <button
            type="submit"
            disabled={submitting || (slotInfo && !slotInfo.isWorkingDay)}
            className="w-full rounded-xl bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 disabled:opacity-50 sm:w-auto"
          >
            {submitting ? "Booking..." : "Confirm Appointment"}
          </button>
        </form>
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

      {rescheduleSlot}

      {/* Patient Visit Cards */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Your Visits</h2>
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => setVisitTab("upcoming")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                visitTab === "upcoming" ? "bg-teal-600 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Upcoming ({upcomingVisits.length})
            </button>
            <button
              type="button"
              onClick={() => setVisitTab("past")}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                visitTab === "past" ? "bg-teal-600 text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              Past & Cancelled ({pastVisits.length})
            </button>
          </div>
        </div>

        {visibleVisits.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <Calendar className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-600">
              {visitTab === "upcoming" ? "No upcoming appointments scheduled." : "No past or cancelled visits yet."}
            </p>
            <p className="mt-0.5 text-xs text-slate-400">
              {visitTab === "upcoming" ? "Use the booking studio above to reserve a slot." : "Completed consultations will appear here."}
            </p>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {visibleVisits.map((appt) => {
              const isActive = ["pending", "confirmed"].includes(appt.status);
              return (
                <div
                  key={appt._id}
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-200"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                          <Stethoscope className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">{appt.doctor?.user?.name || "Doctor"}</div>
                          <div className="text-xs font-medium text-teal-700">{appt.doctor?.specialization}</div>
                        </div>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          statusBadge[appt.status] || "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {appt.status}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                        <Calendar className="h-3.5 w-3.5" />
                        {new Date(appt.date).toLocaleDateString()} • {appt.timeSlot}
                      </span>
                      {appt.tokenNumber && (
                        <span className="rounded-lg bg-teal-50 px-2.5 py-1 font-semibold text-teal-700">
                          Token #{appt.tokenNumber}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium ${
                          appt.visitType === "video"
                            ? "bg-indigo-50 text-indigo-700"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {appt.visitType === "video" ? <Video className="h-3 w-3" /> : <Building2 className="h-3 w-3" />}
                        {appt.visitType === "video" ? "Video Call" : "In-Person"}
                      </span>
                    </div>

                    {(appt.reason || appt.notes || appt.cancellationReason) && (
                      <div className="space-y-1 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                        {appt.reason && (
                          <div>
                            <span className="font-medium text-slate-700">Reason:</span> {appt.reason}
                          </div>
                        )}
                        {appt.notes && (
                          <div>
                            <span className="font-medium text-slate-700">Doctor&apos;s Note:</span> {appt.notes}
                          </div>
                        )}
                        {appt.cancellationReason && (
                          <div className="text-red-700">
                            <span className="font-medium">Cancelled Reason:</span> {appt.cancellationReason}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {isActive && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                      {appt.visitType === "video" && appt.meetingRoomId && (
                        appt.prepaidInvoice && !appt.isPrepaid ? (
                          <button
                            type="button"
                            onClick={() => onPayVideo?.(appt)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                          >
                            <Lock className="h-3.5 w-3.5" />
                            Pay ₹{appt.prepaidInvoice.totalAmount ?? appt.doctor?.consultationFee ?? 500} to Unlock Video
                          </button>
                        ) : (
                          <>
                            {appt.isPrepaid && (
                              <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700">
                                <ShieldCheck className="h-3 w-3" /> Paid
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => onOpenVideo(appt)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                            >
                              <Video className="h-3.5 w-3.5" /> Join Video Room
                            </button>
                          </>
                        )
                      )}
                      <button
                        type="button"
                        onClick={() => onStartReschedule(appt)}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-100"
                      >
                        <CalendarClock className="h-3.5 w-3.5" /> Reschedule
                      </button>
                      <button
                        type="button"
                        onClick={() => onStatusChange(appt._id, "cancelled")}
                        className="ml-auto rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100"
                      >
                        Cancel Visit
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
