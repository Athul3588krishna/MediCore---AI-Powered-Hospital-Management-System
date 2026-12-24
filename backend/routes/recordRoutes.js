const express = require("express");
const {
    getRecords,
    createRecord,
    updateRecord,
    getPatientRecords,
    addLabReport,
    downloadLabReportFile,
    downloadRecordPdf,
} = require("../controllers/recordController");
const { protect, authorize, requireVerifiedDoctor } = require("../middleware/authMiddleware");
const { labReportUpload, verifyLabReportSignature } = require("../middleware/uploadMiddleware");

const router = express.Router();

router.use(protect);
router.get("/", getRecords);
router.post("/", authorize("doctor"), requireVerifiedDoctor, createRecord);
router.put("/:id", authorize("doctor"), requireVerifiedDoctor, updateRecord);
router.get("/patient/:patientId", getPatientRecords);
router.get("/:id/pdf", downloadRecordPdf);
router.get("/:id/lab-reports/:reportIndex/file", downloadLabReportFile);
router.post(
    "/:id/lab-reports",
    authorize("doctor", "admin", "patient"),
    requireVerifiedDoctor,
    labReportUpload.single("file"),
    verifyLabReportSignature,
    addLabReport
);

module.exports = router;
