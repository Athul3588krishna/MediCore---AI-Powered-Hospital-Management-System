const Notification = require("../models/Notification");
const User = require("../models/User");
const { broadcastEvent } = require("./realtimeHub");

/**
 * Persist notifications for target users/roles and push live WS/SSE updates.
 * Never throws so primary API transactions cannot fail due to notification issues.
 */
const notifyUsers = async ({ userIds = [], roles = [], type = "info", title, message, link }) => {
    try {
        if (!title || !message) return;

        const targetIdSet = new Set(
            userIds
                .filter((id) => id && typeof id !== "object")
                .map((id) => String(id))
        );

        // Also capture ObjectIds passed directly
        for (const id of userIds) {
            if (id && typeof id === "object" && id.toString) {
                const str = id.toString();
                if (str && str !== "[object Object]") targetIdSet.add(str);
            }
        }

        if (Array.isArray(roles) && roles.length > 0 && User.db?.readyState === 1) {
            const roleUsers = await User.find({ role: { $in: roles }, isActive: { $ne: false } }).select("_id").lean();
            for (const u of roleUsers) {
                targetIdSet.add(String(u._id));
            }
        }

        const recipientIds = Array.from(targetIdSet);
        if (recipientIds.length === 0) return;

        let createdDocs = [];
        if (Notification.db?.readyState === 1 && typeof Notification.insertMany === "function") {
            const docs = recipientIds.map((recipient) => ({
                recipient,
                type: String(type).slice(0, 60),
                title: String(title).slice(0, 140),
                message: String(message).slice(0, 500),
                link: link ? String(link).slice(0, 200) : undefined,
            }));
            createdDocs = await Notification.insertMany(docs);
        }

        for (let i = 0; i < recipientIds.length; i += 1) {
            const uid = recipientIds[i];
            const saved = createdDocs[i];
            broadcastEvent(
                "notification:new",
                {
                    _id: saved?._id ? String(saved._id) : undefined,
                    type,
                    title,
                    message,
                    link,
                    read: false,
                    createdAt: saved?.createdAt || new Date().toISOString(),
                },
                { userIds: [uid] }
            );
        }
    } catch {
        // Non-blocking notification failure
    }
};

module.exports = { notifyUsers };
