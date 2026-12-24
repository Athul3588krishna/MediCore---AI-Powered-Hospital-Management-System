/**
 * Shared HTTP client and unified local fallback heuristics for the Python FastAPI AI service.
 */

const getAiBaseUrl = () => (process.env.AI_SERVICE_URL || "http://localhost:8000").replace(/\/$/, "");

const buildAiHeaders = (includeJson = true) => {
    const headers = {};
    if (includeJson) headers["Content-Type"] = "application/json";
    if (process.env.AI_INTERNAL_SECRET) {
        headers["X-Internal-Secret"] = process.env.AI_INTERNAL_SECRET;
    }
    return headers;
};

const parseJsonSafe = async (response) => {
    const text = await response.text();
    try {
        return JSON.parse(text);
    } catch {
        return { message: text || "Unexpected response from AI service" };
    }
};

const fetchAi = async (path, { method = "GET", body, headers, timeoutMs = 15000 } = {}) => {
    const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
    const finalHeaders = headers || buildAiHeaders(!isFormData && body !== undefined);
    const response = await fetch(`${getAiBaseUrl()}${path}`, {
        method,
        headers: finalHeaders,
        body: isFormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
    });
    const data = await parseJsonSafe(response);
    return { response, data };
};

const escapeWordRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const containsPhrase = (text, phrase) => {
    const pattern = new RegExp(`\\b${escapeWordRegex(phrase)}\\b`, "i");
    return pattern.test(text);
};

const TRIAGE_RULES = [
    ["Cardiology", ["chest", "heart", "palpitation", "bp", "hypertension", "blood pressure", "cardiac", "breathlessness"]],
    ["Orthopedics", ["bone", "joint", "knee", "back pain", "fracture", "sprain", "spine", "shoulder", "arthritis"]],
    ["Pediatrics", ["child", "baby", "infant", "kid", "pediatric", "vaccination", "toddler"]],
    ["Neurology", ["migraine", "headache", "dizzy", "dizziness", "seizure", "numbness", "stroke", "nerve"]],
    ["Dermatology", ["skin", "rash", "itch", "acne", "eczema", "allergy", "hives"]],
    ["ENT", ["ear", "nose", "throat", "sinus", "tonsil", "hearing", "sore throat"]],
    ["General Medicine", ["fever", "cough", "cold", "fatigue", "flu", "infection", "stomach", "diabetes", "weakness"]],
];

const EMERGENCY_KEYWORDS = [
    "severe chest pain",
    "difficulty breathing",
    "shortness of breath",
    "unconscious",
    "fainting",
    "seizure",
    "heavy bleeding",
    "stroke",
    "paralysis",
    "suicidal",
];

const NEGATIVE_WORDS = [
    "bad",
    "worst",
    "terrible",
    "rude",
    "delay",
    "delayed",
    "waiting",
    "unhappy",
    "disappointed",
    "wrong",
    "overcharged",
    "billing issue",
    "error",
    "complaint",
    "poor",
    "slow",
    "unprofessional",
    "urgent",
    "cancel",
];

const POSITIVE_WORDS = [
    "good",
    "great",
    "excellent",
    "helpful",
    "friendly",
    "fast",
    "smooth",
    "kind",
    "caring",
    "satisfied",
    "clean",
    "thank",
    "best",
    "happy",
];

const URGENT_WORDS = [
    "urgent",
    "immediately",
    "wrong bill",
    "overcharged",
    "critical",
    "emergency",
    "serious",
    "rude",
    "never responded",
];

const localTriageFallback = (symptoms) => {
    const text = String(symptoms || "");
    const depts = TRIAGE_RULES.filter(([, words]) => words.some((w) => containsPhrase(text, w))).map(([d]) => d);
    const recommended_departments = depts.length > 0 ? depts.slice(0, 3) : ["General Medicine"];
    const isEmergency = EMERGENCY_KEYWORDS.some((k) => containsPhrase(text, k));
    const isPriority = recommended_departments.length > 1 || containsPhrase(text, "severe") || containsPhrase(text, "high fever");
    const urgency = isEmergency ? "emergency" : isPriority ? "priority" : "routine";

    return {
        recommended_departments,
        urgency,
        advice: isEmergency
            ? `Red-flag symptoms detected. Please seek immediate emergency care. Relevant department: ${recommended_departments.join(", ")}.`
            : `Based on your symptoms, we recommend consulting ${recommended_departments.join(", ")}.`,
        disclaimer: "Informational triage only; not a medical diagnosis. Consult a MediCore physician for clinical evaluation.",
        mode: "fallback",
    };
};

const localSentimentFallback = (text, rating) => {
    const raw = String(text || "");
    const negHits = NEGATIVE_WORDS.filter((w) => containsPhrase(raw, w)).length;
    const posHits = POSITIVE_WORDS.filter((w) => containsPhrase(raw, w)).length;
    const urgentHits = URGENT_WORDS.filter((w) => containsPhrase(raw, w)).length;

    let sentiment = "neutral";
    if ((rating !== undefined && rating !== null && Number(rating) <= 2) || negHits > posHits || urgentHits > 0) {
        sentiment = "negative";
    } else if ((rating !== undefined && rating !== null && Number(rating) >= 4) || posHits > negHits) {
        sentiment = "positive";
    }

    let urgency = "low";
    if (urgentHits > 0 || Number(rating) === 1 || negHits >= 2) urgency = "high";
    else if (sentiment === "negative") urgency = "normal";

    const tags = [];
    if (/\b(bill|invoice|charge|payment|refund|fee)\b/i.test(raw)) tags.push("billing");
    if (/\b(wait|waiting|delay|delayed|late|queue|slot|appointment)\b/i.test(raw)) tags.push("scheduling");
    if (/\b(doctor|nurse|staff|rude|helpful|care)\b/i.test(raw)) tags.push("staff_care");
    if (/\b(record|lab|report|prescription)\b/i.test(raw)) tags.push("clinical_records");
    if (tags.length === 0) tags.push("general");

    return {
        sentiment,
        urgency,
        tags,
        suggested_action:
            urgency === "high"
                ? "Escalate to Admin & schedule immediate patient callback"
                : sentiment === "negative"
                ? "Assign to CRM staff for follow-up"
                : "Acknowledge feedback in CRM log",
        mode: "fallback",
    };
};

module.exports = {
    getAiBaseUrl,
    buildAiHeaders,
    parseJsonSafe,
    fetchAi,
    containsPhrase,
    localTriageFallback,
    localSentimentFallback,
};
