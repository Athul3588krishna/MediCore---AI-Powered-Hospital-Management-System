const Doctor = require("../models/Doctor");
const Patient = require("../models/Patient");
const Appointment = require("../models/Appointment");
const Invoice = require("../models/Invoice");
const MedicalRecord = require("../models/MedicalRecord");
const { assertValidObjectId, escapeRegex } = require("../utils/validators");
const { recordAudit } = require("../utils/auditLogger");
const { assertDoctorHasPatientBooking } = require("../utils/doctorScope");
const { fetchAi, localTriageFallback } = require("../services/aiClient");

const ALLOWED_EXPLAIN_LANGUAGES = new Set(["english", "malayalam", "manglish", "ml"]);
const SAFE_DOC_ID_RE = /^[a-zA-Z0-9._-]+$/;

const buildLivePortalContext = async (user) => {
    try {
        if (!Doctor.db || Doctor.db.readyState !== 1) return {};
        const doctors = await Doctor.find({ isAvailable: true, isVerified: true }).populate("user", "name").limit(50);
        const context = {
            available_doctors: doctors.map((d) => ({
                id: String(d._id),
                name: d.user?.name || "Doctor",
                specialization: d.specialization,
                consultationFee: d.consultationFee,
            })),
        };

        if (user?.role === "patient") {
            const patient = await Patient.findOne({ user: user._id });
            if (patient) {
                const [appts, invoices] = await Promise.all([
                    Appointment.find({ patient: patient._id, status: { $in: ["pending", "confirmed"] } })
                        .populate({ path: "doctor", populate: { path: "user", select: "name" } })
                        .sort({ date: 1 })
                        .limit(10),
                    Invoice.find({ patient: patient._id, status: "unpaid" }).limit(10),
                ]);
                context.upcoming_appointments = appts.map((a) => ({
                    date: new Date(a.date).toISOString().slice(0, 10),
                    timeSlot: a.timeSlot,
                    status: a.status,
                    visitType: a.visitType || "in_person",
                    doctor_or_patient: a.doctor?.user?.name || "Doctor",
                }));
                context.unpaid_invoices = invoices.map((i) => ({
                    id: String(i._id).slice(-8),
                    totalAmount: i.totalAmount,
                    status: i.status,
                }));
            }
        }
        return context;
    } catch {
        return {};
    }
};

/**
 * Check whether the Python FastAPI RAG service is reachable.
 */
const checkAiHealth = async (req, res) => {
    try {
        const { response, data } = await fetchAi("/health", { timeoutMs: 3000 });
        if (!response.ok) {
            return res.json({ connected: false, message: data.detail || "AI service unhealthy" });
        }
        return res.json({ connected: true, ...data });
    } catch {
        return res.json({
            connected: false,
            message: "AI RAG service is offline. Start ai-service on port 8000 to enable live document Q&A.",
        });
    }
};

/**
 * Forward a user question to the RAG pipeline with live hospital context.
 */
const chatWithAi = async (req, res) => {
    const { question, history = [] } = req.body;
    if (!question || !String(question).trim()) {
        return res.status(400).json({ message: "Question is required" });
    }
    const trimmedQuestion = String(question).trim().slice(0, 2000);
    const liveContext = await buildLivePortalContext(req.user);

    try {
        const { response, data } = await fetchAi("/api/ai/chat", {
            method: "POST",
            body: {
                question: trimmedQuestion,
                history: Array.isArray(history)
                    ? history.slice(-10).map((h) => ({
                          role: h?.role === "assistant" ? "assistant" : "user",
                          text: String(h?.text || "").slice(0, 2000),
                      }))
                    : [],
                user_role: req.user?.role || "patient",
                live_context: liveContext,
            },
            timeoutMs: 30000,
        });
        if (!response.ok) {
            return res.status(response.status).json({ message: data.detail || data.message || "AI query failed" });
        }
        return res.json(data);
    } catch {
        return res.status(503).json({
            message: "AI RAG service is unavailable. Make sure FastAPI ai-service is running on port 8000.",
        });
    }
};

/**
 * Triage symptoms to specialist departments and match available MediCore doctors.
 */
const triageSymptoms = async (req, res) => {
    const { symptoms, age, gender } = req.body;
    if (!symptoms || String(symptoms).trim().length < 2) {
        return res.status(400).json({ message: "Please describe your symptoms" });
    }

    const cleanedSymptoms = String(symptoms).trim().slice(0, 1500);
    let triageResult;
    try {
        const { response, data } = await fetchAi("/api/ai/triage", {
            method: "POST",
            body: { symptoms: cleanedSymptoms, age, gender },
            timeoutMs: 15000,
        });
        triageResult = response.ok ? data : localTriageFallback(cleanedSymptoms);
    } catch {
        triageResult = localTriageFallback(cleanedSymptoms);
    }

    let matchedDoctors = [];
    try {
        if (Doctor.db?.readyState === 1 && Array.isArray(triageResult.recommended_departments)) {
            const deptsRegex = triageResult.recommended_departments
                .filter((d) => typeof d === "string" && d.trim())
                .slice(0, 5)
                .map((d) => new RegExp(escapeRegex(d.trim()), "i"));
            if (deptsRegex.length > 0) {
                matchedDoctors = await Doctor.find({
                    isAvailable: true,
                    isVerified: true,
                    specialization: { $in: deptsRegex },
                })
                    .populate("user", "name email")
                    .limit(6);
            }
        }
    } catch {
        matchedDoctors = [];
    }

    return res.json({ ...triageResult, matchedDoctors });
};

/**
 * Summarize a patient's longitudinal clinical history for doctors/admins.
 * Direct patient identifiers (name/email/phone) are omitted before calling the external AI service.
 */
const summarizePatient = async (req, res) => {
    assertValidObjectId(req.params.patientId, "patient ID");
    if (req.user.role === "doctor") {
        await assertDoctorHasPatientBooking(req.user._id, req.params.patientId);
    }
    const patient = await Patient.findById(req.params.patientId).populate("user", "name");
    if (!patient) {
        return res.status(404).json({ message: "Patient not found" });
    }

    const records = await MedicalRecord.find({ patient: patient._id }).sort({ createdAt: -1 }).limit(10);
    const patientDisplayName = patient.user?.name || "Patient";
    const payload = {
        // De-identify before sending clinical details to external LLM service
        patient_name: "Patient",
        allergies: patient.allergies || [],
        medical_history: patient.medicalHistory || [],
        records: records.map((r) => ({
            diagnosis: r.diagnosis,
            symptoms: r.symptoms || [],
            prescriptions: r.prescriptions || [],
            createdAt: r.createdAt,
        })),
    };

    let result;
    try {
        const { response, data } = await fetchAi("/api/ai/summarize-patient", {
            method: "POST",
            body: payload,
            timeoutMs: 20000,
        });
        if (response.ok) {
            result = data;
        }
    } catch {
        // Fallback below
    }

    if (!result) {
        const meds = [];
        const diags = [...(patient.medicalHistory || [])];
        for (const r of records) {
            if (r.diagnosis && !diags.includes(r.diagnosis)) diags.push(r.diagnosis);
            for (const p of r.prescriptions || []) {
                meds.push(`${p.medication} ${p.dosage}`.trim());
            }
        }
        result = {
            summary: [
                `Pre-Consultation Briefing for ${patientDisplayName}:`,
                `• Allergy Alerts: ${payload.allergies.join(", ") || "None recorded"}`,
                `• Conditions: ${diags.slice(0, 5).join(", ") || "None logged"}`,
                `• Recent Meds: ${[...new Set(meds)].slice(0, 6).join(", ") || "None"}`,
            ].join("\n"),
            allergy_alerts: payload.allergies,
            key_conditions: diags.slice(0, 6),
            recent_medications: [...new Set(meds)].slice(0, 8),
            mode: "fallback",
        };
    }

    await recordAudit({
        req,
        action: "AI_PATIENT_SUMMARY",
        resourceType: "Patient",
        resourceId: patient._id,
    });

    return res.json(result);
};

/**
 * Explain a medical record in patient-friendly English or Malayalam (Manglish).
 */
const explainRecord = async (req, res) => {
    assertValidObjectId(req.params.recordId, "medical record ID");
    const record = await MedicalRecord.findById(req.params.recordId);
    if (!record) {
        return res.status(404).json({ message: "Medical record not found" });
    }

    if (req.user.role === "patient") {
        const patient = await Patient.findOne({ user: req.user._id });
        if (!patient || record.patient.toString() !== patient._id.toString()) {
            return res.status(403).json({ message: "Forbidden: cannot access another patient's record" });
        }
    } else if (req.user.role === "doctor") {
        await assertDoctorHasPatientBooking(req.user._id, record.patient);
    }

    const rawLang = String(req.body?.language || "english").toLowerCase().trim();
    const language = ALLOWED_EXPLAIN_LANGUAGES.has(rawLang) ? rawLang : "english";
    const isMalayalam = ["malayalam", "manglish", "ml"].includes(language);

    const payload = {
        diagnosis: record.diagnosis,
        symptoms: record.symptoms || [],
        prescriptions: record.prescriptions || [],
        lab_reports: record.labReports || [],
        notes: record.notes || "",
        language,
    };

    let result;
    try {
        const { response, data } = await fetchAi("/api/ai/explain-record", {
            method: "POST",
            body: payload,
            timeoutMs: 20000,
        });
        if (response.ok) {
            result = data;
        }
    } catch {
        // Fallback below
    }

    if (!result) {
        const medGuide = (record.prescriptions || []).map(
            (p) => `${p.medication} (${p.dosage}) - ${p.frequency || "As directed"} ${p.duration || ""}`.trim()
        );
        result = {
            explanation: isMalayalam
                ? `Ningalude doctor record anusarichu diagnosis '${record.diagnosis}' aanu. ${medGuide.length ? `Marunnukal: ${medGuide.join("; ")}.` : ""} ${record.notes || ""}`.trim()
                : `Your visit records a diagnosis of '${record.diagnosis}'. ${medGuide.length ? `Medications: ${medGuide.join("; ")}.` : ""} ${record.notes || ""}`.trim(),
            medication_guide: medGuide,
            disclaimer: "Follow your MediCore doctor's exact dosage instructions.",
            mode: "fallback",
        };
    }

    await recordAudit({
        req,
        action: "AI_EXPLAIN_RECORD",
        resourceType: "MedicalRecord",
        resourceId: record._id,
    });

    return res.json(result);
};

/**
 * List hospital documents indexed in the RAG vector store.
 */
const listAiDocuments = async (req, res) => {
    try {
        const { response, data } = await fetchAi("/api/ai/documents", { timeoutMs: 5000 });
        if (!response.ok) {
            return res.status(response.status).json({ message: data.detail || "Failed to load documents" });
        }
        return res.json(data);
    } catch {
        return res.status(503).json({
            message: "AI RAG service is unavailable. Make sure FastAPI ai-service is running on port 8000.",
        });
    }
};

/**
 * Upload a hospital document (PDF/TXT/MD) to the AI knowledge base.
 */
const uploadAiDocument = async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ message: "Document file is required" });
    }

    try {
        const formData = new FormData();
        const blob = new Blob([req.file.buffer], { type: req.file.mimetype || "application/octet-stream" });
        formData.append("file", blob, req.file.originalname);

        const { response, data } = await fetchAi("/api/ai/documents", {
            method: "POST",
            body: formData,
            timeoutMs: 30000,
        });
        if (!response.ok) {
            return res.status(response.status).json({ message: data.detail || "Failed to index document" });
        }
        await recordAudit({
            req,
            action: "AI_UPLOAD_DOCUMENT",
            resourceType: "KnowledgeBase",
            resourceId: data.document?.doc_id,
            details: req.file.originalname,
        });
        return res.status(201).json(data);
    } catch {
        return res.status(503).json({
            message: "AI RAG service is unavailable. Make sure FastAPI ai-service is running on port 8000.",
        });
    }
};

/**
 * Delete a document from the AI knowledge base.
 */
const deleteAiDocument = async (req, res) => {
    const docId = String(req.params.docId || "");
    if (!docId || !SAFE_DOC_ID_RE.test(docId)) {
        return res.status(400).json({ message: "Invalid document ID" });
    }

    try {
        const { response, data } = await fetchAi(`/api/ai/documents/${encodeURIComponent(docId)}`, {
            method: "DELETE",
            timeoutMs: 5000,
        });
        if (!response.ok) {
            return res.status(response.status).json({ message: data.detail || "Failed to remove document" });
        }
        await recordAudit({
            req,
            action: "AI_DELETE_DOCUMENT",
            resourceType: "KnowledgeBase",
            resourceId: docId,
        });
        return res.json(data);
    } catch {
        return res.status(503).json({
            message: "AI RAG service is unavailable. Make sure FastAPI ai-service is running on port 8000.",
        });
    }
};

module.exports = {
    checkAiHealth,
    chatWithAi,
    triageSymptoms,
    summarizePatient,
    explainRecord,
    listAiDocuments,
    uploadAiDocument,
    deleteAiDocument,
};
