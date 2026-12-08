const fs = require("fs");
const path = require("path");
const multer = require("multer");
const HttpError = require("../utils/httpError");

const labReportsDir = path.join(__dirname, "..", "uploads", "lab-reports");
fs.mkdirSync(labReportsDir, { recursive: true });

const labStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, labReportsDir),
    filename: (req, file, cb) => {
        const cleanName = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, "_");
        cb(null, `${Date.now()}-${cleanName}`);
    },
});

const labAllowedExt = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp"]);
const labReportUpload = multer({
    storage: labStorage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        if (!labAllowedExt.has(ext)) {
            return cb(new HttpError(400, "Only PDF, PNG, JPG, JPEG, and WEBP files are allowed"));
        }
        cb(null, true);
    },
});

const aiAllowedExt = new Set([".pdf", ".txt", ".md"]);
const aiDocumentUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        if (!aiAllowedExt.has(ext)) {
            return cb(new HttpError(400, "Only PDF, TXT, and MD files are allowed for AI knowledge base"));
        }
        cb(null, true);
    },
});

module.exports = { labReportUpload, aiDocumentUpload };
