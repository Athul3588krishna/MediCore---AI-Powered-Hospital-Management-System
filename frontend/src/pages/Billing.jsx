import { useEffect, useMemo, useState } from "react";
import { Download, Plus, Receipt, Search, Trash2 } from "lucide-react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useRealtime } from "../hooks/useRealtime";
import PaymentCheckoutModal from "../components/PaymentCheckoutModal";
import ConfirmDialog from "../components/ConfirmDialog";

const statusStyle = {
  paid: "bg-emerald-50 text-emerald-700",
  unpaid: "bg-amber-50 text-amber-700",
  refunded: "bg-purple-50 text-purple-700",
  cancelled: "bg-slate-100 text-slate-600",
};

export default function Billing() {
  const { user } = useAuth();
  const isAdmin = user?.role === "admin";
  const isDoctor = user?.role === "doctor";
  const isStaff = isDoctor || isAdmin;

  const [invoices, setInvoices] = useState([]);
  const [patients, setPatients] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState({});
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [checkoutTarget, setCheckoutTarget] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [form, setForm] = useState({
    patientId: "",
    items: [{ description: "Consultation Fee", amount: "500" }],
  });
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  const loadInvoices = () => {
    api
      .get("/invoices")
      .then((res) => setInvoices(res.data))
      .catch((err) => {
        setFeedback({
          type: "error",
          text: err.response?.data?.message || "Could not load invoices. Please refresh.",
        });
      });
  };

  useEffect(() => {
    loadInvoices();
    if (isAdmin) {
      api.get("/patients").then((res) => setPatients(res.data)).catch(() => {});
    }
  }, [isAdmin]);

  useRealtime((evt) => {
    if (evt.type === "invoice:updated") {
      loadInvoices();
    }
  });

  const handleDownloadPdf = async (id) => {
    try {
      const res = await api.get(`/invoices/${id}/pdf`, { responseType: "blob" });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `invoice-${id.slice(-8)}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setFeedback({ type: "error", text: "Could not download invoice PDF." });
    }
  };

  const handlePayConfirm = async (selectedMethod, refCode) => {
    if (!checkoutTarget) return;
    setFeedback({ type: "", text: "" });
    await api.patch(`/invoices/${checkoutTarget.invoice._id}/pay`, {
      paymentMethod: selectedMethod,
      paymentRef: refCode,
    });
    setFeedback({ type: "success", text: `Payment recorded via ${selectedMethod.toUpperCase()} (${refCode}). Receipt is ready.` });
    loadInvoices();
  };

  const openCheckout = (inv) => {
    const method = paymentMethods[inv._id] || (isAdmin ? "cash" : "upi");
    setCheckoutTarget({ invoice: inv, method });
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setFeedback({ type: "", text: "" });
    setCancelling(true);
    try {
      await api.patch(`/invoices/${cancelTarget._id}/cancel`);
      setCancelTarget(null);
      setFeedback({ type: "success", text: "Invoice cancelled." });
      loadInvoices();
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || "Could not cancel invoice." });
    } finally {
      setCancelling(false);
    }
  };

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter !== "all" && inv.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        inv.invoiceNumber,
        inv._id,
        inv.patient?.user?.name,
        inv.patient?.user?.email,
        inv.paymentRef,
        inv.refundRef,
        ...(inv.items || []).map((i) => i.description),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [invoices, statusFilter, searchQuery]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setFeedback({ type: "", text: "" });
    try {
      const items = form.items.map((item) => ({
        description: item.description,
        amount: Number(item.amount),
      }));
      await api.post("/invoices", { patientId: form.patientId, items });
      setForm({ patientId: "", items: [{ description: "Consultation Fee", amount: "500" }] });
      setShowCreate(false);
      setFeedback({ type: "success", text: "Invoice created successfully." });
      loadInvoices();
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || "Failed to create invoice." });
    }
  };

  const draftTotal = form.items.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Billing & Invoices</h1>
          <p className="text-sm text-slate-500">
            {isDoctor
              ? "Read-only billing status for your booked patients. Payments & invoice adjustments are handled by the Billing Desk."
              : "View itemized hospital invoices and settle payments."}
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
          >
            <Receipt className="h-4 w-4" />
            {showCreate ? "Close Form" : "Create Invoice"}
          </button>
        )}
      </div>

      {feedback.text && (
        <div
          className={`rounded-lg px-4 py-2.5 text-sm ${
            feedback.type === "error" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showCreate && isAdmin && (
        <form onSubmit={handleCreate} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Generate New Invoice</h2>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Patient</label>
            <select
              required
              value={form.patientId}
              onChange={(e) => setForm((p) => ({ ...p, patientId: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm sm:max-w-md"
            >
              <option value="">Select Patient</option>
              {patients.map((pt) => (
                <option key={pt._id} value={pt._id}>
                  {pt.user?.name} ({pt.user?.email})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-600">Billing Items</label>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, items: [...p.items, { description: "", amount: "" }] }))}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
              >
                <Plus className="h-3.5 w-3.5" /> Add Item
              </button>
            </div>
            {form.items.map((item, idx) => (
              <div key={idx} className="flex gap-2">
                <input
                  required
                  value={item.description}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      items: p.items.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r)),
                    }))
                  }
                  placeholder="Service description"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <input
                  required
                  type="number"
                  min={0}
                  value={item.amount}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      items: p.items.map((r, i) => (i === idx ? { ...r, amount: e.target.value } : r)),
                    }))
                  }
                  placeholder="Amount"
                  className="w-32 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
                <button
                  type="button"
                  disabled={form.items.length === 1}
                  onClick={() => setForm((p) => ({ ...p, items: p.items.filter((_, i) => i !== idx) }))}
                  className="rounded-lg border border-slate-200 px-2.5 text-slate-500 hover:bg-slate-50 disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 pt-3">
            <span className="text-sm font-semibold text-slate-800">Total: ₹{draftTotal}</span>
            <button type="submit" className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">
              Create Invoice
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {["all", "unpaid", "paid", "refunded", "cancelled"].map((st) => {
            const count = st === "all" ? invoices.length : invoices.filter((i) => i.status === st).length;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                  statusFilter === st
                    ? "bg-teal-600 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {st} ({count})
              </button>
            );
          })}
        </div>
        <div className="relative sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search invoice, patient, TXN..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-4 py-3 font-medium">Invoice</th>
              {isStaff && <th className="px-4 py-3 font-medium">Patient</th>}
              <th className="px-4 py-3 font-medium">Items</th>
              <th className="px-4 py-3 font-medium">Total</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredInvoices.length === 0 ? (
              <tr>
                <td colSpan={isStaff ? 6 : 5} className="px-4 py-6 text-center text-slate-500">
                  No invoices match this view.
                </td>
              </tr>
            ) : (
              filteredInvoices.map((inv) => (
                <tr key={inv._id} className="align-top">
                  <td className="px-4 py-3">
                    <div className="font-mono text-xs font-semibold text-slate-800">
                      {inv.invoiceNumber || `#${inv._id.slice(-8)}`}
                    </div>
                    <div className="text-xs text-slate-500">{new Date(inv.createdAt).toLocaleDateString()}</div>
                  </td>
                  {isStaff && (
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{inv.patient?.user?.name || "Patient"}</div>
                      <div className="text-xs text-slate-500">{inv.patient?.user?.email}</div>
                    </td>
                  )}
                  <td className="px-4 py-3">
                    <ul className="space-y-0.5 text-xs text-slate-600">
                      {inv.items?.map((item, idx) => (
                        <li key={idx}>
                          {item.description}: <span className="font-medium text-slate-800">₹{item.amount}</span>
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900">₹{inv.totalAmount}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${
                        statusStyle[inv.status] || "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {inv.status}
                    </span>
                    {(inv.status === "paid" || inv.status === "refunded") && inv.paymentMethod && (
                      <div className="mt-1 text-xs uppercase text-slate-500">{inv.paymentMethod}</div>
                    )}
                    {inv.paymentRef && (
                      <div className="mt-0.5 font-mono text-[10px] text-slate-400">{inv.paymentRef}</div>
                    )}
                    {inv.status === "refunded" && inv.refundRef && (
                      <div className="mt-0.5 font-mono text-[10px] font-medium text-purple-700">
                        Refund: {inv.refundRef}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {inv.status === "unpaid" ? (
                      isDoctor ? (
                        <span className="text-xs text-amber-700">Awaiting billing desk settlement</span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={paymentMethods[inv._id] || (isAdmin ? "cash" : "upi")}
                            onChange={(e) => setPaymentMethods((p) => ({ ...p, [inv._id]: e.target.value }))}
                            className="rounded border border-slate-300 px-2 py-1 text-xs"
                          >
                            <option value="upi">UPI</option>
                            <option value="card">Card</option>
                            <option value="online">Online</option>
                            {isAdmin && <option value="cash">Cash</option>}
                            {isAdmin && <option value="insurance">Insurance</option>}
                          </select>
                          <button
                            type="button"
                            onClick={() => openCheckout(inv)}
                            className="rounded bg-teal-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-700"
                          >
                            {isAdmin ? "Mark Paid" : "Pay Now"}
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => setCancelTarget(inv)}
                              className="rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      )
                    ) : (
                      <span className="text-xs text-slate-400">
                        {inv.status === "refunded" && inv.refundedAt
                          ? `Refunded ${new Date(inv.refundedAt).toLocaleDateString()}`
                          : inv.paidAt
                          ? `Paid ${new Date(inv.paidAt).toLocaleDateString()}`
                          : "Closed"}
                      </span>
                    )}
                    <div className="mt-1.5">
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(inv._id)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Download className="h-3 w-3" /> PDF Receipt
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Payment Simulation Modal */}
      {checkoutTarget && (
        <PaymentCheckoutModal
          title={isAdmin ? "Record Payment Collection" : "MediCore Demo Checkout"}
          invoiceLabel={checkoutTarget.invoice.invoiceNumber || `#${checkoutTarget.invoice._id.slice(-8)}`}
          amount={checkoutTarget.invoice.totalAmount}
          initialMethod={checkoutTarget.method}
          isAdmin={isAdmin}
          onConfirm={handlePayConfirm}
          onClose={() => setCheckoutTarget(null)}
        />
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Unpaid Invoice?"
        message={`Invoice ${cancelTarget?.invoiceNumber || ""} (₹${cancelTarget?.totalAmount ?? 0}) will be permanently marked cancelled.`}
        confirmLabel="Cancel Invoice"
        tone="danger"
        loading={cancelling}
        onConfirm={handleConfirmCancel}
        onClose={() => setCancelTarget(null)}
      />
    </div>
  );
}
