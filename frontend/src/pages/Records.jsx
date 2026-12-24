import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Edit3, FilePlus2, Paperclip, Plus, Sparkles, Trash2 } from "lucide-react";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";

const emptyPrescription = { medication: "", dosage: "", frequency: "", duration: "" };

export default function Records() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedPatientFilter = searchParams.get("patientId") || "";
  const isDoctor = user?.role === "doctor";
  const isStaff = isDoctor || user?.role === "admin";

  const [records, setRecords] = useState([]);
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editDiagnosis, setEditDiagnosis] = useState("");
  const [explanations, setExplanations] = useState({});
  const [explainingId, setExplainingId] = useState("");
  const [explainLang, setExplainLang] = useState("english");
  const [feedback, setFeedback] = useState({ type: "", text: "" });

  const [form, setForm] = useState({
    patientId: selectedPatientFilter,
    doctorId: "",
    diagnosis: "",
    symptomsText: "",
    notes: "",
    prescriptions: [{ ...emptyPrescription }],
  });

  const [labUpload, setLabUpload] = useState({ recordId: "", title: "", notes: "", file: null });

  const loadRecords = () => {
    setLoading(true);
    const params = selectedPatientFilter ? { patientId: selectedPatientFilter } : {};
    api
      .get("/records", { params })
      .then((res) => setRecords(res.data))
      .catch((err) => {
        setRecords([]);
        setFeedback({
          type: "error",
          text: err.response?.data?.message || "Could not load medical records. Please try again.",
        });
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadRecords();
  }, [selectedPatientFilter]);

  useEffect(() => {
    if (isStaff) {
      api.get("/patients").then((res) => setPatients(res.data)).catch(() => {});
    }
    if (user?.role === "admin") {
      api.get("/doctors").then((res) => setDoctors(res.data)).catch(() => {});
    }
  }, [isStaff, user?.role]);

  const handleCreateRecord = async (e) => {
    e.preventDefault();
    setFeedback({ type: "", text: "" });
    try {
      const payload = {
        patientId: form.patientId,
        doctorId: user?.role === "admin" ? form.doctorId : undefined,
        diagnosis: form.diagnosis,
        symptoms: form.symptomsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        prescriptions: form.prescriptions.filter((p) => p.medication.trim() && p.dosage.trim()),
        notes: form.notes,
      };
      await api.post("/records", payload);
      setForm({
        patientId: selectedPatientFilter,
        doctorId: "",
        diagnosis: "",
        symptomsText: "",
        notes: "",
        prescriptions: [{ ...emptyPrescription }],
      });
      setShowForm(false);
      setFeedback({ type: "success", text: "Medical record created successfully." });
      loadRecords();
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || "Failed to create medical record." });
    }
  };

  const handleUpdateRecord = async (e, recordId) => {
    e.preventDefault();
    try {
      await api.put(`/records/${recordId}`, { diagnosis: editDiagnosis, notes: editNotes });
      setEditingId("");
      setFeedback({ type: "success", text: "Medical record updated." });
      loadRecords();
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || "Failed to update record." });
    }
  };

  const handleUploadLab = async (e, recordId) => {
    e.preventDefault();
    setFeedback({ type: "", text: "" });
    try {
      const data = new FormData();
      if (labUpload.title) data.append("title", labUpload.title);
      if (labUpload.notes) data.append("notes", labUpload.notes);
      if (labUpload.file) data.append("file", labUpload.file);

      await api.post(`/records/${recordId}/lab-reports`, data, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setLabUpload({ recordId: "", title: "", notes: "", file: null });
      setFeedback({ type: "success", text: "Lab report attached." });
      loadRecords();
    } catch (err) {
      setFeedback({ type: "error", text: err.response?.data?.message || "Failed to attach lab report." });
    }
  };

  const handleDownloadPdf = async (recordId) => {
    try {
      const res = await api.get(`/records/${recordId}/pdf`, { responseType: "blob" });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `prescription-${recordId.slice(-8)}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setFeedback({ type: "error", text: "Could not download prescription PDF." });
    }
  };

  const handleViewLabFile = async (recordId, reportIdx, fileUrl) => {
    if (fileUrl && /^https:\/\//i.test(fileUrl)) {
      window.open(fileUrl, "_blank", "noopener,noreferrer");
      return;
    }
    try {
      const res = await api.get(`/records/${recordId}/lab-reports/${reportIdx}/file`, { responseType: "blob" });
      const url = URL.createObjectURL(res.data);
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setFeedback({ type: "error", text: "Lab report file could not be loaded." });
    }
  };

  const handleExplainRecord = async (recordId) => {
    setExplainingId(recordId);
    try {
      const res = await api.post(`/ai/explain-record/${recordId}`, { language: explainLang });
      setExplanations((prev) => ({ ...prev, [recordId]: res.data }));
    } catch {
      setFeedback({ type: "error", text: "Could not explain medical record." });
    } finally {
      setExplainingId("");
    }
  };

  const updatePrescriptionRow = (idx, field, value) => {
    setForm((prev) => ({
      ...prev,
      prescriptions: prev.prescriptions.map((row, i) => (i === idx ? { ...row, [field]: value } : row)),
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Medical Records</h1>
          <p className="text-sm text-slate-500">
            Electronic medical records, PDF prescriptions, protected lab reports, and AI plain-language explainers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {user?.role !== "admin" && (
            <select
              value={explainLang}
              onChange={(e) => setExplainLang(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
              title="AI Explainer Language"
            >
              <option value="english">AI Explain: English</option>
              <option value="malayalam">AI Explain: Manglish</option>
            </select>
          )}

          {isStaff && (
            <select
              value={selectedPatientFilter}
              onChange={(e) => {
                const val = e.target.value;
                setSearchParams(val ? { patientId: val } : {});
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">All Patients</option>
              {patients.map((pt) => (
                <option key={pt._id} value={pt._id}>
                  {pt.user?.name}
                </option>
              ))}
            </select>
          )}
          {isDoctor && (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
            >
              <FilePlus2 className="h-4 w-4" />
              {showForm ? "Close Form" : "New Record"}
            </button>
          )}
        </div>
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

      {showForm && isDoctor && (
        <form onSubmit={handleCreateRecord} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Create Medical Record</h2>
          <div className="grid gap-4 sm:grid-cols-2">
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

            {user?.role === "admin" && (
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
                      {d.user?.name} ({d.specialization})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Diagnosis</label>
              <input
                required
                value={form.diagnosis}
                onChange={(e) => setForm((p) => ({ ...p, diagnosis: e.target.value }))}
                placeholder="e.g., Acute Bronchitis"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Symptoms (comma-separated)</label>
              <input
                value={form.symptomsText}
                onChange={(e) => setForm((p) => ({ ...p, symptomsText: e.target.value }))}
                placeholder="Fever, Dry cough, Fatigue"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-slate-600">Prescriptions</label>
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, prescriptions: [...p.prescriptions, { ...emptyPrescription }] }))}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
              >
                <Plus className="h-3.5 w-3.5" /> Add Medication
              </button>
            </div>
            {form.prescriptions.map((item, idx) => (
              <div key={idx} className="grid gap-2 sm:grid-cols-5">
                <input
                  value={item.medication}
                  onChange={(e) => updatePrescriptionRow(idx, "medication", e.target.value)}
                  placeholder="Medication"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                <input
                  value={item.dosage}
                  onChange={(e) => updatePrescriptionRow(idx, "dosage", e.target.value)}
                  placeholder="Dosage (e.g. 500mg)"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                <input
                  value={item.frequency}
                  onChange={(e) => updatePrescriptionRow(idx, "frequency", e.target.value)}
                  placeholder="Frequency"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                <input
                  value={item.duration}
                  onChange={(e) => updatePrescriptionRow(idx, "duration", e.target.value)}
                  placeholder="Duration"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      prescriptions: p.prescriptions.filter((_, i) => i !== idx),
                    }))
                  }
                  disabled={form.prescriptions.length === 1}
                  className="inline-flex items-center justify-center rounded-lg border border-slate-200 px-2 py-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Doctor Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              placeholder="Follow-up instructions and lifestyle advice..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <button type="submit" className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700">
            Save Medical Record
          </button>
        </form>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Loading medical records...</p>
      ) : records.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No medical records found yet.
        </div>
      ) : (
        <div className="space-y-4">
          {records.map((rec) => (
            <div key={rec._id} className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">{rec.diagnosis}</h2>
                  <p className="text-xs text-slate-500">
                    {isStaff && `Patient: ${rec.patient?.user?.name || "Patient"} • `}
                    Doctor: {rec.doctor?.user?.name || "Doctor"} • {new Date(rec.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {user?.role !== "admin" && (
                    <button
                      type="button"
                      onClick={() => handleExplainRecord(rec._id)}
                      disabled={explainingId === rec._id}
                      className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {explainingId === rec._id ? "Explaining..." : "Explain Simply"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf(rec._id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Download className="h-3.5 w-3.5" /> Rx PDF
                  </button>
                  {isDoctor && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(editingId === rec._id ? "" : rec._id);
                        setEditDiagnosis(rec.diagnosis);
                        setEditNotes(rec.notes || "");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Edit
                    </button>
                  )}
                </div>
              </div>

              {editingId === rec._id && (
                <form onSubmit={(e) => handleUpdateRecord(e, rec._id)} className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-3">
                  <input
                    required
                    value={editDiagnosis}
                    onChange={(e) => setEditDiagnosis(e.target.value)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Updated clinical notes"
                    className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <button type="submit" className="rounded bg-teal-600 px-3 py-1.5 text-xs font-medium text-white">
                    Save Changes
                  </button>
                </form>
              )}

              {rec.symptoms?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {rec.symptoms.map((s, idx) => (
                    <span key={idx} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
                      {s}
                    </span>
                  ))}
                </div>
              )}

              {rec.prescriptions?.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Prescriptions</h3>
                  <div className="overflow-x-auto rounded-lg border border-slate-100">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-3 py-2 font-medium">Medication</th>
                          <th className="px-3 py-2 font-medium">Dosage</th>
                          <th className="px-3 py-2 font-medium">Frequency</th>
                          <th className="px-3 py-2 font-medium">Duration</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {rec.prescriptions.map((p, idx) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 font-medium text-slate-800">{p.medication}</td>
                            <td className="px-3 py-2">{p.dosage}</td>
                            <td className="px-3 py-2">{p.frequency || "—"}</td>
                            <td className="px-3 py-2">{p.duration || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {rec.labReports?.length > 0 && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Lab Reports</h3>
                  <div className="space-y-1.5">
                    {rec.labReports.map((rep, idx) => (
                      <div key={idx} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-slate-800">{rep.title}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                              rep.uploadedBy === "patient"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-teal-50 text-teal-700"
                            }`}
                          >
                            {rep.uploadedBy === "patient" ? "Patient Uploaded" : rep.uploadedBy === "admin" ? "Hospital Lab" : "Doctor"}
                          </span>
                          {rep.notes && <span className="text-slate-500">— {rep.notes}</span>}
                        </div>
                        {rep.fileUrl && (
                          <button
                            type="button"
                            onClick={() => handleViewLabFile(rec._id, idx, rep.fileUrl)}
                            className="inline-flex items-center gap-1 font-medium text-teal-700 hover:underline"
                          >
                            <Paperclip className="h-3.5 w-3.5" /> View Protected File
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {rec.notes && <p className="text-sm text-slate-600">{rec.notes}</p>}

              {explanations[rec._id] && (
                <div className="space-y-1.5 rounded-lg border border-teal-200 bg-teal-50/50 p-3 text-xs text-slate-800">
                  <div className="font-semibold text-teal-800">AI Plain-Language Explanation ({explainLang})</div>
                  <p className="whitespace-pre-wrap">{explanations[rec._id].explanation}</p>
                  <p className="text-[11px] text-slate-500">{explanations[rec._id].disclaimer}</p>
                </div>
              )}

              <div className="border-t border-slate-100 pt-3">
                {labUpload.recordId === rec._id ? (
                  <form onSubmit={(e) => handleUploadLab(e, rec._id)} className="grid gap-2 sm:grid-cols-4">
                    <input
                      required
                      value={labUpload.title}
                      onChange={(e) => setLabUpload((p) => ({ ...p, title: e.target.value }))}
                      placeholder={user?.role === "patient" ? "External report (e.g. Outside Blood CBC)" : "Report title (e.g. Blood CBC)"}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      value={labUpload.notes}
                      onChange={(e) => setLabUpload((p) => ({ ...p, notes: e.target.value }))}
                      placeholder={user?.role === "patient" ? "Lab name / date / note" : "Findings / notes"}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="file"
                      required={user?.role === "patient"}
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => setLabUpload((p) => ({ ...p, file: e.target.files?.[0] || null }))}
                      className="text-xs file:mr-2 file:rounded file:border-0 file:bg-teal-50 file:px-2 file:py-1 file:text-teal-700"
                    />
                    <div className="flex gap-2">
                      <button type="submit" className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-medium text-white">
                        Upload
                      </button>
                      <button
                        type="button"
                        onClick={() => setLabUpload({ recordId: "", title: "", notes: "", file: null })}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLabUpload({ recordId: rec._id, title: "", notes: "", file: null })}
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                  >
                    <Paperclip className="h-3.5 w-3.5" />{" "}
                    {user?.role === "patient" ? "Attach External Lab Report" : "Attach Lab Report"}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
