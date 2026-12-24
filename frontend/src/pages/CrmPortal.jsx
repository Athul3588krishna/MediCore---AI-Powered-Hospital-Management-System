import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, BellRing, CalendarPlus, MessageSquare, PhoneCall, Plus, UserCheck } from "lucide-react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useRealtime } from "../hooks/useRealtime";

const leadBadge = {
  new: "bg-blue-50 text-blue-700",
  contacted: "bg-amber-50 text-amber-700",
  booked: "bg-teal-50 text-teal-700",
  converted: "bg-emerald-50 text-emerald-700",
  closed: "bg-slate-100 text-slate-600",
};

const sentimentBadge = {
  positive: "bg-emerald-50 text-emerald-700",
  neutral: "bg-slate-100 text-slate-700",
  negative: "bg-red-50 text-red-700",
};

const priorityBadge = {
  low: "bg-slate-100 text-slate-600",
  normal: "bg-blue-50 text-blue-700",
  high: "bg-amber-50 text-amber-700",
  urgent: "bg-red-50 text-red-700",
};

export default function CrmPortal() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === "admin";
  const [tab, setTab] = useState(isAdmin ? "leads" : "followups");
  const [leads, setLeads] = useState([]);
  const [followUps, setFollowUps] = useState([]);
  const [feedbackList, setFeedbackList] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [patients, setPatients] = useState([]);
  const [replyDrafts, setReplyDrafts] = useState({});
  const [newFollowUp, setNewFollowUp] = useState({ patientId: "", reason: "", dueDate: "" });
  const [newLead, setNewLead] = useState({ name: "", phone: "", email: "", department: "General Medicine", notes: "" });
  const [banner, setBanner] = useState("");

  const loadAll = () => {
    if (isAdmin) {
      api.get("/crm/leads").then((r) => setLeads(r.data)).catch(() => {});
    }
    api.get("/crm/followups").then((r) => setFollowUps(r.data)).catch(() => {});
    api.get("/crm/feedback").then((r) => setFeedbackList(r.data)).catch(() => {});
    api.get("/crm/tickets").then((r) => setTickets(r.data)).catch(() => {});
    api.get("/patients").then((r) => setPatients(r.data)).catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, [isAdmin]);

  useRealtime((evt) => {
    if (["lead:created", "lead:updated", "feedback:created", "ticket:updated"].includes(evt.type)) {
      loadAll();
    }
  });

  const handleLeadStatus = async (id, status) => {
    await api.patch(`/crm/leads/${id}`, { status });
    setBanner(`Lead status updated to ${status}.`);
    loadAll();
  };

  const handleCreateLead = async (e) => {
    e.preventDefault();
    await api.post("/crm/leads", { ...newLead, source: "phone" });
    setNewLead({ name: "", phone: "", email: "", department: "General Medicine", notes: "" });
    setBanner("New patient inquiry logged.");
    loadAll();
  };

  const handleCreateFollowUp = async (e) => {
    e.preventDefault();
    await api.post("/crm/followups", newFollowUp);
    setNewFollowUp({ patientId: "", reason: "", dueDate: "" });
    setBanner("Follow-up recall scheduled.");
    loadAll();
  };

  const handleFollowUpStatus = async (id, status, reminderSent) => {
    await api.patch(`/crm/followups/${id}`, { status, reminderSent });
    loadAll();
  };

  const handleTicketReply = async (id) => {
    const message = replyDrafts[id]?.trim();
    if (!message) return;
    await api.post(`/crm/tickets/${id}/reply`, { message });
    setReplyDrafts((p) => ({ ...p, [id]: "" }));
    loadAll();
  };

  const handleTicketUpdate = async (id, payload) => {
    await api.patch(`/crm/tickets/${id}`, payload);
    loadAll();
  };

  const handleResolveFeedback = async (id, escalated) => {
    await api.patch(`/crm/feedback/${id}`, { escalated });
    loadAll();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Healthcare CRM & Patient Engagement</h1>
          <p className="text-sm text-slate-500">
            Manage visitor inquiries, post-visit follow-up recalls, AI sentiment feedback, and support tickets.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            ...(isAdmin ? [{ id: "leads", label: `Leads (${leads.length})`, icon: PhoneCall }] : []),
            { id: "followups", label: `Follow-ups (${followUps.length})`, icon: BellRing },
            { id: "feedback", label: `Feedback & Sentiment (${feedbackList.length})`, icon: AlertTriangle },
            { id: "tickets", label: `Support Tickets (${tickets.length})`, icon: MessageSquare },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium ${
                tab === id ? "bg-teal-600 text-white" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {banner && <div className="rounded-lg bg-teal-50 px-4 py-2 text-sm text-teal-800">{banner}</div>}

      {isAdmin && tab === "leads" && (
        <div className="space-y-5">
          <form onSubmit={handleCreateLead} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-5">
            <input
              required
              value={newLead.name}
              onChange={(e) => setNewLead((p) => ({ ...p, name: e.target.value }))}
              placeholder="Visitor Name"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              value={newLead.phone}
              onChange={(e) => setNewLead((p) => ({ ...p, phone: e.target.value }))}
              placeholder="Phone"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={newLead.department}
              onChange={(e) => setNewLead((p) => ({ ...p, department: e.target.value }))}
              placeholder="Department"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              value={newLead.notes}
              onChange={(e) => setNewLead((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Call notes"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button type="submit" className="inline-flex items-center justify-center gap-1 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">
              <Plus className="h-4 w-4" /> Log Inquiry
            </button>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Visitor</th>
                  <th className="px-4 py-3 font-medium">Department & Source</th>
                  <th className="px-4 py-3 font-medium">Notes</th>
                  <th className="px-4 py-3 font-medium">Pipeline Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {leads.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                      No inquiries logged yet.
                    </td>
                  </tr>
                ) : (
                  leads.map((lead) => (
                    <tr key={lead._id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{lead.name}</div>
                        <div className="text-xs text-slate-500">{lead.phone}{lead.email ? ` • ${lead.email}` : ""}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-800">{lead.department}</div>
                        <div className="text-xs uppercase text-slate-400">{lead.source}</div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{lead.notes || "—"}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${leadBadge[lead.status]}`}>
                            {lead.status}
                          </span>
                          <select
                            value={lead.status}
                            onChange={(e) => handleLeadStatus(lead._id, e.target.value)}
                            className="rounded border border-slate-300 px-2 py-1 text-xs"
                          >
                            {["new", "contacted", "booked", "converted", "closed"].map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                          {lead.status !== "converted" && lead.status !== "closed" && (
                            <button
                              type="button"
                              onClick={() =>
                                navigate("/appointments", {
                                  state: {
                                    openBooking: true,
                                    leadReason: `CRM Lead: ${lead.name} (${lead.phone}) — ${lead.department}${lead.notes ? ` • ${lead.notes}` : ""}`,
                                  },
                                })
                              }
                              className="inline-flex items-center gap-1 rounded bg-teal-50 px-2 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100"
                            >
                              <CalendarPlus className="h-3.5 w-3.5" /> Book Slot
                            </button>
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
      )}

      {tab === "followups" && (
        <div className="space-y-5">
          <form onSubmit={handleCreateFollowUp} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4">
            <select
              required
              value={newFollowUp.patientId}
              onChange={(e) => setNewFollowUp((p) => ({ ...p, patientId: e.target.value }))}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Select Patient</option>
              {patients.map((pt) => (
                <option key={pt._id} value={pt._id}>
                  {pt.user?.name}
                </option>
              ))}
            </select>
            <input
              required
              value={newFollowUp.reason}
              onChange={(e) => setNewFollowUp((p) => ({ ...p, reason: e.target.value }))}
              placeholder="Recall reason (e.g. BP checkup)"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              type="date"
              value={newFollowUp.dueDate}
              onChange={(e) => setNewFollowUp((p) => ({ ...p, dueDate: e.target.value }))}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button type="submit" className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">
              Schedule Recall
            </button>
          </form>

          <div className="space-y-2">
            {followUps.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
                No follow-ups scheduled.
              </div>
            ) : (
              followUps.map((f) => (
                <div key={f._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
                  <div>
                    <p className="font-medium text-slate-900">
                      {f.patient?.user?.name || "Patient"} — <span className="text-teal-700">{f.reason}</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      Due: {new Date(f.dueDate).toLocaleDateString()} • Status:{" "}
                      <span className="font-medium capitalize">{f.status}</span>
                      {f.reminderSent ? " • Reminder Sent" : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {!f.reminderSent && f.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => handleFollowUpStatus(f._id, f.status, true)}
                        className="rounded border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-700"
                      >
                        Mark Reminder Sent
                      </button>
                    )}
                    {f.status === "pending" && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleFollowUpStatus(f._id, "completed", true)}
                          className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white"
                        >
                          Complete
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFollowUpStatus(f._id, "missed", f.reminderSent)}
                          className="rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-600"
                        >
                          Missed
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === "feedback" && (
        <div className="space-y-3">
          {feedbackList.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
              No patient feedback submitted yet.
            </div>
          ) : (
            feedbackList.map((fb) => (
              <div
                key={fb._id}
                className={`rounded-xl border bg-white p-4 ${
                  fb.escalated ? "border-red-300 ring-1 ring-red-100" : "border-slate-200"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{fb.patient?.user?.name || "Patient"}</span>
                      <span className="rounded bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                        {fb.rating} / 5 ★
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${sentimentBadge[fb.sentiment]}`}>
                        AI: {fb.sentiment} ({fb.urgency} urgency)
                      </span>
                      {fb.escalated && (
                        <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-medium text-white">
                          Escalated Alert
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-sm text-slate-700">{fb.comment}</p>
                    {fb.suggestedAction && (
                      <p className="mt-1 text-xs text-slate-500">Recommended CRM Action: {fb.suggestedAction}</p>
                    )}
                  </div>
                  {user?.role === "admin" && fb.escalated && (
                    <button
                      type="button"
                      onClick={() => handleResolveFeedback(fb._id, false)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700"
                    >
                      <UserCheck className="h-3.5 w-3.5" /> Clear Escalation
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "tickets" && (
        <div className="space-y-4">
          {tickets.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
              No support tickets open.
            </div>
          ) : (
            tickets.map((t) => (
              <div key={t._id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-slate-900">{t.subject}</h3>
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${priorityBadge[t.priority]}`}>
                        {t.priority}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs capitalize text-slate-700">
                        {t.status.replace("_", " ")}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      From: {t.user?.name} • Category: {t.category}
                    </p>
                  </div>
                  <select
                    value={t.status}
                    onChange={(e) => handleTicketUpdate(t._id, { status: e.target.value })}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                  >
                    {["open", "in_progress", "resolved", "closed"].map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <p className="text-sm text-slate-700">{t.description}</p>

                {t.replies?.length > 0 && (
                  <div className="space-y-1.5 rounded-lg bg-slate-50 p-3 text-xs">
                    {t.replies.map((r, idx) => (
                      <div key={idx}>
                        <span className="font-semibold text-slate-800">{r.senderName || r.senderRole}:</span>{" "}
                        <span className="text-slate-700">{r.message}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    value={replyDrafts[t._id] || ""}
                    onChange={(e) => setReplyDrafts((p) => ({ ...p, [t._id]: e.target.value }))}
                    placeholder="Write staff response..."
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => handleTicketReply(t._id)}
                    className="rounded-lg bg-teal-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-teal-700"
                  >
                    Send Reply
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
