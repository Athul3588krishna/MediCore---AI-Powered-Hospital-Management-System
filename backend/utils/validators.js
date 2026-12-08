const mongoose = require("mongoose");
const HttpError = require("./httpError");

/**
 * Validate a MongoDB ObjectId and throw a 400 HttpError when invalid.
 */
const assertValidObjectId = (id, label = "ID") => {
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
        throw new HttpError(400, `Invalid ${label}`);
    }
};

/**
 * Escape special regular-expression characters in user search input.
 */
const escapeRegex = (value = "") => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

module.exports = { assertValidObjectId, escapeRegex };
