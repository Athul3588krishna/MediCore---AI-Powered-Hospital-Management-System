const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_medicore";

const app = require("../server");
const User = require("../models/User");
const Patient = require("../models/Patient");
const Doctor = require("../models/Doctor");
const Appointment = require("../models/Appointment");
const Invoice = require("../models/Invoice");
const MedicalRecord = require("../models/MedicalRecord");
const Lead = require("../models/Lead");
const Feedback = require("../models/Feedback");
const Ticket = require("../models/Ticket");
const FollowUp = require("../models/FollowUp");

const PATIENT_USER_ID = "507f1f77bcf86cd799439011";
const OTHER_PATIENT_USER_ID = "507f1f77bcf86cd799439012";
const DOCTOR_USER_ID = "507f1f77bcf86cd799439013";
const ADMIN_USER_ID = "507f1f77bcf86cd799439014";
const PATIENT_PROFILE_ID = "507f1f77bcf86cd799439021";
const OTHER_PATIENT_PROFILE_ID = "507f1f77bcf86cd799439022";
const DOCTOR_PROFILE_ID = "507f1f77bcf86cd799439031";
const APPT_ID = "507f1f77bcf86cd799439041";
const INVOICE_ID = "507f1f77bcf86cd799439051";
const RECORD_ID = "507f1f77bcf86cd799439061";
const LEAD_ID = "507f1f77bcf86cd799439071";
const FEEDBACK_ID = "507f1f77bcf86cd799439081";
const TICKET_ID = "507f1f77bcf86cd799439091";

const makeToken = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: "1h" });

const usersById = {
    [PATIENT_USER_ID]: { _id: PATIENT_USER_ID, name: "Rahul", email: "rahul@test.com", role: "patient" },
    [OTHER_PATIENT_USER_ID]: { _id: OTHER_PATIENT_USER_ID, name: "Priya", email: "priya@test.com", role: "patient" },
    [DOCTOR_USER_ID]: { _id: DOCTOR_USER_ID, name: "Dr. Nair", email: "nair@test.com", role: "doctor" },
    [ADMIN_USER_ID]: { _id: ADMIN_USER_ID, name: "Hospital Admin", email: "admin@test.com", role: "admin" },
};

describe("MediCore Backend API", () => {
    let server;
    let baseUrl;
    const originals = [];

    const stub = (obj, method, impl) => {
        originals.push([obj, method, obj[method]]);
        obj[method] = impl;
    };

    before(async () => {
        server = app.listen(0);
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
    });

    after(async () => {
        for (const [obj, method, orig] of originals.reverse()) {
            obj[method] = orig;
        }
        await new Promise((resolve) => server.close(resolve));
    });

    it("GET /api/health returns ok", async () => {
        const res = await fetch(`${baseUrl}/api/health`);
        assert.equal(res.status, 200);
        const data = await res.json();
        assert.equal(data.status, "ok");
    });

    it("GET /api/auth/me requires token and returns user + profile", async () => {
        const unauth = await fetch(`${baseUrl}/api/auth/me`);
        assert.equal(unauth.status, 401);

        stub(User, "findById", async (id) => usersById[id] || null);
        stub(Patient, "findOne", async ({ user }) =>
            user === PATIENT_USER_ID ? { _id: PATIENT_PROFILE_ID, user } : null
        );

        const res = await fetch(`${baseUrl}/api/auth/me`, {
            headers: { Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}` },
        });
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.user.email, "rahul@test.com");
        assert.equal(body.profile._id, PATIENT_PROFILE_ID);
    });

    it("POST /api/auth/register rejects short password and forces patient role instead of admin", async () => {
        const badRes = await fetch(`${baseUrl}/api/auth/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "Test", email: "t@test.com", password: "123" }),
        });
        assert.equal(badRes.status, 400);

        stub(User, "findOne", async () => null);
        stub(User, "create", async (payload) => ({
            _id: PATIENT_USER_ID,
            ...payload,
        }));
        stub(Patient, "create", async (payload) => ({
            _id: PATIENT_PROFILE_ID,
            ...payload,
        }));

        const res = await fetch(`${baseUrl}/api/auth/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                name: "Sneha",
                email: "SNEHA@TEST.COM",
                password: "Password@123",
                role: "admin",
            }),
        });
        assert.equal(res.status, 201);
        const body = await res.json();
        assert.equal(body.user.role, "patient");
        assert.equal(body.user.email, "sneha@test.com");
        assert.ok(body.token);
    });

    it("PATCH /api/appointments/:id enforces ownership and restricts patients to cancellation only", async () => {
        stub(User, "findById", async (id) => usersById[id] || null);

        const fakeAppointment = {
            _id: APPT_ID,
            patient: PATIENT_PROFILE_ID,
            doctor: DOCTOR_PROFILE_ID,
            status: "pending",
            save: async function () {
                return this;
            },
            populate: async function () {
                return this;
            },
        };
        stub(Appointment, "findById", async () => ({ ...fakeAppointment }));
        stub(Patient, "findOne", async ({ user }) => {
            if (user === PATIENT_USER_ID) return { _id: PATIENT_PROFILE_ID, user };
            if (user === OTHER_PATIENT_USER_ID) return { _id: OTHER_PATIENT_PROFILE_ID, user };
            return null;
        });

        // Another patient cannot cancel someone else's appointment
        const otherRes = await fetch(`${baseUrl}/api/appointments/${APPT_ID}`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(OTHER_PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ status: "cancelled" }),
        });
        assert.equal(otherRes.status, 403);

        // Patient cannot confirm their own appointment
        const confirmRes = await fetch(`${baseUrl}/api/appointments/${APPT_ID}`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ status: "confirmed" }),
        });
        assert.equal(confirmRes.status, 403);

        // Patient can cancel their own pending appointment
        const cancelRes = await fetch(`${baseUrl}/api/appointments/${APPT_ID}`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ status: "cancelled" }),
        });
        assert.equal(cancelRes.status, 200);
        const updated = await cancelRes.json();
        assert.equal(updated.status, "cancelled");
    });

    it("PATCH /api/invoices/:id/pay checks ownership and prevents double payment", async () => {
        stub(User, "findById", async (id) => usersById[id] || null);
        stub(Patient, "findOne", async ({ user }) => {
            if (user === PATIENT_USER_ID) return { _id: PATIENT_PROFILE_ID, user };
            if (user === OTHER_PATIENT_USER_ID) return { _id: OTHER_PATIENT_PROFILE_ID, user };
            return null;
        });

        let currentStatus = "unpaid";
        stub(Invoice, "findById", async () => ({
            _id: INVOICE_ID,
            patient: PATIENT_PROFILE_ID,
            status: currentStatus,
            save: async function () {
                currentStatus = this.status;
                return this;
            },
            populate: async function () {
                return this;
            },
        }));

        const forbiddenRes = await fetch(`${baseUrl}/api/invoices/${INVOICE_ID}/pay`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(OTHER_PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ paymentMethod: "upi" }),
        });
        assert.equal(forbiddenRes.status, 403);

        const payRes = await fetch(`${baseUrl}/api/invoices/${INVOICE_ID}/pay`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ paymentMethod: "upi" }),
        });
        assert.equal(payRes.status, 200);
        const paid = await payRes.json();
        assert.equal(paid.status, "paid");
        assert.equal(paid.paymentMethod, "upi");

        const replayRes = await fetch(`${baseUrl}/api/invoices/${INVOICE_ID}/pay`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ paymentMethod: "upi" }),
        });
        assert.equal(replayRes.status, 400);
    });

    it("GET /api/doctors/:id validates ObjectId and POST /api/records restricts patients", async () => {
        stub(User, "findById", async (id) => usersById[id] || null);

        const badDocRes = await fetch(`${baseUrl}/api/doctors/not-an-id`);
        assert.equal(badDocRes.status, 400);

        const patientCreateRes = await fetch(`${baseUrl}/api/records`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ patientId: PATIENT_PROFILE_ID, diagnosis: "Flu" }),
        });
        assert.equal(patientCreateRes.status, 403);

        stub(Patient, "findById", async () => ({ _id: PATIENT_PROFILE_ID }));
        stub(Doctor, "findOne", async () => ({ _id: DOCTOR_PROFILE_ID }));
        stub(Appointment, "find", () => ({
            select: async () => [{ patient: PATIENT_PROFILE_ID }],
        }));
        stub(MedicalRecord, "create", async (payload) => ({
            _id: "507f1f77bcf86cd799439061",
            ...payload,
            populate: async function () {
                return this;
            },
        }));

        const docCreateRes = await fetch(`${baseUrl}/api/records`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}`,
            },
            body: JSON.stringify({
                patientId: PATIENT_PROFILE_ID,
                diagnosis: "Viral Fever",
                symptoms: ["Fever"],
            }),
        });
        assert.equal(docCreateRes.status, 201);
        const createdRec = await docCreateRes.json();
        assert.equal(createdRec.diagnosis, "Viral Fever");
    });

    it("POST /api/ai/chat validates input and proxies AI service responses", async () => {
        stub(User, "findById", async (id) => usersById[id] || null);

        const emptyRes = await fetch(`${baseUrl}/api/ai/chat`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ question: "   " }),
        });
        assert.equal(emptyRes.status, 400);

        const realFetch = global.fetch;
        stub(global, "fetch", async (url, init) => {
            if (String(url).includes("/api/ai/chat")) {
                return new Response(
                    JSON.stringify({ answer: "OPD runs 8 AM to 8 PM.", sources: [], mode: "extractive" }),
                    { status: 200, headers: { "Content-Type": "application/json" } }
                );
            }
            return realFetch(url, init);
        });

        const okRes = await fetch(`${baseUrl}/api/ai/chat`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ question: "OPD timings?" }),
        });
        assert.equal(okRes.status, 200);
        const data = await okRes.json();
        assert.equal(data.answer, "OPD runs 8 AM to 8 PM.");
    });

    it("POST /api/auth/login enforces portal RBAC and GET /api/doctors/me/dashboard restricts non-doctors", async () => {
        stub(User, "findOne", ({ email }) => ({
            select: async () => {
                if (email === "rahul@test.com") {
                    return {
                        _id: PATIENT_USER_ID,
                        name: "Rahul",
                        email,
                        role: "patient",
                        comparePassword: async () => true,
                    };
                }
                if (email === "nair@test.com") {
                    return {
                        _id: DOCTOR_USER_ID,
                        name: "Dr. Nair",
                        email,
                        role: "doctor",
                        comparePassword: async () => true,
                    };
                }
                return null;
            },
        }));
        stub(Patient, "findOne", async () => ({ _id: PATIENT_PROFILE_ID }));
        stub(Doctor, "findOne", () => ({
            populate: async () => ({ _id: DOCTOR_PROFILE_ID, specialization: "Cardiology" }),
        }));

        // Patient rejected from doctor login portal
        const patientInDocPortal = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "rahul@test.com", password: "Password@123", portal: "doctor" }),
        });
        assert.equal(patientInDocPortal.status, 403);

        // Doctor rejected from main login portal
        const doctorInMainPortal = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "nair@test.com", password: "Password@123", portal: "main" }),
        });
        assert.equal(doctorInMainPortal.status, 403);

        // Doctor allowed into doctor login portal
        const doctorOk = await fetch(`${baseUrl}/api/auth/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "nair@test.com", password: "Password@123", portal: "doctor" }),
        });
        assert.equal(doctorOk.status, 200);
        const docLoginBody = await doctorOk.json();
        assert.equal(docLoginBody.user.role, "doctor");

        // Patient forbidden from /api/doctors/me/dashboard
        stub(User, "findById", async (id) => usersById[id] || null);
        const patientDash = await fetch(`${baseUrl}/api/doctors/me/dashboard`, {
            headers: { Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}` },
        });
        assert.equal(patientDash.status, 403);

        // Doctor allowed on /api/doctors/me/dashboard
        stub(Appointment, "find", () => ({
            populate: () => ({
                sort: async () => [{ _id: APPT_ID, status: "pending" }],
            }),
        }));
        stub(MedicalRecord, "countDocuments", async () => 2);
        stub(Patient, "countDocuments", async () => 5);

        const doctorDash = await fetch(`${baseUrl}/api/doctors/me/dashboard`, {
            headers: { Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}` },
        });
        assert.equal(doctorDash.status, 200);
        const dashBody = await doctorDash.json();
        assert.equal(dashBody.stats.pending, 1);
        assert.equal(dashBody.stats.recordsCreated, 2);
    });

    it("GET /api/appointments/slots returns schedule-synced slots and rejects past bookings", async () => {
        stub(User, "findById", async (id) => usersById[id] || null);
        stub(Doctor, "findById", async () => ({
            _id: DOCTOR_PROFILE_ID,
            isAvailable: true,
            blockedDates: [],
            availability: [{ day: "Monday", startTime: "09:00", endTime: "12:00" }],
        }));
        stub(Appointment, "find", () => ({
            select: async () => [{ timeSlot: "10:00 AM" }],
        }));

        // 2027-01-04 is a Monday
        const slotsRes = await fetch(`${baseUrl}/api/appointments/slots?doctorId=${DOCTOR_PROFILE_ID}&date=2027-01-04`, {
            headers: { Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}` },
        });
        assert.equal(slotsRes.status, 200);
        const slotsBody = await slotsRes.json();
        assert.equal(slotsBody.isWorkingDay, true);
        assert.deepEqual(slotsBody.availableSlots, ["09:00 AM", "11:00 AM"]);
        assert.deepEqual(slotsBody.bookedSlots, ["10:00 AM"]);

        const pastRes = await fetch(`${baseUrl}/api/appointments`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ doctorId: DOCTOR_PROFILE_ID, date: "2020-01-01", timeSlot: "09:00 AM" }),
        });
        assert.equal(pastRes.status, 400);
    });

    it("POST /api/appointments/:id/complete-consultation creates EMR, auto-invoice, and follow-up", async () => {
        stub(User, "findById", async (id) => usersById[id] || null);
        stub(Doctor, "findOne", async () => ({ _id: DOCTOR_PROFILE_ID }));
        stub(Doctor, "findById", () => ({
            populate: async () => ({
                _id: DOCTOR_PROFILE_ID,
                specialization: "Cardiology",
                consultationFee: 800,
                user: { name: "Dr. Nair" },
            }),
        }));
        stub(Appointment, "findById", async () => ({
            _id: APPT_ID,
            patient: PATIENT_PROFILE_ID,
            doctor: DOCTOR_PROFILE_ID,
            status: "confirmed",
            save: async function () {
                return this;
            },
            populate: async function () {
                return this;
            },
        }));
        stub(MedicalRecord, "create", async (p) => ({ _id: RECORD_ID, ...p }));
        stub(Invoice, "create", async (p) => ({ _id: INVOICE_ID, ...p }));
        stub(FollowUp, "create", async (p) => ({ _id: "507f1f77bcf86cd799439099", ...p }));

        const res = await fetch(`${baseUrl}/api/appointments/${APPT_ID}/complete-consultation`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}`,
            },
            body: JSON.stringify({
                diagnosis: "Controlled Hypertension",
                symptoms: ["Mild headache"],
                prescriptions: [{ medication: "Amlodipine", dosage: "5mg" }],
                autoInvoice: true,
                followUpDays: 14,
            }),
        });
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.appointment.status, "completed");
        assert.equal(body.record.diagnosis, "Controlled Hypertension");
        assert.equal(body.invoice.totalAmount, 800);
        assert.ok(body.followUp);
    });

    it("PDF exports work for records & invoices and patient cannot settle invoice with cash", async () => {
        stub(User, "findById", async (id) => usersById[id] || null);
        stub(Patient, "findOne", async () => ({ _id: PATIENT_PROFILE_ID }));

        stub(MedicalRecord, "findById", () => ({
            populate: () => ({
                populate: () => ({
                    populate: async () => ({
                        _id: RECORD_ID,
                        patient: { _id: PATIENT_PROFILE_ID, user: { name: "Rahul", email: "rahul@test.com" } },
                        doctor: { _id: DOCTOR_PROFILE_ID, user: { name: "Dr. Nair" } },
                        diagnosis: "Viral Fever",
                        symptoms: ["Fever"],
                        prescriptions: [{ medication: "Paracetamol", dosage: "500mg", frequency: "BD", duration: "3 days" }],
                        createdAt: new Date(),
                    }),
                }),
            }),
        }));

        const recPdf = await fetch(`${baseUrl}/api/records/${RECORD_ID}/pdf`, {
            headers: { Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}` },
        });
        assert.equal(recPdf.status, 200);
        assert.equal(recPdf.headers.get("content-type"), "application/pdf");
        const recText = await recPdf.text();
        assert.ok(recText.startsWith("%PDF-1.4"));

        stub(Invoice, "findById", async () => ({
            _id: INVOICE_ID,
            patient: PATIENT_PROFILE_ID,
            status: "unpaid",
            totalAmount: 500,
        }));
        const cashBlocked = await fetch(`${baseUrl}/api/invoices/${INVOICE_ID}/pay`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ paymentMethod: "cash" }),
        });
        assert.equal(cashBlocked.status, 403);
    });

    it("CRM leads, AI-escalated feedback, support tickets, and admin RBAC work end-to-end", async () => {
        // Public visitor lead capture
        stub(Lead, "create", async (p) => ({ _id: LEAD_ID, status: "new", ...p }));
        const leadRes = await fetch(`${baseUrl}/api/crm/leads`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "Arun", phone: "+91 9876500000", department: "Cardiology" }),
        });
        assert.equal(leadRes.status, 201);
        const leadBody = await leadRes.json();
        assert.equal(leadBody.status, "new");

        // Negative patient feedback auto-escalates
        stub(User, "findById", async (id) => usersById[id] || null);
        stub(Patient, "findOne", async () => ({ _id: PATIENT_PROFILE_ID }));
        stub(Feedback, "create", async (p) => ({
            _id: FEEDBACK_ID,
            ...p,
            populate: async function () {
                return this;
            },
        }));

        const fbRes = await fetch(`${baseUrl}/api/crm/feedback`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ rating: 1, comment: "Overcharged and terrible waiting delay, urgent issue!" }),
        });
        assert.equal(fbRes.status, 201);
        const fbBody = await fbRes.json();
        assert.equal(fbBody.sentiment, "negative");
        assert.equal(fbBody.escalated, true);

        // Support ticket creation with priority
        stub(Ticket, "create", async (p) => ({
            _id: TICKET_ID,
            ...p,
            populate: async function () {
                return this;
            },
        }));
        const ticketRes = await fetch(`${baseUrl}/api/crm/tickets`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({
                category: "billing",
                subject: "Wrong bill amount",
                description: "Urgent correction needed on invoice",
            }),
        });
        assert.equal(ticketRes.status, 201);
        const ticketBody = await ticketRes.json();
        assert.equal(ticketBody.priority, "urgent");

        // Non-admin rejected from /api/admin/analytics
        const nonAdminRes = await fetch(`${baseUrl}/api/admin/analytics`, {
            headers: { Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}` },
        });
        assert.equal(nonAdminRes.status, 403);

        // Triage fallback works when AI service is unreachable
        const triageRes = await fetch(`${baseUrl}/api/ai/triage`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ symptoms: "chest tightness and palpitation" }),
        });
        assert.equal(triageRes.status, 200);
        const triageBody = await triageRes.json();
        assert.ok(triageBody.recommended_departments.includes("Cardiology"));
    });

    it("Doctor registration defaults to unverified and strict mode blocks bookings until Admin approves", async () => {
        stub(User, "findOne", async () => null);
        stub(User, "create", async (payload) => ({ _id: DOCTOR_USER_ID, ...payload }));
        let createdDoctorPayload = null;
        stub(Doctor, "create", async (payload) => {
            createdDoctorPayload = payload;
            return { _id: DOCTOR_PROFILE_ID, ...payload };
        });

        const regRes = await fetch(`${baseUrl}/api/auth/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                name: "Dr. New",
                email: "drnew@test.com",
                password: "Password@123",
                role: "doctor",
                specialization: "Dermatology",
            }),
        });
        assert.equal(regRes.status, 201);
        assert.equal(createdDoctorPayload.isVerified, false);

        // Unverified doctor blocked from appointment booking & slots
        stub(User, "findById", async (id) => usersById[id] || null);
        stub(Patient, "findOne", async () => ({ _id: PATIENT_PROFILE_ID }));
        stub(Doctor, "findById", async () => ({
            _id: DOCTOR_PROFILE_ID,
            isAvailable: true,
            isVerified: false,
            availability: [],
        }));

        const slotsBlocked = await fetch(`${baseUrl}/api/appointments/slots?doctorId=${DOCTOR_PROFILE_ID}&date=2027-01-04`, {
            headers: { Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}` },
        });
        assert.equal(slotsBlocked.status, 403);

        const bookBlocked = await fetch(`${baseUrl}/api/appointments`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ doctorId: DOCTOR_PROFILE_ID, date: "2027-01-04", timeSlot: "10:00 AM" }),
        });
        assert.equal(bookBlocked.status, 403);

        // Public GET /api/doctors filters strictly to isVerified: true
        let capturedDoctorFilter = null;
        stub(Doctor, "find", (filter) => {
            capturedDoctorFilter = filter;
            return { populate: async () => [] };
        });
        const listRes = await fetch(`${baseUrl}/api/doctors`);
        assert.equal(listRes.status, 200);
        assert.equal(capturedDoctorFilter.isVerified, true);

        // Admin approves the doctor
        let savedVerifiedState = false;
        stub(Doctor, "findById", () => ({
            populate: async () => ({
                _id: DOCTOR_PROFILE_ID,
                isVerified: false,
                user: { name: "Dr. New", email: "drnew@test.com" },
                save: async function () {
                    savedVerifiedState = this.isVerified;
                    return this;
                },
            }),
        }));
        const approveRes = await fetch(`${baseUrl}/api/admin/doctors/${DOCTOR_PROFILE_ID}/verify`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(ADMIN_USER_ID)}`,
            },
            body: JSON.stringify({ isVerified: true }),
        });
        assert.equal(approveRes.status, 200);
        assert.equal(savedVerifiedState, true);
    });

    it("Doctor patient directory, records, and AI briefing are restricted to booked patients only", async () => {
        stub(User, "findById", async (id) => usersById[id] || null);
        stub(Doctor, "findOne", async () => ({ _id: DOCTOR_PROFILE_ID }));
        stub(Appointment, "find", () => ({
            select: async () => [{ patient: PATIENT_PROFILE_ID }],
        }));

        let capturedPatientFilter = null;
        stub(Patient, "find", (filter) => {
            capturedPatientFilter = filter;
            return {
                populate: () => ({
                    sort: async () => [{ _id: PATIENT_PROFILE_ID, user: { name: "Rahul" } }],
                }),
            };
        });

        const dirRes = await fetch(`${baseUrl}/api/patients`, {
            headers: { Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}` },
        });
        assert.equal(dirRes.status, 200);
        assert.deepEqual(capturedPatientFilter._id.$in, [PATIENT_PROFILE_ID]);

        // Accessing an unbooked patient profile/records/AI briefing returns 403
        stub(Patient, "findById", (id) => {
            const doc = { _id: id, user: { _id: OTHER_PATIENT_USER_ID, name: "Priya" } };
            doc.populate = async () => doc;
            return doc;
        });

        const unbookedPatientRes = await fetch(`${baseUrl}/api/patients/${OTHER_PATIENT_PROFILE_ID}`, {
            headers: { Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}` },
        });
        assert.equal(unbookedPatientRes.status, 403);

        const unbookedRecordsRes = await fetch(`${baseUrl}/api/records/patient/${OTHER_PATIENT_PROFILE_ID}`, {
            headers: { Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}` },
        });
        assert.equal(unbookedRecordsRes.status, 403);

        const unbookedAiRes = await fetch(`${baseUrl}/api/ai/summarize-patient/${OTHER_PATIENT_PROFILE_ID}`, {
            method: "POST",
            headers: { Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}` },
        });
        assert.equal(unbookedAiRes.status, 403);
    });
});
