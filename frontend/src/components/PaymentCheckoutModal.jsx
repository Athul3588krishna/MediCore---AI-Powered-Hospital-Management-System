import { useMemo, useState } from "react";
import {
  Building2,
  CheckCircle2,
  CreditCard,
  Loader2,
  Lock,
  ShieldCheck,
  Smartphone,
  Wallet,
  X,
} from "lucide-react";

const TEST_BANKS = ["State Bank of India", "HDFC Bank", "ICICI Bank", "Federal Bank", "Axis Bank"];

function formatCardNumber(raw) {
  const digits = raw.replace(/\D/g, "").slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
}

function formatExpiry(raw) {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function detectCardBrand(digits) {
  if (digits.startsWith("4")) return "VISA";
  if (/^(5[1-5]|2[2-7])/.test(digits)) return "Mastercard";
  if (/^(60|65|81|82)/.test(digits)) return "RuPay";
  return "CARD";
}

function isValidExpiry(expiry) {
  const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(expiry);
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  return year > currentYear || (year === currentYear && month >= currentMonth);
}

export default function PaymentCheckoutModal({
  title = "Confirm Payment",
  subtitle,
  invoiceLabel,
  amount,
  initialMethod = "upi",
  isAdmin = false,
  noteText,
  onConfirm,
  onClose,
}) {
  const allowedMethods = useMemo(
    () =>
      isAdmin
        ? [
            { id: "cash", label: "Cash", icon: Wallet },
            { id: "insurance", label: "Insurance", icon: ShieldCheck },
            { id: "upi", label: "UPI", icon: Smartphone },
            { id: "card", label: "Card", icon: CreditCard },
            { id: "online", label: "Net Banking", icon: Building2 },
          ]
        : [
            { id: "upi", label: "UPI", icon: Smartphone },
            { id: "card", label: "Card", icon: CreditCard },
            { id: "online", label: "Net Banking", icon: Building2 },
          ],
    [isAdmin]
  );

  const safeInitial = allowedMethods.some((m) => m.id === initialMethod)
    ? initialMethod
    : allowedMethods[0].id;

  const [method, setMethod] = useState(safeInitial);
  const [cardNumber, setCardNumber] = useState("");
  const [cardName, setCardName] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvv, setCardCvv] = useState("");
  const [upiId, setUpiId] = useState("");
  const [bank, setBank] = useState(TEST_BANKS[0]);

  const [stage, setStage] = useState("form"); // form | processing | success
  const [error, setError] = useState("");
  const [refCode] = useState(() => `TXN-${Date.now().toString().slice(-6)}-${Math.floor(1000 + Math.random() * 9000)}`);

  const cardDigits = cardNumber.replace(/\D/g, "");
  const cardBrand = detectCardBrand(cardDigits);
  const last4 = cardDigits.length >= 4 ? cardDigits.slice(-4) : "••••";

  const fillTestCard = () => {
    setCardNumber("4111 1111 1111 1111");
    setCardName("Demo Patient");
    setCardExpiry("12/28");
    setCardCvv("123");
    setError("");
  };

  const validateBeforePay = () => {
    if (isAdmin && ["cash", "insurance"].includes(method)) return null;

    if (method === "card" && !isAdmin) {
      if (cardDigits.length !== 16) return "Enter a valid 16-digit card number (or click 'Use Test Card').";
      if (cardName.trim().length < 2) return "Enter the cardholder name.";
      if (!isValidExpiry(cardExpiry)) return "Enter a valid future expiry date in MM/YY format.";
      if (!/^\d{3,4}$/.test(cardCvv)) return "Enter a valid 3 or 4 digit CVV.";
    }
    if (method === "upi" && !isAdmin) {
      if (upiId.trim() && !/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(upiId.trim())) {
        return "Enter a valid UPI ID (e.g., name@okaxis) or leave blank for quick demo.";
      }
    }
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    const validationErr = validateBeforePay();
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setStage("processing");
    try {
      // Simulate brief bank / gateway authorization for online demos
      if (!isAdmin || ["card", "upi", "online"].includes(method)) {
        await new Promise((resolve) => setTimeout(resolve, 1100));
      }
      // Never send raw card/CVV details to the backend — only the method and demo reference ID
      await onConfirm(method, refCode);
      setStage("success");
    } catch (err) {
      setStage("form");
      setError(err?.response?.data?.message || err?.message || "Payment failed. Please try again.");
    }
  };

  const displayCardNumber = cardNumber || "•••• •••• •••• ••••";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-teal-50 p-2 text-teal-700">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
              <p className="text-xs text-slate-500">
                {subtitle || (invoiceLabel ? `Invoice ${invoiceLabel}` : "MediCore AI Demo Checkout")}
              </p>
            </div>
          </div>
          {stage !== "processing" && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Close payment modal"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Amount Summary Bar */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-6 py-3">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Total Payable</div>
            {invoiceLabel && <div className="font-mono text-[11px] text-slate-600">{invoiceLabel}</div>}
          </div>
          <div className="text-2xl font-bold text-slate-900">₹{amount}</div>
        </div>

        {stage === "processing" ? (
          <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
            <Loader2 className="h-10 w-10 animate-spin text-teal-600" />
            <p className="text-sm font-semibold text-slate-900">
              {method === "card"
                ? `Authorizing ${cardBrand} •••• ${last4}...`
                : method === "upi"
                ? "Verifying UPI approval..."
                : method === "online"
                ? `Connecting to ${bank}...`
                : "Recording payment..."}
            </p>
            <p className="text-xs text-slate-500">Please do not close this window (simulated demo gateway).</p>
          </div>
        ) : stage === "success" ? (
          <div className="space-y-4 px-6 py-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <CheckCircle2 className="h-8 w-8" />
            </div>
            <div>
              <h4 className="text-lg font-bold text-slate-900">Payment Approved!</h4>
              <p className="mt-1 text-xs text-slate-500">
                ₹{amount} settled via{" "}
                <span className="font-semibold uppercase text-slate-700">
                  {method === "card" && !isAdmin ? `${cardBrand} •••• ${last4}` : method}
                </span>
              </p>
            </div>
            <div className="mx-auto max-w-xs space-y-1 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Ref ID (Demo)</span>
                <span className="font-mono font-semibold text-slate-800">{refCode}</span>
              </div>
              {invoiceLabel && (
                <div className="flex justify-between">
                  <span>Invoice</span>
                  <span className="font-mono text-slate-800">{invoiceLabel}</span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
            {/* Payment Method Selector Tabs */}
            <div className={`grid gap-1.5 ${allowedMethods.length > 3 ? "grid-cols-3 sm:grid-cols-5" : "grid-cols-3"}`}>
              {allowedMethods.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setMethod(id);
                    setError("");
                  }}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-[11px] font-semibold transition ${
                    method === id
                      ? "border-teal-600 bg-teal-50 text-teal-800 ring-1 ring-teal-600"
                      : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>}

            {/* Card Payment Simulation */}
            {method === "card" && !isAdmin && (
              <div className="space-y-3">
                {/* Live Virtual Card Preview */}
                <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-slate-900 via-teal-900 to-emerald-800 p-4 text-white shadow-md">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-widest text-teal-200">
                      Demo Virtual Card
                    </span>
                    <span className="rounded bg-white/15 px-2 py-0.5 text-[11px] font-bold tracking-wider">
                      {cardBrand}
                    </span>
                  </div>
                  <div className="mt-5 font-mono text-base tracking-[0.18em] sm:text-lg">
                    {displayCardNumber}
                  </div>
                  <div className="mt-4 flex items-end justify-between text-[11px]">
                    <div>
                      <div className="text-[9px] uppercase text-teal-200/80">Cardholder</div>
                      <div className="font-medium uppercase tracking-wide">{cardName || "YOUR NAME"}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[9px] uppercase text-teal-200/80">Expires</div>
                      <div className="font-mono font-semibold">{cardExpiry || "MM/YY"}</div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={fillTestCard}
                    className="text-[11px] font-semibold text-teal-700 hover:underline"
                  >
                    Use Test Card (4111 •••• 1111)
                  </button>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Card Number</label>
                  <input
                    inputMode="numeric"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                    placeholder="4111 1111 1111 1111"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Name on Card</label>
                  <input
                    value={cardName}
                    onChange={(e) => setCardName(e.target.value)}
                    placeholder="Arun Nair"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">Expiry (MM/YY)</label>
                    <input
                      inputMode="numeric"
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(formatExpiry(e.target.value))}
                      placeholder="12/28"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">CVV</label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={cardCvv}
                      onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      placeholder="•••"
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm focus:border-teal-600 focus:outline-none"
                    />
                  </div>
                </div>

                <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                  Demo simulation: card inputs are validated locally in your browser and never sent to or stored on the server.
                </p>
              </div>
            )}

            {/* UPI Simulation */}
            {method === "upi" && !isAdmin && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <label className="block text-xs font-medium text-slate-700">UPI ID (Optional for demo)</label>
                <div className="flex gap-2">
                  <input
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="name@okaxis"
                    className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setUpiId("demo@okmedicore")}
                    className="rounded-lg border border-teal-200 bg-teal-50 px-2.5 text-[11px] font-semibold text-teal-800 hover:bg-teal-100"
                  >
                    Fill Demo
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">Simulates instant UPI collect approval.</p>
              </div>
            )}

            {/* Net Banking Simulation */}
            {method === "online" && !isAdmin && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <label className="block text-xs font-medium text-slate-700">Select Bank (Demo)</label>
                <select
                  value={bank}
                  onChange={(e) => setBank(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {TEST_BANKS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500">Simulates bank redirect & instant confirmation.</p>
              </div>
            )}

            {/* Admin Manual Collection Note */}
            {isAdmin && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                Recording manual billing-desk settlement via <span className="font-semibold uppercase text-slate-800">{method}</span>.
                Reference: <span className="font-mono text-slate-800">{refCode}</span>
              </div>
            )}

            {noteText && <p className="text-[11px] text-slate-500">{noteText}</p>}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-teal-700"
              >
                <Lock className="h-3.5 w-3.5" />
                {isAdmin ? "Confirm & Record Paid" : `Pay ₹${amount}`}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
