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
const { protect, authorize } = require("../middleware/authMiddleware");
const { labReportUpload } = require("../middleware/uploadMiddleware");

const router = express.Router();

router.use(protect);
router.get("/", getRecords);
router.post("/", authorize("doctor", "admin"), createRecord);
router.put("/:id", authorize("doctor", "admin"), updateRecord);
router.get("/patient/:patientId", getPatientRecords);
router.get("/:id/pdf", downloadRecordPdf);
router.get("/:id/lab-reports/:reportIndex/file", downloadLabReportFile);
router.post("/:id/lab-reports", authorize("doctor", "admin"), labReportUpload.single("file"), addLabReport);

module.exports = router;
