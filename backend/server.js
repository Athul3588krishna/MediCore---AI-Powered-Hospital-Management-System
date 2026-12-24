const http = require("http");
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const doctorRoutes = require("./routes/doctorRoutes");
const patientRoutes = require("./routes/patientRoutes");
const appointmentRoutes = require("./routes/appointmentRoutes");
const recordRoutes = require("./routes/recordRoutes");
const invoiceRoutes = require("./routes/invoiceRoutes");
const aiRoutes = require("./routes/aiRoutes");
const crmRoutes = require("./routes/crmRoutes");
const adminRoutes = require("./routes/adminRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const { protect } = require("./middleware/authMiddleware");
const { securityHeaders, buildCorsOptions } = require("./middleware/securityMiddleware");
const { createRateLimiter } = require("./middleware/rateLimitMiddleware");
const { attachWebSocketServer, registerSseClient } = require("./utils/realtimeHub");

const app = express();
app.disable("x-powered-by");

if (process.env.TRUST_PROXY) {
    app.set("trust proxy", process.env.TRUST_PROXY === "true" ? 1 : process.env.TRUST_PROXY);
}

app.use(securityHeaders);
app.use(cors(buildCorsOptions()));
app.use(express.json({ limit: "1mb" }));
app.use(
    "/api",
    createRateLimiter({
        windowMs: 60 * 1000,
        max: Number(process.env.API_RATE_LIMIT_PER_MIN || 300),
        message: "Too many API requests. Please slow down and try again.",
    })
);

app.get("/", (req, res) => {
    res.json({ message: "Welcome to MediCore AI API" });
});

app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
});

app.get("/api/events/stream", protect, registerSseClient);

app.use("/api/auth", authRoutes);
app.use("/api/doctors", doctorRoutes);
app.use("/api/patients", patientRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/records", recordRoutes);
app.use("/api/invoices", invoiceRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/crm", crmRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/notifications", notificationRoutes);

app.use((req, res) => {
    res.status(404).json({ message: `Route not found: ${req.originalUrl}` });
});

app.use((err, req, res, next) => {
    if (err.name === "ValidationError") {
        const message = Object.values(err.errors)
            .map((item) => item.message)
            .join(", ");
        return res.status(400).json({ message: message || "Validation failed" });
    }
    if (err.name === "CastError") {
        return res.status(400).json({ message: "Invalid resource identifier" });
    }
    if (err.code === 11000) {
        return res.status(409).json({ message: "Duplicate record already exists" });
    }
    if (err.name === "MulterError") {
        return res.status(400).json({ message: err.message });
    }

    if (!err.statusCode || err.statusCode >= 500) {
        console.error(err);
    }
    const status = err.statusCode || 500;
    res.status(status).json({ message: err.message || "Internal server error" });
});

const PORT = process.env.PORT || 5000;

if (require.main === module) {
    if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 16) {
        console.error("FATAL: JWT_SECRET must be set to a strong secret (at least 16 characters).");
        process.exit(1);
    }
    connectDB().then(() => {
        const httpServer = http.createServer(app);
        attachWebSocketServer(httpServer);
        httpServer.listen(PORT, () => {
            console.log(`Server running on port ${PORT} (REST + WebSockets)`);
        });
    });
}

module.exports = app;
