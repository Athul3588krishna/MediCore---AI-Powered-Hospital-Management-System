import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, DollarSign, ShieldCheck, TrendingUp, Users } from "lucide-react";
import api from "../services/api";

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadAnalytics = () => {
    setLoading(true);
    api
      .get("/admin/analytics")
      .then((res) => setData(res.data))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAnalytics();
  }, []);

  const toggleVerify = async (doctorId, current) => {
    await api.patch(`/admin/doctors/${doctorId}/verify`, { isVerified: !current });
    loadAnalytics();
  };

  if (loading && !data) {
    return <p className="text-sm text-slate-500">Loading Admin Analytics...</p>;
  }
  if (!data) {
    return <p className="text-sm text-red-600">Unable to load admin analytics.</p>;
  }

  const { overview, revenue, appointmentsByStatus, crmFunnel, feedbackStats, ticketStats, doctors, recentAuditLogs } = data;
  const maxFunnel = Math.max(crmFunnel.totalLeads, 1);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Admin Executive Analytics & Governance</h1>
        <p className="text-sm text-slate-500">
          Hospital revenue, CRM lead conversion funnel, AI sentiment alerts, doctor verification, and clinical audit logs.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <p className="text-xs text-slate-500">Collected Revenue</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">₹{revenue.paidTotal}</p>
            <p className="text-xs text-amber-600">Unpaid: ₹{revenue.unpaidTotal}</p>
          </div>
          <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700">
            <DollarSign className="h-6 w-6" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <p className="text-xs text-slate-500">CRM Leads Pipeline</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{crmFunnel.totalLeads}</p>
            <p className="text-xs text-teal-700">{crmFunnel.converted} converted</p>
          </div>
          <div className="rounded-xl bg-teal-50 p-3 text-teal-700">
            <TrendingUp className="h-6 w-6" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <p className="text-xs text-slate-500">Patient Satisfaction</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{feedbackStats.averageRating} / 5 ★</p>
            <p className="text-xs text-red-600">{feedbackStats.escalated} escalated alerts</p>
          </div>
          <div className="rounded-xl bg-amber-50 p-3 text-amber-700">
            <AlertCircle className="h-6 w-6" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <p className="text-xs text-slate-500">Patients & Doctors</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {overview.totalPatients} / {overview.totalDoctors}
            </p>
            <p className="text-xs text-slate-500">{ticketStats.urgent} urgent tickets open</p>
          </div>
          <div className="rounded-xl bg-blue-50 p-3 text-blue-700">
            <Users className="h-6 w-6" />
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">CRM Lead Conversion Funnel</h2>
          {[
            { label: "New Inquiries", count: crmFunnel.new, color: "bg-blue-500" },
            { label: "Contacted", count: crmFunnel.contacted, color: "bg-amber-500" },
            { label: "Appointment Booked", count: crmFunnel.booked, color: "bg-teal-500" },
            { label: "Converted to Patient", count: crmFunnel.converted, color: "bg-emerald-600" },
          ].map((stage) => (
            <div key={stage.label} className="space-y-1">
              <div className="flex justify-between text-xs text-slate-600">
                <span>{stage.label}</span>
                <span className="font-semibold text-slate-900">{stage.count}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                <div className={`h-full ${stage.color}`} style={{ width: `${Math.round((stage.count / maxFunnel) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Operations & AI Sentiment Summary</h2>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Total Appointments</p>
              <p className="text-lg font-bold text-slate-900">{appointmentsByStatus.total}</p>
              <p className="text-xs text-teal-700">{appointmentsByStatus.videoConsults} video teleconsults</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">High No-Show Risk</p>
              <p className="text-lg font-bold text-amber-700">{appointmentsByStatus.highNoShowRisk}</p>
              <p className="text-xs text-slate-500">Active high-risk slots</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Feedback Sentiment</p>
              <p className="text-xs text-emerald-700">Positive: {feedbackStats.positive}</p>
              <p className="text-xs text-red-700">Negative: {feedbackStats.negative}</p>
            </div>
            <div className="rounded-lg bg-slate-50 p-3">
              <p className="text-xs text-slate-500">EMR Records Created</p>
              <p className="text-lg font-bold text-slate-900">{overview.totalRecords}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-teal-700" />
            <h2 className="font-semibold text-slate-900">Doctor Credential Verification</h2>
          </div>
          <span className="text-xs text-slate-500">
            {doctors.filter((d) => !d.isVerified).length} pending approval
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...doctors]
            .sort((a, b) => Number(a.isVerified) - Number(b.isVerified))
            .map((d) => (
              <div
                key={d._id}
                className={`flex items-center justify-between rounded-lg border p-3 text-sm ${
                  d.isVerified ? "border-slate-100 bg-slate-50" : "border-amber-300 bg-amber-50/50"
                }`}
              >
                <div>
                  <p className="font-medium text-slate-900">{d.name}</p>
                  <p className="text-xs text-slate-500">
                    {d.specialization} • ₹{d.consultationFee}
                  </p>
                  {!d.isVerified && (
                    <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                      Pending Approval
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => toggleVerify(d._id, d.isVerified)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
                    d.isVerified ? "bg-emerald-50 text-emerald-700" : "bg-amber-600 text-white hover:bg-amber-700"
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {d.isVerified ? "Verified" : "Approve"}
                </button>
              </div>
            ))}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 font-semibold text-slate-900">Clinical & Financial Audit Trail</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2 font-medium">Timestamp</th>
                <th className="px-3 py-2 font-medium">Actor</th>
                <th className="px-3 py-2 font-medium">Action</th>
                <th className="px-3 py-2 font-medium">Resource</th>
                <th className="px-3 py-2 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentAuditLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-slate-500">
                    No audit entries logged yet.
                  </td>
                </tr>
              ) : (
                recentAuditLogs.map((log) => (
                  <tr key={log._id}>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-500">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-800">
                      {log.actorName} ({log.actorRole})
                    </td>
                    <td className="px-3 py-2 font-mono text-teal-700">{log.action}</td>
                    <td className="px-3 py-2">{log.resourceType}</td>
                    <td className="px-3 py-2 text-slate-600">{log.details || "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
