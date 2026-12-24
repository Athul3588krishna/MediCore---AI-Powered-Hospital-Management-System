const Notification = require("../models/Notification");
const { assertValidObjectId } = require("../utils/validators");

/**
 * List the authenticated user's latest notifications and unread count.
 */
const getNotifications = async (req, res) => {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 100);
    const [items, unreadCount] = await Promise.all([
        Notification.find({ recipient: req.user._id }).sort({ createdAt: -1 }).limit(limit),
        Notification.countDocuments({ recipient: req.user._id, read: false }),
    ]);
    res.json({ notifications: items, unreadCount });
};

/**
 * Mark a single notification as read (ownership enforced).
 */
const markNotificationRead = async (req, res) => {
    assertValidObjectId(req.params.id, "notification ID");
    const notification = await Notification.findById(req.params.id);
    if (!notification) {
        return res.status(404).json({ message: "Notification not found" });
    }
    if (String(notification.recipient) !== String(req.user._id)) {
        return res.status(403).json({ message: "Forbidden: cannot update another user's notification" });
    }
    notification.read = true;
    await notification.save();
    res.json(notification);
};

/**
 * Mark all of the authenticated user's notifications as read.
 */
const markAllNotificationsRead = async (req, res) => {
    await Notification.updateMany({ recipient: req.user._id, read: false }, { $set: { read: true } });
    res.json({ message: "All notifications marked as read" });
};

module.exports = {
    getNotifications,
    markNotificationRead,
    markAllNotificationsRead,
};
