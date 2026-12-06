const Doctor = require("../models/Doctor");

/**
 * List doctors, optionally filtered by specialization or availability.
 */
const getDoctors = async (req, res) => {
    const filter = {};
    if (req.query.specialization) {
        filter.specialization = new RegExp(req.query.specialization, "i");
    }
    if (req.query.available === "true") {
        filter.isAvailable = true;
    }

    const doctors = await Doctor.find(filter).populate("user", "name email phone");
    res.json(doctors);
};

/**
 * Get a single doctor profile by ID.
 */
const getDoctorById = async (req, res) => {
    const doctor = await Doctor.findById(req.params.id).populate("user", "name email phone");
    if (!doctor) {
        return res.status(404).json({ message: "Doctor not found" });
    }
    res.json(doctor);
};

/**
 * Update the authenticated doctor's profile or availability (or any doctor for admin).
 */
const updateDoctor = async (req, res) => {
    const doctor = await Doctor.findById(req.params.id);
    if (!doctor) {
        return res.status(404).json({ message: "Doctor not found" });
    }

    if (req.user.role !== "admin" && doctor.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: "Forbidden: cannot edit another doctor's profile" });
    }

    const allowed = ["specialization", "qualification", "experienceYears", "consultationFee", "availability", "bio", "isAvailable"];
    for (const key of allowed) {
        if (req.body[key] !== undefined) {
            doctor[key] = req.body[key];
        }
    }

    await doctor.save();
    res.json(doctor);
};

module.exports = { getDoctors, getDoctorById, updateDoctor };
