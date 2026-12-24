const fs = require("fs");
const path = require("path");
const multer = require("multer");
const HttpError = require("../utils/httpError");

const labReportsDir = path.join(__dirname, "..", "uploads", "lab-reports");
fs.mkdirSync(labReportsDir, { recursive: true });

const hasMagicSignature = (ext, buf) => {
    if (!buf || buf.length === 0) return false;
    if (ext === ".pdf") {
        return buf.length >= 5 && buf.subarray(0, 5).toString("ascii") === "%PDF-";
    }
    if (ext === ".png") {
        return (
            buf.length >= 8 &&
            buf[0] === 0x89 &&
            buf[1] === 0x50 &&
            buf[2] === 0x4e &&
            buf[3] === 0x47 &&
            buf[4] === 0x0d &&
            buf[5] === 0x0a &&
            buf[6] === 0x1a &&
            buf[7] === 0x0a
        );
    }
    if (ext === ".jpg" || ext === ".jpeg") {
        return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (ext === ".webp") {
        return (
            buf.length >= 12 &&
            buf.subarray(0, 4).toString("ascii") === "RIFF" &&
            buf.subarray(8, 12).toString("ascii") === "WEBP"
        );
    }
    if (ext === ".txt" || ext === ".md") {
        // Reject files containing NUL bytes (binary disguises)
        return !buf.subarray(0, Math.min(buf.length, 4096)).includes(0x00);
    }
    return false;
};

const cleanupDiskFile = (filePath) => {
    if (!filePath) return;
    try {
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch {
        // Ignore cleanup failures
    }
};

const verifyFileSignature = (allowedExts) => (req, res, next) => {
    if (!req.file) return next();

    const ext = path.extname(req.file.originalname || "").toLowerCase();
    if (!allowedExts.has(ext)) {
        cleanupDiskFile(req.file.path);
        return next(new HttpError(400, "Unsupported file extension"));
    }

    let sample;
    try {
        if (req.file.buffer) {
            sample = req.file.buffer.subarray(0, 4096);
        } else if (req.file.path) {
            const fd = fs.openSync(req.file.path, "r");
            try {
                sample = Buffer.alloc(4096);
                const bytesRead = fs.readSync(fd, sample, 0, sample.length, 0);
                sample = sample.subarray(0, bytesRead);
            } finally {
                fs.closeSync(fd);
            }
        }
    } catch {
        cleanupDiskFile(req.file.path);
        return next(new HttpError(400, "Unable to inspect uploaded file"));
    }

    if (!hasMagicSignature(ext, sample)) {
        cleanupDiskFile(req.file.path);
        return next(new HttpError(400, `Uploaded file content does not match the ${ext} format`));
    }

    return next();
};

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

const verifyLabReportSignature = verifyFileSignature(labAllowedExt);
const verifyAiDocumentSignature = verifyFileSignature(aiAllowedExt);

module.exports = {
    labReportUpload,
    aiDocumentUpload,
    verifyLabReportSignature,
    verifyAiDocumentSignature,
    hasMagicSignature,
    cleanupDiskFile,
};
