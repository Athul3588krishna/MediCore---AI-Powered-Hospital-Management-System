const express = require("express");
const {
    checkAiHealth,
    chatWithAi,
    triageSymptoms,
    summarizePatient,
    explainRecord,
    listAiDocuments,
    uploadAiDocument,
    deleteAiDocument,
} = require("../controllers/aiController");
const { protect, authorize, requireVerifiedDoctor } = require("../middleware/authMiddleware");
const { aiDocumentUpload, verifyAiDocumentSignature } = require("../middleware/uploadMiddleware");
const { createRateLimiter } = require("../middleware/rateLimitMiddleware");

const router = express.Router();

const aiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: Number(process.env.AI_RATE_LIMIT_PER_MIN || 40),
    message: "AI request limit reached. Please wait a moment and try again.",
});

router.use(protect);
router.get("/health", checkAiHealth);
router.post("/chat", aiLimiter, chatWithAi);
router.post("/triage", aiLimiter, triageSymptoms);
router.post("/summarize-patient/:patientId", aiLimiter, authorize("doctor"), requireVerifiedDoctor, summarizePatient);
router.post("/explain-record/:recordId", aiLimiter, explainRecord);
router.get("/documents", listAiDocuments);
router.post(
    "/documents",
    authorize("admin"),
    aiDocumentUpload.single("file"),
    verifyAiDocumentSignature,
    uploadAiDocument
);
router.delete("/documents/:docId", authorize("admin"), deleteAiDocument);

module.exports = router;
