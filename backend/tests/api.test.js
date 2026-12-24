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

    it("Security & integrity hardening: verified-doctor gate, CRM scoping, WS ticket, headers, upload magic bytes, consultation idempotency, reschedule checks, and status transitions", async () => {
        const { hasMagicSignature } = require("../middleware/uploadMiddleware");
        const { isRecipientAllowed, consumeWsTicket } = require("../utils/realtimeHub");
        const { localTriageFallback } = require("../services/aiClient");

        // 1. Security headers present & x-powered-by disabled
        const healthRes = await fetch(`${baseUrl}/api/health`);
        assert.equal(healthRes.headers.get("x-content-type-options"), "nosniff");
        assert.equal(healthRes.headers.get("x-frame-options"), "DENY");
        assert.equal(healthRes.headers.get("x-powered-by"), null);

        // 2. Unverified doctor blocked from hospital-wide CRM leads & AI KB uploads
        stub(User, "findById", async (id) => usersById[id] || null);
        stub(Doctor, "findOne", async () => ({ _id: DOCTOR_PROFILE_ID, isVerified: false }));

        const unverifiedLeads = await fetch(`${baseUrl}/api/crm/leads`, {
            headers: { Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}` },
        });
        assert.equal(unverifiedLeads.status, 403);

        const unverifiedAiDel = await fetch(`${baseUrl}/api/ai/documents/builtin-doc`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}` },
        });
        assert.equal(unverifiedAiDel.status, 403);

        // 3. Verified doctor scoped on follow-up updates & ticket replies
        stub(Doctor, "findOne", async () => ({ _id: DOCTOR_PROFILE_ID, isVerified: true }));
        stub(Appointment, "find", () => ({
            select: async () => [{ patient: PATIENT_PROFILE_ID }],
        }));
        stub(FollowUp, "findById", async () => ({
            _id: "507f1f77bcf86cd799439099",
            patient: OTHER_PATIENT_PROFILE_ID,
            doctor: "507f1f77bcf86cd799439088",
            save: async function () { return this; },
        }));
        const crossDocFollowUp = await fetch(`${baseUrl}/api/crm/followups/507f1f77bcf86cd799439099`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}`,
            },
            body: JSON.stringify({ status: "completed" }),
        });
        assert.equal(crossDocFollowUp.status, 403);

        stub(Ticket, "findById", async () => ({
            _id: TICKET_ID,
            user: OTHER_PATIENT_USER_ID,
            patient: OTHER_PATIENT_PROFILE_ID,
            replies: [],
            save: async function () { return this; },
        }));
        const crossDocReply = await fetch(`${baseUrl}/api/crm/tickets/${TICKET_ID}/reply`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}`,
            },
            body: JSON.stringify({ message: "Unauthorized reply" }),
        });
        assert.equal(crossDocReply.status, 403);

        // 4. Short-lived single-use WS ticket & scoped broadcast recipients
        const ticketRes = await fetch(`${baseUrl}/api/auth/ws-ticket`, {
            method: "POST",
            headers: { Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}` },
        });
        assert.equal(ticketRes.status, 200);
        const { ticket } = await ticketRes.json();
        assert.ok(ticket && ticket.length >= 32);
        const consumed = consumeWsTicket(ticket);
        assert.equal(consumed.userId, PATIENT_USER_ID);
        assert.equal(consumeWsTicket(ticket), null);

        assert.equal(isRecipientAllowed({ userId: OTHER_PATIENT_USER_ID, role: "patient" }, { roles: ["admin"], userIds: [PATIENT_USER_ID] }), false);
        assert.equal(isRecipientAllowed({ userId: PATIENT_USER_ID, role: "patient" }, { roles: ["admin"], userIds: [PATIENT_USER_ID] }), true);
        assert.equal(isRecipientAllowed({ userId: ADMIN_USER_ID, role: "admin" }, { roles: ["admin"], userIds: [PATIENT_USER_ID] }), true);

        // 5. Magic-byte validation rejects disguised executables/HTML
        assert.equal(hasMagicSignature(".pdf", Buffer.from("<html>not a pdf</html>")), false);
        assert.equal(hasMagicSignature(".pdf", Buffer.from("%PDF-1.4\n...")), true);
        assert.equal(hasMagicSignature(".txt", Buffer.from([0x68, 0x00, 0x69])), false);

        // 6. Word-boundary triage avoids substring false positive ("ear" inside "heart")
        const heartTriage = localTriageFallback("mild heart pain");
        assert.ok(heartTriage.recommended_departments.includes("Cardiology"));
        assert.ok(!heartTriage.recommended_departments.includes("ENT"));

        // 7. Re-completing an already completed consultation returns 409 (idempotent guard)
        stub(Appointment, "findById", async () => ({
            _id: APPT_ID,
            patient: PATIENT_PROFILE_ID,
            doctor: DOCTOR_PROFILE_ID,
            status: "completed",
        }));
        const dupComplete = await fetch(`${baseUrl}/api/appointments/${APPT_ID}/complete-consultation`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}`,
            },
            body: JSON.stringify({ diagnosis: "Duplicate" }),
        });
        assert.equal(dupComplete.status, 409);

        // 8. Reschedule rejects leave/blocked dates & status machine blocks completed -> pending
        const reopenRes = await fetch(`${baseUrl}/api/appointments/${APPT_ID}`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}`,
            },
            body: JSON.stringify({ status: "pending" }),
        });
        assert.equal(reopenRes.status, 400);

        stub(Appointment, "findById", async () => ({
            _id: APPT_ID,
            patient: PATIENT_PROFILE_ID,
            doctor: DOCTOR_PROFILE_ID,
            status: "confirmed",
            date: new Date("2027-01-04"),
            slotDateKey: "2027-01-04",
        }));
        stub(Doctor, "findById", async () => ({
            _id: DOCTOR_PROFILE_ID,
            isAvailable: true,
            isVerified: true,
            blockedDates: ["2027-01-05"],
            availability: [{ day: "Tuesday", startTime: "09:00", endTime: "12:00" }],
        }));
        const blockedReschedule = await fetch(`${baseUrl}/api/appointments/${APPT_ID}/reschedule`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}`,
            },
            body: JSON.stringify({ date: "2027-01-05", timeSlot: "09:00 AM" }),
        });
        assert.equal(blockedReschedule.status, 400);

        // 9. Lab report rejects unsafe javascript:/http: fileUrl
        stub(MedicalRecord, "findById", async () => ({
            _id: RECORD_ID,
            patient: PATIENT_PROFILE_ID,
            doctor: DOCTOR_PROFILE_ID,
            labReports: [],
        }));
        const unsafeUrlRes = await fetch(`${baseUrl}/api/records/${RECORD_ID}/lab-reports`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}`,
            },
            body: JSON.stringify({ title: "XSS", fileUrl: "javascript:alert(1)" }),
        });
        assert.equal(unsafeUrlRes.status, 400);

        // 10. Lead query operator / invalid status rejected
        const badLeadFilter = await fetch(`${baseUrl}/api/crm/leads?status=bogus`, {
            headers: { Authorization: `Bearer ${makeToken(ADMIN_USER_ID)}` },
        });
        assert.equal(badLeadFilter.status, 400);
    });

    it("Real-world hospital RBAC: separates clinical, billing, governance, and CRM lead permissions", async () => {
        stub(User, "findById", async (id) => usersById[id] || null);
        stub(Doctor, "findOne", async () => ({ _id: DOCTOR_PROFILE_ID, isVerified: true }));

        // Admin cannot create/edit clinical diagnoses or trigger doctor AI clinical briefing
        const adminCreateRecord = await fetch(`${baseUrl}/api/records`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(ADMIN_USER_ID)}`,
            },
            body: JSON.stringify({ patientId: PATIENT_PROFILE_ID, doctorId: DOCTOR_PROFILE_ID, diagnosis: "Flu" }),
        });
        assert.equal(adminCreateRecord.status, 403);

        const adminAiSummary = await fetch(`${baseUrl}/api/ai/summarize-patient/${PATIENT_PROFILE_ID}`, {
            method: "POST",
            headers: { Authorization: `Bearer ${makeToken(ADMIN_USER_ID)}` },
        });
        assert.equal(adminAiSummary.status, 403);

        const adminCompleteConsult = await fetch(`${baseUrl}/api/appointments/${APPT_ID}/complete-consultation`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(ADMIN_USER_ID)}`,
            },
            body: JSON.stringify({ diagnosis: "Unauthorized" }),
        });
        assert.equal(adminCompleteConsult.status, 403);

        // Verified doctor cannot access CRM leads, manage AI KB docs, or manually create/settle/cancel invoices
        const doctorLeads = await fetch(`${baseUrl}/api/crm/leads`, {
            headers: { Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}` },
        });
        assert.equal(doctorLeads.status, 403);

        const doctorDelAiDoc = await fetch(`${baseUrl}/api/ai/documents/builtin-doc`, {
            method: "DELETE",
            headers: { Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}` },
        });
        assert.equal(doctorDelAiDoc.status, 403);

        const doctorCreateInv = await fetch(`${baseUrl}/api/invoices`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}`,
            },
            body: JSON.stringify({ patientId: PATIENT_PROFILE_ID, items: [{ description: "Fee", amount: 500 }] }),
        });
        assert.equal(doctorCreateInv.status, 403);

        const doctorCancelInv = await fetch(`${baseUrl}/api/invoices/${INVOICE_ID}/cancel`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}` },
        });
        assert.equal(doctorCancelInv.status, 403);

        stub(Invoice, "findById", async () => ({
            _id: INVOICE_ID,
            patient: PATIENT_PROFILE_ID,
            status: "unpaid",
            totalAmount: 500,
        }));
        const doctorPayInv = await fetch(`${baseUrl}/api/invoices/${INVOICE_ID}/pay`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}`,
            },
            body: JSON.stringify({ paymentMethod: "cash" }),
        });
        assert.equal(doctorPayInv.status, 403);

        // Verified doctor cannot self-modify fee, specialization, or licenseNumber
        stub(Doctor, "findById", async () => ({
            _id: DOCTOR_PROFILE_ID,
            user: DOCTOR_USER_ID,
            isVerified: true,
            specialization: "Cardiology",
            consultationFee: 800,
            licenseNumber: "TCMC-1001",
            save: async function () { return this; },
            populate: async function () { return this; },
        }));
        const selfFeeChange = await fetch(`${baseUrl}/api/doctors/${DOCTOR_PROFILE_ID}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}`,
            },
            body: JSON.stringify({ consultationFee: 50000 }),
        });
        assert.equal(selfFeeChange.status, 403);
    });

    it("Upgrades: Admin doctor edit, Forgot/Reset Password, Notifications, Patient external lab upload, and Prepaid video non-duplication", async () => {
        const Notification = require("../models/Notification");
        stub(User, "findById", async (id) => usersById[id] || null);

        // 1. Admin can update doctor's fee, specialization, and licenseNumber
        let savedDoc = null;
        stub(Doctor, "findById", async () => ({
            _id: DOCTOR_PROFILE_ID,
            user: DOCTOR_USER_ID,
            isVerified: true,
            specialization: "Cardiology",
            consultationFee: 800,
            licenseNumber: "TCMC-1001",
            blockedDates: [],
            save: async function () {
                savedDoc = {
                    specialization: this.specialization,
                    consultationFee: this.consultationFee,
                    licenseNumber: this.licenseNumber,
                };
                return this;
            },
            populate: async function () { return this; },
        }));
        const adminEditDoc = await fetch(`${baseUrl}/api/doctors/${DOCTOR_PROFILE_ID}`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(ADMIN_USER_ID)}`,
            },
            body: JSON.stringify({
                specialization: "Interventional Cardiology",
                licenseNumber: "TCMC-99999",
                consultationFee: 1200,
            }),
        });
        assert.equal(adminEditDoc.status, 200);
        assert.deepEqual(savedDoc, {
            specialization: "Interventional Cardiology",
            consultationFee: 1200,
            licenseNumber: "TCMC-99999",
        });

        // 2. Forgot Password + Reset Password flow with single-use SHA-256 token
        let storedHash = null;
        let resetUserSaved = null;
        stub(User, "findOne", (query) => {
            if (query.email === "rahul@test.com") {
                return {
                    _id: PATIENT_USER_ID,
                    email: "rahul@test.com",
                    role: "patient",
                    isActive: true,
                    save: async function () {
                        storedHash = this.resetPasswordTokenHash;
                        return this;
                    },
                };
            }
            return {
                select: async () => {
                    if (query.resetPasswordTokenHash && query.resetPasswordTokenHash === storedHash) {
                        return {
                            _id: PATIENT_USER_ID,
                            role: "patient",
                            resetPasswordTokenHash: storedHash,
                            resetPasswordExpiresAt: new Date(Date.now() + 60000),
                            save: async function () {
                                resetUserSaved = this;
                                storedHash = this.resetPasswordTokenHash;
                                return this;
                            },
                        };
                    }
                    return null;
                },
            };
        });
        const forgotRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "rahul@test.com" }),
        });
        assert.equal(forgotRes.status, 200);
        const forgotBody = await forgotRes.json();
        assert.ok(forgotBody.demoResetToken && storedHash);
        assert.notEqual(forgotBody.demoResetToken, storedHash);

        const resetRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: forgotBody.demoResetToken, password: "NewPassword@123" }),
        });
        assert.equal(resetRes.status, 200);
        assert.equal(resetUserSaved.resetPasswordTokenHash, undefined);

        const reuseRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: forgotBody.demoResetToken, password: "AnotherPassword@123" }),
        });
        assert.equal(reuseRes.status, 400);

        // 3. Notification ownership check
        stub(Notification, "findById", async () => ({
            _id: "507f1f77bcf86cd7994390aa",
            recipient: OTHER_PATIENT_USER_ID,
            read: false,
            save: async function () { return this; },
        }));
        const forbiddenNotif = await fetch(`${baseUrl}/api/notifications/507f1f77bcf86cd7994390aa/read`, {
            method: "PATCH",
            headers: { Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}` },
        });
        assert.equal(forbiddenNotif.status, 403);

        // 4. Patient can attach external report only to own medical record, tagged uploadedBy: "patient"
        stub(Patient, "findOne", async () => ({ _id: PATIENT_PROFILE_ID }));
        let pushedReport = null;
        stub(MedicalRecord, "findById", async () => ({
            _id: RECORD_ID,
            patient: PATIENT_PROFILE_ID,
            doctor: DOCTOR_PROFILE_ID,
            labReports: [],
            save: async function () {
                pushedReport = this.labReports[0];
                return this;
            },
            populate: async function () { return this; },
        }));
        const patUploadRes = await fetch(`${baseUrl}/api/records/${RECORD_ID}/lab-reports`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({
                title: "External Blood CBC",
                fileUrl: "https://example.com/cbc.pdf",
                notes: "Outside lab",
            }),
        });
        assert.equal(patUploadRes.status, 201);
        assert.equal(pushedReport.uploadedBy, "patient");

        stub(MedicalRecord, "findById", async () => ({
            _id: RECORD_ID,
            patient: OTHER_PATIENT_PROFILE_ID,
            doctor: DOCTOR_PROFILE_ID,
            labReports: [],
        }));
        const crossPatUpload = await fetch(`${baseUrl}/api/records/${RECORD_ID}/lab-reports`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ title: "Nope", fileUrl: "https://example.com/x.pdf" }),
        });
        assert.equal(crossPatUpload.status, 403);

        // 5. Completing a prepaid video consultation does not double-create a consultation invoice
        stub(Doctor, "findOne", async () => ({ _id: DOCTOR_PROFILE_ID, isVerified: true }));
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
            visitType: "video",
            prepaidInvoice: INVOICE_ID,
            isPrepaid: true,
            status: "confirmed",
            save: async function () { return this; },
            populate: async function () { return this; },
        }));
        stub(MedicalRecord, "create", async (p) => ({ _id: RECORD_ID, ...p }));
        let invoiceCreatedCount = 0;
        stub(Invoice, "create", async (p) => {
            invoiceCreatedCount += 1;
            return { _id: INVOICE_ID, ...p };
        });
        const prepaidComplete = await fetch(`${baseUrl}/api/appointments/${APPT_ID}/complete-consultation`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(DOCTOR_USER_ID)}`,
            },
            body: JSON.stringify({ diagnosis: "Follow-up ok", autoInvoice: true }),
        });
        assert.equal(prepaidComplete.status, 200);
        const prepaidBody = await prepaidComplete.json();
        assert.equal(prepaidBody.invoice, null);
        assert.equal(invoiceCreatedCount, 0);
    });

    it("Refunds, paymentRef PDF receipts, cancellationReason, and in-app change-password work end-to-end", async () => {
        const { generateInvoicePdf } = require("../utils/pdfGenerator");
        stub(User, "findById", (id) => {
            const baseUser = usersById[id] || null;
            return {
                ...baseUser,
                select: async () =>
                    baseUser
                        ? {
                              ...baseUser,
                              comparePassword: async (pw) => pw === "OldPass@123",
                              save: async function () { return this; },
                          }
                        : null,
            };
        });

        // 1. Change password rejects wrong current password & accepts correct one
        const wrongPw = await fetch(`${baseUrl}/api/auth/change-password`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ currentPassword: "Wrong", newPassword: "NewPassword@123" }),
        });
        assert.equal(wrongPw.status, 401);

        const goodPw = await fetch(`${baseUrl}/api/auth/change-password`, {
            method: "PUT",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ currentPassword: "OldPass@123", newPassword: "NewPassword@123" }),
        });
        assert.equal(goodPw.status, 200);

        // 2. Cancelling a paid prepaid video appointment auto-refunds invoice & saves cancellationReason
        stub(Patient, "findOne", async () => ({ _id: PATIENT_PROFILE_ID }));
        let savedAppt = null;
        let savedInv = null;
        stub(Appointment, "findById", async () => ({
            _id: APPT_ID,
            patient: PATIENT_PROFILE_ID,
            doctor: DOCTOR_PROFILE_ID,
            visitType: "video",
            prepaidInvoice: INVOICE_ID,
            isPrepaid: true,
            status: "confirmed",
            slotDateKey: "2027-01-10",
            timeSlot: "10:00 AM",
            save: async function () {
                savedAppt = { status: this.status, isPrepaid: this.isPrepaid, cancellationReason: this.cancellationReason };
                return this;
            },
            populate: async function () { return this; },
        }));
        stub(Invoice, "findById", async () => ({
            _id: INVOICE_ID,
            patient: PATIENT_PROFILE_ID,
            status: "paid",
            totalAmount: 800,
            invoiceNumber: "INV-2026-0042",
            paymentMethod: "card",
            paymentRef: "TXN-123456-ABCD",
            save: async function () {
                savedInv = { status: this.status, refundRef: this.refundRef };
                return this;
            },
        }));

        const cancelVideoRes = await fetch(`${baseUrl}/api/appointments/${APPT_ID}`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${makeToken(PATIENT_USER_ID)}`,
            },
            body: JSON.stringify({ status: "cancelled", cancellationReason: "Travel conflict" }),
        });
        assert.equal(cancelVideoRes.status, 200);
        assert.equal(savedAppt.cancellationReason, "Travel conflict");
        assert.equal(savedAppt.isPrepaid, false);
        assert.equal(savedInv.status, "refunded");
        assert.ok(savedInv.refundRef && savedInv.refundRef.startsWith("REF-"));

        // 3. PDF receipt renders invoiceNumber, paymentRef, and refundRef
        const pdfText = generateInvoicePdf({
            _id: INVOICE_ID,
            invoiceNumber: "INV-2026-0042",
            status: "refunded",
            paymentMethod: "card",
            paymentRef: "TXN-123456-ABCD",
            refundRef: "REF-654321-WXYZ",
            refundedAt: new Date(),
            totalAmount: 800,
            items: [{ description: "Video Consultation", amount: 800 }],
            patient: { user: { name: "Rahul", email: "rahul@test.com" } },
        }).toString("utf8");
        assert.ok(pdfText.includes("INV-2026-0042"));
        assert.ok(pdfText.includes("TXN-123456-ABCD"));
        assert.ok(pdfText.includes("REF-654321-WXYZ"));
    });
});
