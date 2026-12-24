import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useRealtime } from "../hooks/useRealtime";
import {
  CompleteConsultationPanel,
  ReschedulePanel,
  getTodayLocalIso,
} from "../components/appointments/AppointmentShared";
import WebRtcCallModal from "../components/appointments/WebRtcCallModal";
import PaymentCheckoutModal from "../components/PaymentCheckoutModal";
import ConfirmDialog from "../components/ConfirmDialog";
import PatientAppointmentsView from "../components/appointments/PatientAppointmentsView";
import AdminAppointmentsView from "../components/appointments/AdminAppointmentsView";
import DoctorAppointmentsView from "../components/appointments/DoctorAppointmentsView";

export default function Appointments() {
  const { user, profile } = useAuth();
  const location = useLocation();
  const role = user?.role || "patient";
  const isStaff = role === "doctor" || role === "admin";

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
    reason: location.state?.leadReason || "",
  });

  const [slotInfo, setSlotInfo] = useState(null);
  const [triageInput, setTriageInput] = useState("");
  const [triageResult, setTriageResult] = useState(null);
  const [triaging, setTriaging] = useState(false);

  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleForm, setRescheduleForm] = useState({ date: "", timeSlot: "10:00 AM" });
  const [rescheduleSlotInfo, setRescheduleSlotInfo] = useState(null);

  const [videoAppt, setVideoAppt] = useState(null);
  const [prepayTarget, setPrepayTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);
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
    Promise.allSettled([
      api.get("/appointments"),
      api.get("/appointments/queue"),
      api.get("/doctors", { params: { available: "true" } }),
      ...(isStaff ? [api.get("/patients")] : []),
    ]).then(([apptRes, queueRes, docRes, patientRes]) => {
      if (apptRes.status === "fulfilled") setAppointments(apptRes.value.data);
      if (queueRes.status === "fulfilled") setLiveQueue(queueRes.value.data.queue || []);
      if (docRes.status === "fulfilled") setDoctors(docRes.value.data);
      if (patientRes?.status === "fulfilled") setPatients(patientRes.value.data);

      const failed = [apptRes, queueRes, docRes, ...(patientRes ? [patientRes] : [])].find(
        (r) => r.status === "rejected"
      );
      if (failed) {
        setFeedback({
          type: "error",
          text: failed.reason?.response?.data?.message || "Some appointment data failed to load. Please refresh.",
        });
      }
    });
  };

  useEffect(() => {
    loadData();
  }, [isStaff]);

  useEffect(() => {
    const targetId = location.state?.completeApptId;
    if (role === "doctor" && targetId && appointments.length > 0 && !completeTarget) {
      const match = appointments.find((a) => a._id === targetId && ["pending", "confirmed"].includes(a.status));
      if (match) setCompleteTarget(match);
    }
  }, [location.state?.completeApptId, appointments, role]);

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

  useEffect(() => {
    const doctorId = rescheduleTarget?.doctor?._id || rescheduleTarget?.doctor;
    if (!doctorId || !rescheduleForm.date) {
      setRescheduleSlotInfo(null);
      return;
    }
    api
      .get("/appointments/slots", { params: { doctorId, date: rescheduleForm.date } })
      .then((res) => {
        setRescheduleSlotInfo(res.data);
        if (res.data.availableSlots?.length > 0 && !res.data.availableSlots.includes(rescheduleForm.timeSlot)) {
          setRescheduleForm((p) => ({ ...p, timeSlot: res.data.availableSlots[0] }));
        }
      })
      .catch(() => setRescheduleSlotInfo(null));
  }, [rescheduleTarget, rescheduleForm.date]);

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
      const res = await api.post("/appointments", form);
      setForm({ doctorId: "", patientId: "", date: "", timeSlot: "10:00 AM", visitType: "in_person", reason: "" });
      setSlotInfo(null);
      if (role === "patient" && res.data?.visitType === "video" && res.data?.prepaidInvoice && !res.data?.isPrepaid) {
        setPrepayTarget(res.data);
        setFeedback({
          type: "success",
          text: "Video slot reserved! Complete the pre-payment checkout to unlock your WebRTC call room.",
        });
      } else {
        setFeedback({ type: "success", text: "Appointment booked successfully with live OPD token assigned." });
      }
      loadData();
      return true;
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || "Failed to book appointment." });
      return false;
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (id, status, cancellationReason) => {
    if (status === "cancelled" && cancellationReason === undefined) {
      const appt = appointments.find((a) => a._id === id);
      if (appt) {
        setCancelTarget(appt);
        return;
      }
    }
    setFeedback({ type: "", text: "" });
    try {
      const payload = { status };
      if (isStaff && notesById[id] !== undefined && notesById[id].trim()) {
        payload.notes = notesById[id].trim();
      }
      if (status === "cancelled" && cancellationReason) {
        payload.cancellationReason = cancellationReason;
      }
      await api.patch(`/appointments/${id}`, payload);
      setFeedback({ type: "success", text: `Appointment marked as ${status}.` });
      loadData();
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || "Could not update appointment." });
    }
  };

  const handleConfirmCancelAppt = async (reasonText) => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await handleStatusChange(cancelTarget._id, "cancelled", reasonText);
      setCancelTarget(null);
    } finally {
      setCancelling(false);
    }
  };

  const handleStartReschedule = (appt) => {
    setRescheduleTarget(appt);
    setRescheduleForm({
      date: new Date(appt.date).toISOString().slice(0, 10),
      timeSlot: appt.timeSlot,
    });
  };

  const handleReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    setFeedback({ type: "", text: "" });
    try {
      await api.patch(`/appointments/${rescheduleTarget._id}/reschedule`, rescheduleForm);
      setRescheduleTarget(null);
      setRescheduleSlotInfo(null);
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

  const handleConfirmPrepay = async (selectedMethod, refCode) => {
    const invoiceId = prepayTarget?.prepaidInvoice?._id || prepayTarget?.prepaidInvoice;
    if (!invoiceId) return;
    setFeedback({ type: "", text: "" });
    await api.patch(`/invoices/${invoiceId}/pay`, {
      paymentMethod: selectedMethod,
      paymentRef: refCode,
    });
    setFeedback({
      type: "success",
      text: `Video consultation prepaid via ${selectedMethod.toUpperCase()} (${refCode})! Your WebRTC room is now unlocked.`,
    });
    loadData();
  };

  const todayStr = getTodayLocalIso();

  const rescheduleSlot = (
    <ReschedulePanel
      target={rescheduleTarget}
      form={rescheduleForm}
      setForm={setRescheduleForm}
      slotInfo={rescheduleSlotInfo}
      todayStr={todayStr}
      onSubmit={handleReschedule}
      onClose={() => {
        setRescheduleTarget(null);
        setRescheduleSlotInfo(null);
      }}
    />
  );

  const completeSlot = (
    <CompleteConsultationPanel
      target={completeTarget}
      form={consultForm}
      setForm={setConsultForm}
      onSubmit={handleCompleteConsultation}
      onClose={() => setCompleteTarget(null)}
    />
  );

  return (
    <>
      {role === "admin" ? (
        <AdminAppointmentsView
          appointments={appointments}
          doctors={doctors}
          patients={patients}
          liveQueue={liveQueue}
          form={form}
          setForm={setForm}
          slotInfo={slotInfo}
          todayStr={todayStr}
          submitting={submitting}
          onBook={handleBook}
          triageInput={triageInput}
          setTriageInput={setTriageInput}
          triageResult={triageResult}
          triaging={triaging}
          onTriage={handleTriage}
          notesById={notesById}
          setNotesById={setNotesById}
          onStatusChange={handleStatusChange}
          onStartReschedule={handleStartReschedule}
          onOpenVideo={setVideoAppt}
          feedback={feedback}
          rescheduleSlot={rescheduleSlot}
          initialOpenBooking={Boolean(location.state?.openBooking)}
        />
      ) : role === "doctor" ? (
        <DoctorAppointmentsView
          appointments={appointments}
          doctors={doctors}
          patients={patients}
          doctorProfileId={profile?._id}
          liveQueue={liveQueue}
          form={form}
          setForm={setForm}
          slotInfo={slotInfo}
          todayStr={todayStr}
          submitting={submitting}
          onBook={handleBook}
          notesById={notesById}
          setNotesById={setNotesById}
          onStatusChange={handleStatusChange}
          onStartReschedule={handleStartReschedule}
          onStartComplete={setCompleteTarget}
          onOpenVideo={setVideoAppt}
          feedback={feedback}
          rescheduleSlot={rescheduleSlot}
          completeSlot={completeSlot}
        />
      ) : (
        <PatientAppointmentsView
          appointments={appointments}
          doctors={doctors}
          liveQueue={liveQueue}
          form={form}
          setForm={setForm}
          slotInfo={slotInfo}
          todayStr={todayStr}
          submitting={submitting}
          onBook={handleBook}
          triageInput={triageInput}
          setTriageInput={setTriageInput}
          triageResult={triageResult}
          triaging={triaging}
          onTriage={handleTriage}
          onStatusChange={handleStatusChange}
          onStartReschedule={handleStartReschedule}
          onOpenVideo={setVideoAppt}
          onPayVideo={(appt) => setPrepayTarget(appt)}
          feedback={feedback}
          rescheduleSlot={rescheduleSlot}
        />
      )}

      {prepayTarget && (
        <PaymentCheckoutModal
          title="Video Consultation Pre-Payment"
          subtitle={`${prepayTarget.doctor?.user?.name || "Doctor"} • ${new Date(prepayTarget.date).toLocaleDateString()} at ${prepayTarget.timeSlot}`}
          invoiceLabel={prepayTarget.prepaidInvoice?.invoiceNumber || "Consultation Fee"}
          amount={prepayTarget.prepaidInvoice?.totalAmount ?? prepayTarget.doctor?.consultationFee ?? 500}
          initialMethod="card"
          noteText="Completing payment unlocks your encrypted WebRTC room immediately and prevents double-billing after consultation."
          onConfirm={handleConfirmPrepay}
          onClose={() => setPrepayTarget(null)}
        />
      )}

      {videoAppt && (
        <WebRtcCallModal
          videoAppt={videoAppt}
          currentUserRole={role}
          onClose={() => setVideoAppt(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Appointment?"
        message={
          cancelTarget?.visitType === "video" && cancelTarget?.isPrepaid
            ? `Cancelling this prepaid video visit with ${cancelTarget.doctor?.user?.name || "the doctor"} will automatically mark your invoice as refunded and notify the participant.`
            : `This will release the ${cancelTarget?.timeSlot || ""} slot and notify the other participant.`
        }
        confirmLabel="Cancel Appointment"
        tone="danger"
        showReasonInput
        reasonLabel="Cancellation Reason (optional)"
        reasonPlaceholder="e.g., Schedule conflict, feeling better..."
        loading={cancelling}
        onConfirm={handleConfirmCancelAppt}
        onClose={() => setCancelTarget(null)}
      />
    </>
  );
}
