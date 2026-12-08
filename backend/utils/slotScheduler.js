const DEFAULT_OPD_SLOTS = ["09:00 AM", "10:00 AM", "11:30 AM", "02:00 PM", "03:30 PM", "05:00 PM"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const parseTimeToMinutes = (hhmm = "") => {
    const [hStr, mStr] = String(hhmm).split(":");
    const h = Number(hStr);
    const m = Number(mStr);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
};

const formatMinutes12h = (totalMinutes) => {
    const h24 = Math.floor(totalMinutes / 60) % 24;
    const mins = totalMinutes % 60;
    const suffix = h24 >= 12 ? "PM" : "AM";
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${String(h12).padStart(2, "0")}:${String(mins).padStart(2, "0")} ${suffix}`;
};

const getDayRangeUtc = (dateInput) => {
    const parsed = new Date(dateInput);
    if (Number.isNaN(parsed.getTime())) return null;
    const isoDate = parsed.toISOString().slice(0, 10);
    const dayStart = new Date(`${isoDate}T00:00:00.000Z`);
    const dayEnd = new Date(`${isoDate}T23:59:59.999Z`);
    const dayName = WEEKDAYS[dayStart.getUTCDay()];
    return { isoDate, dayStart, dayEnd, dayName };
};

/**
 * Generate schedule-synced appointment slots for a doctor on a given date.
 */
const computeSlotsForDate = (doctor, dateInput, bookedSlots = []) => {
    const range = getDayRangeUtc(dateInput);
    if (!range) {
        return { allSlots: [], availableSlots: [], bookedSlots: [], isWorkingDay: false, isBlocked: false, dayName: "" };
    }

    const blockedSet = new Set(doctor.blockedDates || []);
    if (blockedSet.has(range.isoDate)) {
        return {
            allSlots: [],
            availableSlots: [],
            bookedSlots,
            isWorkingDay: false,
            isBlocked: true,
            dayName: range.dayName,
        };
    }

    const schedule = Array.isArray(doctor.availability) ? doctor.availability : [];
    let generated = [];

    if (schedule.length === 0) {
        generated = [...DEFAULT_OPD_SLOTS];
    } else {
        const dayEntries = schedule.filter((s) => s.day === range.dayName);
        if (dayEntries.length === 0) {
            return {
                allSlots: [],
                availableSlots: [],
                bookedSlots,
                isWorkingDay: false,
                isBlocked: false,
                dayName: range.dayName,
            };
        }
        for (const entry of dayEntries) {
            const start = parseTimeToMinutes(entry.startTime);
            const end = parseTimeToMinutes(entry.endTime);
            if (start === null || end === null || end <= start) continue;
            for (let t = start; t < end; t += 60) {
                generated.push(formatMinutes12h(t));
            }
        }
    }

    const uniqueSlots = [...new Set(generated)];
    const bookedSet = new Set(bookedSlots);
    const availableSlots = uniqueSlots.filter((slot) => !bookedSet.has(slot));

    return {
        allSlots: uniqueSlots,
        availableSlots,
        bookedSlots,
        isWorkingDay: uniqueSlots.length > 0,
        isBlocked: false,
        dayName: range.dayName,
    };
};

/**
 * Estimate patient no-show risk from prior cancellation rate and lead time.
 */
const estimateNoShowRisk = ({ pastCancelled = 0, pastTotal = 0, dateInput }) => {
    let score = 0;
    if (pastTotal >= 2 && pastCancelled / pastTotal >= 0.4) score += 2;
    else if (pastCancelled >= 1) score += 1;

    if (dateInput) {
        const diffDays = (new Date(dateInput).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
        if (diffDays > 14) score += 1;
    }

    if (score >= 2) return "high";
    if (score === 1) return "medium";
    return "low";
};

module.exports = {
    DEFAULT_OPD_SLOTS,
    getDayRangeUtc,
    computeSlotsForDate,
    estimateNoShowRisk,
};
