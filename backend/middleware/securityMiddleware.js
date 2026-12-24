/**
 * Baseline HTTP security headers and configurable CORS policy without extra dependencies.
 */

const parseAllowedOrigins = () => {
    const raw = process.env.CORS_ORIGIN || "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173";
    return new Set(
        raw
            .split(",")
            .map((origin) => origin.trim())
            .filter(Boolean)
    );
};

const securityHeaders = (req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    res.setHeader("Cross-Origin-Resource-Policy", "same-site");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()");
    if (process.env.NODE_ENV === "production") {
        res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
};

const buildCorsOptions = () => {
    const allowedOrigins = parseAllowedOrigins();
    return {
        origin: (origin, callback) => {
            if (!origin || allowedOrigins.has(origin)) {
                return callback(null, true);
            }
            const err = new Error("Origin not allowed by CORS policy");
            err.statusCode = 403;
            return callback(err);
        },
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization"],
    };
};

module.exports = { securityHeaders, buildCorsOptions, parseAllowedOrigins };
