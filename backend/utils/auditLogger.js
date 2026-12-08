const AuditLog = require("../models/AuditLog");

/**
 * Record an immutable clinical or administrative audit entry without blocking the primary flow.
 */
const recordAudit = async ({ req, actor, action, resourceType, resourceId, details }) => {
    try {
        if (AuditLog.db && AuditLog.db.readyState !== 1) {
            return null;
        }
        const user = actor || req?.user;
        return await AuditLog.create({
            actor: user?._id || user?.id || undefined,
            actorName: user?.name || "System",
            actorRole: user?.role || "system",
            action,
            resourceType,
            resourceId: resourceId ? String(resourceId) : undefined,
            details: details ? String(details).slice(0, 500) : undefined,
            ipAddress: req?.ip || req?.headers?.["x-forwarded-for"] || undefined,
        });
    } catch {
        return null;
    }
};

module.exports = { recordAudit };
