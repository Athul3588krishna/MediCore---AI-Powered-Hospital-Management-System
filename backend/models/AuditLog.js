const mongoose = require("mongoose");

const auditLogSchema = new mongoose.Schema(
    {
        actor: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
        },
        actorName: {
            type: String,
            trim: true,
        },
        actorRole: {
            type: String,
            default: "system",
        },
        action: {
            type: String,
            required: true,
            trim: true,
        },
        resourceType: {
            type: String,
            required: true,
            trim: true,
        },
        resourceId: {
            type: String,
            trim: true,
        },
        details: {
            type: String,
            trim: true,
        },
        ipAddress: {
            type: String,
            trim: true,
        },
    },
    { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ resourceType: 1, resourceId: 1 });
auditLogSchema.index({ actor: 1, createdAt: -1 });

module.exports = mongoose.model("AuditLog", auditLogSchema);
