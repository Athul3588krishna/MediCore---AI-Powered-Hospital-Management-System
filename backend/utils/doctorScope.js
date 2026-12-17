const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const HttpError = require("./httpError");

/**
 * Resolve a doctor profile and the unique set of patient IDs who have booked with them.
 */
const getDoctorBookedPatientIds = async (userId) => {
    const doctor = await Doctor.findOne({ user: userId });
    if (!doctor) {
        return { doctor: null, bookedPatientIds: [] };
    }

    const query = Appointment.find({ doctor: doctor._id });
    const appts = typeof query?.select === "function" ? await query.select("patient") : await query;
    const bookedPatientIds = [
        ...new Set((appts || []).map((a) => String(a.patient?._id || a.patient)).filter(Boolean)),
    ];
    return { doctor, bookedPatientIds };
};

/**
 * Throw a 403 error if the authenticated doctor has no appointment with the target patient.
 */
const assertDoctorHasPatientBooking = async (userId, patientId) => {
    const result = await getDoctorBookedPatientIds(userId);
    if (!result.doctor || !result.bookedPatientIds.includes(String(patientId))) {
        throw new HttpError(403, "Forbidden: access is restricted to patients who have booked an appointment with you");
    }
    return result;
};

module.exports = { getDoctorBookedPatientIds, assertDoctorHasPatientBooking };
