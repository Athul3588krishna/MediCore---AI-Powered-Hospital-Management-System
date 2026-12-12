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
const { protect } = require("./middleware/authMiddleware");
const { attachWebSocketServer, registerSseClient } = require("./utils/realtimeHub");

const app = express();

app.use(cors());
app.use(express.json());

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
    connectDB().then(() => {
        const httpServer = http.createServer(app);
        attachWebSocketServer(httpServer);
        httpServer.listen(PORT, () => {
            console.log(`Server running on port ${PORT} (REST + WebSockets)`);
        });
    });
}

module.exports = app;
