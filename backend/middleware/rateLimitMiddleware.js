/**
 * Lightweight fixed-window in-memory rate limiter for Express routes.
 * For multi-instance production deployments, replace the Map store with Redis.
 */
const createRateLimiter = ({
    windowMs = 60 * 1000,
    max = 60,
    message = "Too many requests. Please try again later.",
    keyGenerator,
} = {}) => {
    const hits = new Map();

    const cleanupTimer = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of hits.entries()) {
            if (entry.resetAt <= now) {
                hits.delete(key);
            }
        }
    }, Math.max(windowMs, 30 * 1000));

    if (typeof cleanupTimer.unref === "function") {
        cleanupTimer.unref();
    }

    const middleware = (req, res, next) => {
        const key = keyGenerator ? keyGenerator(req) : `${req.user?._id || req.ip || "unknown"}`;
        const now = Date.now();
        let entry = hits.get(key);

        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            hits.set(key, entry);
        }

        entry.count += 1;
        const remaining = Math.max(0, max - entry.count);
        const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

        res.setHeader("X-RateLimit-Limit", String(max));
        res.setHeader("X-RateLimit-Remaining", String(remaining));
        res.setHeader("X-RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));

        if (entry.count > max) {
            res.setHeader("Retry-After", String(retryAfterSec));
            return res.status(429).json({ message });
        }

        return next();
    };

    middleware.resetStore = () => hits.clear();
    return middleware;
};

module.exports = { createRateLimiter };
