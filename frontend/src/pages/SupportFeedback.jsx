import { useEffect, useState } from "react";
import { BellRing, MessageSquarePlus, Send, Star } from "lucide-react";
import api from "../services/api";
import { useRealtime } from "../hooks/useRealtime";

export default function SupportFeedback() {
  const [appointments, setAppointments] = useState([]);
  const [feedbackList, setFeedbackList] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [followUps, setFollowUps] = useState([]);

  const [fbForm, setFbForm] = useState({ appointmentId: "", doctorId: "", rating: 5, comment: "" });
  const [ticketForm, setTicketForm] = useState({ category: "service", subject: "", description: "" });
  const [replyDrafts, setReplyDrafts] = useState({});
  const [notice, setNotice] = useState("");

  const loadData = () => {
    api.get("/appointments").then((r) => setAppointments(r.data.filter((a) => a.status === "completed"))).catch(() => {});
    api.get("/crm/feedback").then((r) => setFeedbackList(r.data)).catch(() => {});
    api.get("/crm/tickets").then((r) => setTickets(r.data)).catch(() => {});
    api.get("/crm/followups").then((r) => setFollowUps(r.data)).catch(() => {});
  };

  useEffect(() => {
    loadData();
  }, []);

  useRealtime((evt) => {
    if (["ticket:updated", "feedback:created"].includes(evt.type)) {
      loadData();
    }
  });

  const handleFeedbackSubmit = async (e) => {
    e.preventDefault();
    setNotice("");
    const selected = appointments.find((a) => a._id === fbForm.appointmentId);
    await api.post("/crm/feedback", {
      appointmentId: fbForm.appointmentId || undefined,
      doctorId: selected?.doctor?._id || undefined,
      rating: Number(fbForm.rating),
      comment: fbForm.comment,
    });
    setFbForm({ appointmentId: "", doctorId: "", rating: 5, comment: "" });
    setNotice("Thank you! Your feedback has been submitted.");
    loadData();
  };

  const handleTicketSubmit = async (e) => {
    e.preventDefault();
    setNotice("");
    await api.post("/crm/tickets", ticketForm);
    setTicketForm({ category: "service", subject: "", description: "" });
    setNotice("Support ticket created. Our team will respond shortly.");
    loadData();
  };

  const handleReply = async (id) => {
    const message = replyDrafts[id]?.trim();
    if (!message) return;
    await api.post(`/crm/tickets/${id}/reply`, { message });
    setReplyDrafts((p) => ({ ...p, [id]: "" }));
    loadData();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Support, Feedback & Follow-ups</h1>
        <p className="text-sm text-slate-500">
          Rate your hospital visits, view care follow-up reminders, or raise a support ticket.
        </p>
      </div>

      {notice && <div className="rounded-lg bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">{notice}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={handleFeedbackSubmit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2">
            <Star className="h-5 w-5 text-amber-500" />
            <h2 className="font-semibold text-slate-900">Rate Your Consultation</h2>
          </div>

          <select
            value={fbForm.appointmentId}
            onChange={(e) => setFbForm((p) => ({ ...p, appointmentId: e.target.value }))}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">General Hospital Experience (Optional: select completed visit)</option>
            {appointments.map((a) => (
              <option key={a._id} value={a._id}>
                {a.doctor?.user?.name} — {new Date(a.date).toLocaleDateString()}
              </option>
            ))}
          </select>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Rating ({fbForm.rating} / 5)</label>
            <div className="flex gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setFbForm((p) => ({ ...p, rating: star }))}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    fbForm.rating >= star
                      ? "border-amber-300 bg-amber-50 text-amber-700"
                      : "border-slate-200 text-slate-400"
                  }`}
                >
                  {star} ★
                </button>
              ))}
            </div>
          </div>

          <textarea
            required
            rows={3}
            value={fbForm.comment}
            onChange={(e) => setFbForm((p) => ({ ...p, comment: e.target.value }))}
            placeholder="Share your feedback about consultation, waiting time, or staff..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <button type="submit" className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">
            Submit Feedback
          </button>
        </form>

        <form onSubmit={handleTicketSubmit} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="h-5 w-5 text-teal-700" />
            <h2 className="font-semibold text-slate-900">Raise a Support Ticket</h2>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={ticketForm.category}
              onChange={(e) => setTicketForm((p) => ({ ...p, category: e.target.value }))}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="service">Hospital Service</option>
              <option value="billing">Billing & Invoices</option>
              <option value="appointment">Appointment Issue</option>
              <option value="medical_record">Medical Records</option>
              <option value="other">Other</option>
            </select>
            <input
              required
              value={ticketForm.subject}
              onChange={(e) => setTicketForm((p) => ({ ...p, subject: e.target.value }))}
              placeholder="Ticket subject"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <textarea
            required
            rows={3}
            value={ticketForm.description}
            onChange={(e) => setTicketForm((p) => ({ ...p, description: e.target.value }))}
            placeholder="Describe your issue or request..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800">
            Create Support Ticket
          </button>
        </form>
      </div>

      {followUps.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-3 flex items-center gap-2">
            <BellRing className="h-4 w-4 text-teal-700" />
            <h2 className="font-semibold text-slate-900">My Care Follow-Up Recalls</h2>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {followUps.map((f) => (
              <div key={f._id} className="rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5 text-sm">
                <p className="font-medium text-slate-900">{f.reason}</p>
                <p className="text-xs text-slate-500">
                  Due {new Date(f.dueDate).toLocaleDateString()} • Status: <span className="capitalize">{f.status}</span>
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">My Support Tickets</h2>
          {tickets.length === 0 ? (
            <p className="text-sm text-slate-500">No support tickets submitted.</p>
          ) : (
            tickets.map((t) => (
              <div key={t._id} className="space-y-2 rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-900">{t.subject}</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs capitalize text-slate-700">
                    {t.status.replace("_", " ")} ({t.priority})
                  </span>
                </div>
                <p className="text-xs text-slate-600">{t.description}</p>
                {t.replies?.map((r, i) => (
                  <div key={i} className="rounded bg-white px-2.5 py-1.5 text-xs">
                    <span className="font-semibold">{r.senderName || r.senderRole}:</span> {r.message}
                  </div>
                ))}
                <div className="flex gap-2 pt-1">
                  <input
                    value={replyDrafts[t._id] || ""}
                    onChange={(e) => setReplyDrafts((p) => ({ ...p, [t._id]: e.target.value }))}
                    placeholder="Add reply..."
                    className="flex-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleReply(t._id)}
                    className="inline-flex items-center gap-1 rounded bg-teal-600 px-3 py-1 text-xs font-medium text-white"
                  >
                    <Send className="h-3 w-3" /> Reply
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Submitted Feedback</h2>
          {feedbackList.length === 0 ? (
            <p className="text-sm text-slate-500">No feedback submitted yet.</p>
          ) : (
            feedbackList.map((fb) => (
              <div key={fb._id} className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-amber-700">{fb.rating} / 5 ★</span>
                  <span className="text-xs text-slate-400">{new Date(fb.createdAt).toLocaleDateString()}</span>
                </div>
                <p className="mt-1 text-xs text-slate-700">{fb.comment}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
