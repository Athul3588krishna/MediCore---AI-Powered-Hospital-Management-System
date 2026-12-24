import { CheckCircle2, Sparkles, Stethoscope, X } from "lucide-react";

export const statusBadge = {
  pending: "bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200/70",
  confirmed: "bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-200/70",
  completed: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/70",
  cancelled: "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200",
};

export const defaultSlots = ["09:00 AM", "10:00 AM", "11:30 AM", "02:00 PM", "03:30 PM", "05:00 PM"];

export const QUICK_SYMPTOMS = [
  "Fever & cough",
  "Knee or joint pain",
  "Frequent headache",
  "Skin rash or itching",
];

export function getTodayLocalIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function SlotPicker({ slotInfo, selectedSlot, onSelect }) {
  const slotsToRender = slotInfo?.allSlots?.length ? slotInfo.allSlots : defaultSlots;

  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-slate-600">
        Available Time Slots {slotInfo?.dayName ? `(${slotInfo.dayName})` : ""}
      </label>
      {slotInfo && !slotInfo.isWorkingDay ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {slotInfo.isBlocked
            ? "Selected doctor is on leave on this date."
            : `Doctor has no OPD schedule configured for ${slotInfo.dayName}. Pick another date.`}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {slotsToRender.map((slot) => {
            const isBooked = slotInfo?.bookedSlots?.includes(slot);
            const selected = selectedSlot === slot;
            return (
              <button
                key={slot}
                type="button"
                disabled={isBooked}
                onClick={() => onSelect(slot)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  isBooked
                    ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 line-through"
                    : selected
                    ? "border-teal-600 bg-teal-600 text-white shadow-sm"
                    : "border-slate-300 bg-white text-slate-700 hover:border-teal-400 hover:bg-teal-50/40"
                }`}
              >
                {slot}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function TriagePanel({
  title = "AI Symptom Checker",
  subtitle = "Not sure which specialist to visit? Describe your symptoms and we'll suggest a department.",
  placeholder = "e.g., chest tightness, knee pain, high fever in child...",
  buttonLabel = "Find Specialist",
  triageInput,
  setTriageInput,
  triageResult,
  triaging,
  onSubmit,
  onSelectDoctor,
  showQuickChips = true,
  compact = false,
}) {
  return (
    <div
      className={
        compact
          ? "space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5"
          : "flex h-full flex-col rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-50 via-white to-emerald-50/60 p-5 shadow-sm"
      }
    >
      <div className="mb-2 flex items-start gap-2.5">
        <div className={`rounded-lg p-1.5 ${compact ? "bg-slate-200 text-slate-700" : "bg-teal-600 text-white"}`}>
          <Sparkles className="h-4 w-4" />
        </div>
        <div>
          <h2 className={`font-semibold text-slate-900 ${compact ? "text-xs" : "text-sm"}`}>{title}</h2>
          {subtitle && <p className={`mt-0.5 text-slate-500 ${compact ? "text-[11px]" : "text-xs"}`}>{subtitle}</p>}
        </div>
      </div>

      <form onSubmit={onSubmit} className={compact ? "flex flex-col gap-2 sm:flex-row" : "mt-2 space-y-2.5"}>
        <input
          value={triageInput}
          onChange={(e) => setTriageInput(e.target.value)}
          placeholder={placeholder}
          className="w-full flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
        />
        <button
          type="submit"
          disabled={triaging}
          className={`rounded-lg px-4 py-2 text-sm font-medium text-white transition disabled:opacity-50 ${
            compact ? "bg-slate-800 hover:bg-slate-900" : "w-full bg-teal-700 hover:bg-teal-800"
          }`}
        >
          {triaging ? "Analyzing..." : buttonLabel}
        </button>
      </form>

      {showQuickChips && !compact && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {QUICK_SYMPTOMS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setTriageInput(chip)}
              className="rounded-full border border-teal-200 bg-white px-2.5 py-1 text-[11px] font-medium text-teal-800 transition hover:bg-teal-50"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {triageResult && (
        <div className="mt-3 space-y-2 rounded-xl border border-teal-200 bg-white p-3.5 text-sm shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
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
              {triageResult.recommended_departments?.join(", ")}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-700">{triageResult.advice}</p>
          {triageResult.matchedDoctors?.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {triageResult.matchedDoctors.map((doc) => (
                <button
                  key={doc._id}
                  type="button"
                  onClick={() => onSelectDoctor(doc)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3 py-1.5 text-xs font-medium text-teal-800 transition hover:bg-teal-100"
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
  );
}

export function ReschedulePanel({
  target,
  form,
  setForm,
  slotInfo,
  todayStr,
  onSubmit,
  onClose,
}) {
  if (!target) return null;

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-blue-200 bg-blue-50/50 p-5 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-slate-900">
            Reschedule Visit — {target.doctor?.user?.name}
            {target.patient?.user?.name ? ` (${target.patient.user.name})` : ""}
          </h3>
          <p className="text-xs text-slate-500">Pick a new working date and available OPD slot.</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-500 hover:bg-blue-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3 sm:items-end">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">New Date</label>
          <input
            type="date"
            required
            min={todayStr}
            value={form.date}
            onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
          />
        </div>
        <div className="sm:col-span-2">
          <SlotPicker
            slotInfo={slotInfo}
            selectedSlot={form.timeSlot}
            onSelect={(slot) => setForm((p) => ({ ...p, timeSlot: slot }))}
          />
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={Boolean(slotInfo && !slotInfo.isWorkingDay)}
          className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          Confirm Reschedule
        </button>
      </div>
    </form>
  );
}

export function CompleteConsultationPanel({ target, form, setForm, onSubmit, onClose }) {
  if (!target) return null;

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-sm">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="font-semibold text-slate-900">
            Complete Consultation — {target.patient?.user?.name}
          </h3>
          <p className="text-xs text-slate-500">
            Saves EMR + auto-generates consultation invoice + schedules follow-up recall in one step.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1 text-slate-500 hover:bg-emerald-100 hover:text-slate-700"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <input
          required
          value={form.diagnosis}
          onChange={(e) => setForm((p) => ({ ...p, diagnosis: e.target.value }))}
          placeholder="Diagnosis (e.g., Viral Fever)"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        />
        <input
          value={form.symptomsText}
          onChange={(e) => setForm((p) => ({ ...p, symptomsText: e.target.value }))}
          placeholder="Symptoms (comma-separated)"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        />
        <input
          value={form.medication}
          onChange={(e) => setForm((p) => ({ ...p, medication: e.target.value }))}
          placeholder="Primary Medication (optional)"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        />
        <input
          value={form.dosage}
          onChange={(e) => setForm((p) => ({ ...p, dosage: e.target.value }))}
          placeholder="Dosage (e.g., 500mg)"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <input
          value={form.notes}
          onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
          placeholder="Consultation advice & notes"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm sm:col-span-2"
        />
        <input
          type="number"
          min={0}
          value={form.followUpDays}
          onChange={(e) => setForm((p) => ({ ...p, followUpDays: e.target.value }))}
          placeholder="Follow-up in days (e.g. 14)"
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={form.autoInvoice}
            onChange={(e) => setForm((p) => ({ ...p, autoInvoice: e.target.checked }))}
          />
          Auto-generate consultation fee invoice (₹{target.doctor?.consultationFee ?? 500})
        </label>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
        >
          <CheckCircle2 className="h-4 w-4" /> Complete & Save All
        </button>
      </div>
    </form>
  );
}
