import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, FileText, RotateCcw, Send, Trash2, Upload } from "lucide-react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import SafeMessageText from "../components/SafeMessageText";

const starterQuestionsByRole = {
  patient: [
    "What are the hospital OPD timings?",
    "Which doctors are currently available?",
    "Do I have any unpaid invoices or upcoming appointments?",
    "What documents are needed for inpatient admission?",
  ],
  doctor: [
    "What are the hospital OPD timings and departments?",
    "Which specialists are currently available?",
    "What is our inpatient admission policy?",
    "Explain billing & insurance policy rules.",
  ],
  admin: [
    "Summarize admission and billing policy guidelines.",
    "Which doctors are currently available?",
    "What are the hospital OPD timings?",
    "List departments and services offered.",
  ],
};

const makeMsgId = () => `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const INITIAL_MESSAGE = {
  id: "msg-welcome",
  role: "assistant",
  text: "Hello! I am the MediCore AI Assistant. Ask me about hospital departments, OPD timings, live doctor availability, your appointments/billing, or policies.",
  sources: [],
};

export default function AiAssistant() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === "admin";
  const starterQuestions = starterQuestionsByRole[user?.role] || starterQuestionsByRole.patient;
  const storageKey = `medicore_ai_chat_${user?.id || user?._id || "guest"}`;

  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((m, i) => ({ id: m.id || `msg-restored-${i}`, ...m }));
        }
      }
    } catch {
      // ignore storage errors
    }
    return [INITIAL_MESSAGE];
  });
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState({ checked: false, connected: false, mode: "", retrievalMode: "", message: "" });
  const [documents, setDocuments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [docFeedback, setDocFeedback] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState("");
  const messagesEndRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages.slice(-30)));
    } catch {
      // ignore quota errors
    }
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, storageKey]);

  const loadServiceInfo = async () => {
    try {
      const healthRes = await api.get("/ai/health");
      setStatus({
        checked: true,
        connected: Boolean(healthRes.data.connected),
        mode: healthRes.data.llm_mode || "",
        retrievalMode: healthRes.data.retrieval_mode || "",
        message: healthRes.data.message || "",
      });
      if (healthRes.data.connected) {
        const docsRes = await api.get("/ai/documents");
        setDocuments(docsRes.data.documents || []);
      }
    } catch {
      setStatus({ checked: true, connected: false, mode: "", retrievalMode: "", message: "Could not reach backend AI proxy." });
    }
  };

  useEffect(() => {
    loadServiceInfo();
  }, []);

  const askQuestion = async (questionText) => {
    const question = questionText.trim();
    if (!question || sending) return;

    const history = messages.map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, { id: makeMsgId(), role: "user", text: question, sources: [] }]);
    setInput("");
    setSending(true);

    try {
      const res = await api.post("/ai/chat", { question, history });
      setMessages((prev) => [
        ...prev,
        {
          id: makeMsgId(),
          role: "assistant",
          text: res.data.answer || "No response received.",
          sources: res.data.sources || [],
          suggestedAction: res.data.suggested_action || null,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: makeMsgId(),
          role: "assistant",
          text:
            err.response?.data?.message ||
            "AI RAG service is currently offline. Please start ai-service on port 8000.",
          sources: [],
          isError: true,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleSend = (e) => {
    e.preventDefault();
    askQuestion(input);
  };

  const handleClearChat = () => {
    setMessages([INITIAL_MESSAGE]);
    localStorage.removeItem(storageKey);
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setDocFeedback("");
    try {
      const formData = new FormData();
      formData.append("file", file);
      await api.post("/ai/documents", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setDocFeedback(`Indexed "${file.name}" into knowledge base.`);
      await loadServiceInfo();
    } catch (err) {
      setDocFeedback(err.response?.data?.message || "Failed to upload document.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleDeleteDoc = async (docId) => {
    try {
      await api.delete(`/ai/documents/${docId}`);
      setConfirmDeleteId("");
      setDocFeedback("Document removed from knowledge base.");
      await loadServiceInfo();
    } catch (err) {
      setDocFeedback(err.response?.data?.message || "Failed to delete document.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">AI Assistant</h1>
          <p className="text-sm text-slate-500">
            Context-aware RAG hospital assistant connected to live doctor schedules, appointments, and billing.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {status.checked && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                status.connected ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
              }`}
            >
              {status.connected
                ? `RAG Connected (${status.mode}${status.retrievalMode ? ` • ${status.retrievalMode}` : ""})`
                : "RAG Offline (Start ai-service on :8000)"}
            </span>
          )}
          <button
            type="button"
            onClick={handleClearChat}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset Chat
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex h-[540px] flex-col rounded-xl border border-slate-200 bg-white lg:col-span-2">
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm ${
                    m.role === "user"
                      ? "bg-teal-600 text-white"
                      : m.isError
                      ? "bg-amber-50 text-amber-900"
                      : "bg-slate-100 text-slate-800"
                  }`}
                >
                  {m.role === "assistant" ? (
                    <SafeMessageText text={m.text} />
                  ) : (
                    <p className="whitespace-pre-wrap">{m.text}</p>
                  )}
                  {m.suggestedAction?.route && (
                    <button
                      type="button"
                      onClick={() => navigate(m.suggestedAction.route)}
                      className="mt-2 inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1 text-xs font-medium text-white hover:bg-teal-700"
                    >
                      {m.suggestedAction.label} <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                  {m.sources?.length > 0 && (
                    <div className="mt-2 border-t border-slate-200/70 pt-1.5 text-xs text-slate-500">
                      Sources: {m.sources.map((s) => s.source).join(", ")}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className="rounded-xl bg-slate-100 px-4 py-2.5 text-sm text-slate-500">
                  Searching hospital documents & live records...
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="flex flex-wrap gap-1.5 border-t border-slate-100 px-3 py-2">
            {starterQuestions.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => askQuestion(q)}
                className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600 hover:border-teal-300 hover:text-teal-700"
              >
                {q}
              </button>
            ))}
          </div>

          <form onSubmit={handleSend} className="flex gap-2 border-t border-slate-200 p-3">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about doctors, your appointments, bills, departments, or policies..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-teal-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>
        </div>

        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <h2 className="font-semibold text-slate-900">Hospital Knowledge Base</h2>
            <p className="text-xs text-slate-500">Indexed documents used by the RAG assistant.</p>
          </div>

          {isAdmin && (
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-teal-400 bg-teal-50/50 px-3 py-2.5 text-xs font-medium text-teal-700 hover:bg-teal-50">
              <Upload className="h-4 w-4" />
              {uploading ? "Indexing document..." : "Upload PDF / TXT / MD"}
              <input type="file" accept=".pdf,.txt,.md" onChange={handleFileUpload} className="hidden" disabled={uploading} />
            </label>
          )}

          {docFeedback && <p className="text-xs text-teal-700">{docFeedback}</p>}

          {documents.length === 0 ? (
            <p className="text-xs text-slate-500">
              {status.connected ? "No documents indexed yet." : "Connect AI service to view indexed documents."}
            </p>
          ) : (
            <ul className="space-y-2">
              {documents.map((doc) => (
                <li
                  key={doc.doc_id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <FileText className="h-3.5 w-3.5 shrink-0 text-teal-700" />
                    <div className="truncate">
                      <p className="truncate font-medium text-slate-800">{doc.filename}</p>
                      <p className="text-[11px] text-slate-500">{doc.chunks} chunks</p>
                    </div>
                  </div>
                  {isAdmin &&
                    (confirmDeleteId === doc.doc_id ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteDoc(doc.doc_id)}
                          className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-red-700"
                        >
                          Remove
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId("")}
                          className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] text-slate-600"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(doc.doc_id)}
                        className="text-slate-400 hover:text-red-600"
                        title="Remove document"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ))}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
