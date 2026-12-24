const mongoose = require("mongoose");

const counterSchema = new mongoose.Schema(
    {
        _id: { type: String, required: true },
        seq: { type: Number, default: 0 },
    },
    { versionKey: false }
);

const Counter = mongoose.model("Counter", counterSchema);

/**
 * Atomically increment and return the next sequence number for a named counter key.
 */
const nextSequence = async (key) => {
    const doc = await Counter.findOneAndUpdate(
        { _id: key },
        { $inc: { seq: 1 } },
        { new: true, upsert: true }
    );
    return doc.seq;
};

module.exports = Counter;
module.exports.nextSequence = nextSequence;
