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
const { protect, authorize } = require("../middleware/authMiddleware");
const { aiDocumentUpload } = require("../middleware/uploadMiddleware");

const router = express.Router();

router.use(protect);
router.get("/health", checkAiHealth);
router.post("/chat", chatWithAi);
router.post("/triage", triageSymptoms);
router.post("/summarize-patient/:patientId", authorize("doctor", "admin"), summarizePatient);
router.post("/explain-record/:recordId", explainRecord);
router.get("/documents", listAiDocuments);
router.post("/documents", authorize("admin", "doctor"), aiDocumentUpload.single("file"), uploadAiDocument);
router.delete("/documents/:docId", authorize("admin", "doctor"), deleteAiDocument);

module.exports = router;
