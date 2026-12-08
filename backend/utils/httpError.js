/**
 * Custom HTTP error with an explicit statusCode for Express error middleware.
 */
class HttpError extends Error {
    constructor(statusCode, message) {
        super(message);
        this.statusCode = statusCode;
    }
}

module.exports = HttpError;
