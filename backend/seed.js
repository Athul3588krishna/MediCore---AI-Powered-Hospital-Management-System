require("dotenv").config();
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const User = require("./models/User");
const Doctor = require("./models/Doctor");
const Patient = require("./models/Patient");
const Appointment = require("./models/Appointment");
const MedicalRecord = require("./models/MedicalRecord");
const Invoice = require("./models/Invoice");
const Lead = require("./models/Lead");
const FollowUp = require("./models/FollowUp");
const Feedback = require("./models/Feedback");
const Ticket = require("./models/Ticket");
const AuditLog = require("./models/AuditLog");

const upsertUser = async ({ name, email, password, role, phone }) => {
    let user = await User.findOne({ email });
    if (!user) {
        user = await User.create({ name, email, password, role, phone });
    }
    return user;
};

const runSeed = async () => {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_PROD_SEED !== "true") {
        console.error("Refusing to run demo seed script in production. Set ALLOW_PROD_SEED=true to override.");
        process.exit(1);
    }
    if (!process.env.MONGO_URI) {
        console.error("MONGO_URI is required to run seed.");
        process.exit(1);
    }

    await connectDB();

    await upsertUser({
        name: "Hospital Admin",
        email: "admin@medicore.com",
        password: "Password@123",
        role: "admin",
        phone: "+91 90000 00001",
    });

    const doctorSpecs = [
        {
            name: "Dr. Ananya Nair",
            email: "ananya.nair@medicore.com",
            phone: "+91 90000 10001",
            specialization: "Cardiology",
            licenseNumber: "TCMC-41021",
            qualification: "MBBS, MD, DM (Cardiology)",
            experienceYears: 11,
            consultationFee: 800,
            bio: "Senior interventional cardiologist specializing in preventive heart care.",
            availability: [
                { day: "Monday", startTime: "09:00", endTime: "13:00" },
                { day: "Wednesday", startTime: "09:00", endTime: "13:00" },
                { day: "Friday", startTime: "14:00", endTime: "18:00" },
            ],
        },
        {
            name: "Dr. Arjun Menon",
            email: "arjun.menon@medicore.com",
            phone: "+91 90000 10002",
            specialization: "Orthopedics",
            licenseNumber: "TCMC-38912",
            qualification: "MBBS, MS (Orthopedics)",
            experienceYears: 8,
            consultationFee: 650,
            bio: "Specialist in sports injuries, joint replacement, and spine rehabilitation.",
            availability: [
                { day: "Tuesday", startTime: "10:00", endTime: "16:00" },
                { day: "Thursday", startTime: "10:00", endTime: "16:00" },
            ],
        },
        {
            name: "Dr. Meera Krishnan",
            email: "meera.krishnan@medicore.com",
            phone: "+91 90000 10003",
            specialization: "Pediatrics",
            licenseNumber: "TCMC-42785",
            qualification: "MBBS, MD (Pediatrics)",
            experienceYears: 9,
            consultationFee: 550,
            bio: "Child health specialist focusing on immunization and developmental care.",
            availability: [
                { day: "Monday", startTime: "10:00", endTime: "14:00" },
                { day: "Saturday", startTime: "09:30", endTime: "13:30" },
            ],
        },
        {
            name: "Dr. Rohan Verma",
            email: "rohan.verma@medicore.com",
            phone: "+91 90000 10004",
            specialization: "General Medicine",
            licenseNumber: "TCMC-44109",
            qualification: "MBBS, MD (Internal Medicine)",
            experienceYears: 6,
            consultationFee: 450,
            bio: "Primary care physician managing chronic conditions and acute illnesses.",
            availability: [
                { day: "Monday", startTime: "09:00", endTime: "17:00" },
                { day: "Tuesday", startTime: "09:00", endTime: "17:00" },
                { day: "Friday", startTime: "09:00", endTime: "17:00" },
            ],
            isVerified: true,
        },
        {
            name: "Dr. Karthik Pillai",
            email: "karthik.pillai@medicore.com",
            phone: "+91 90000 10005",
            specialization: "Dermatology",
            licenseNumber: "TCMC-49822",
            qualification: "MBBS, MD (Dermatology)",
            experienceYears: 4,
            consultationFee: 500,
            bio: "Skin and allergy specialist awaiting admin onboarding approval.",
            availability: [{ day: "Wednesday", startTime: "10:00", endTime: "14:00" }],
            isVerified: false,
        },
    ];

    const doctors = [];
    for (const item of doctorSpecs) {
        const user = await upsertUser({
            name: item.name,
            email: item.email,
            password: "Password@123",
            role: "doctor",
            phone: item.phone,
        });
        let doctor = await Doctor.findOne({ user: user._id });
        if (!doctor) {
            doctor = await Doctor.create({
                user: user._id,
                specialization: item.specialization,
                licenseNumber: item.licenseNumber,
                qualification: item.qualification,
                experienceYears: item.experienceYears,
                consultationFee: item.consultationFee,
                bio: item.bio,
                availability: item.availability,
                isAvailable: true,
                isVerified: item.isVerified !== undefined ? item.isVerified : true,
            });
        } else if (!doctor.licenseNumber && item.licenseNumber) {
            doctor.licenseNumber = item.licenseNumber;
            await doctor.save();
        }
        doctors.push(doctor);
    }

    const patientUser1 = await upsertUser({
        name: "Rahul Sharma",
        email: "rahul@medicore.com",
        password: "Password@123",
        role: "patient",
        phone: "+91 98765 11111",
    });
    let patient1 = await Patient.findOne({ user: patientUser1._id });
    if (!patient1) {
        patient1 = await Patient.create({
            user: patientUser1._id,
            gender: "male",
            bloodGroup: "O+",
            address: "MG Road, Kochi, Kerala",
            allergies: ["Penicillin"],
            medicalHistory: ["Mild Hypertension"],
            emergencyContact: { name: "Priya Sharma", phone: "+91 98765 22222", relation: "Spouse" },
        });
    }

    const apptCount = await Appointment.countDocuments();
    if (apptCount === 0 && doctors.length > 0) {
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const lastWeek = new Date();
        lastWeek.setDate(lastWeek.getDate() - 7);

        const completedAppt = await Appointment.create({
            patient: patient1._id,
            doctor: doctors[0]._id,
            date: lastWeek,
            timeSlot: "10:00 AM",
            status: "completed",
            reason: "Routine cardiac checkup",
            notes: "BP stable, advised regular walking and follow-up in 1 month.",
        });

        await Appointment.create({
            patient: patient1._id,
            doctor: doctors[3]._id,
            date: tomorrow,
            timeSlot: "11:30 AM",
            status: "confirmed",
            visitType: "video",
            meetingRoomId: "medicore-demo-video-01",
            tokenNumber: 1,
            reason: "General health review",
        });

        const todayAppt = await Appointment.create({
            patient: patient1._id,
            doctor: doctors[0]._id,
            date: new Date(),
            timeSlot: "10:00 AM",
            status: "confirmed",
            visitType: "in_person",
            tokenNumber: 1,
            reason: "BP monitoring checkup",
        });

        await MedicalRecord.create({
            patient: patient1._id,
            doctor: doctors[0]._id,
            appointment: completedAppt._id,
            diagnosis: "Essential Hypertension — Controlled",
            symptoms: ["Occasional mild headache"],
            prescriptions: [
                { medication: "Amlodipine", dosage: "5mg", frequency: "Once daily", duration: "30 days" },
            ],
            labReports: [{ title: "ECG & Lipid Profile", notes: "Sinus rhythm normal; LDL within borderline." }],
            notes: "Maintain low-sodium diet and monitor BP twice weekly.",
        });

        await Invoice.create([
            {
                patient: patient1._id,
                appointment: completedAppt._id,
                items: [
                    { description: "Cardiology Consultation", amount: 800 },
                    { description: "ECG & Lipid Panel", amount: 1200 },
                ],
                totalAmount: 2000,
                status: "paid",
                paymentMethod: "upi",
                paidAt: lastWeek,
            },
            {
                patient: patient1._id,
                items: [{ description: "General Medicine Follow-up Consultation", amount: 450 }],
                totalAmount: 450,
                status: "unpaid",
            },
        ]);

        const leadCount = await Lead.countDocuments();
        if (leadCount === 0) {
            await Lead.create([
                {
                    name: "Sneha Varghese",
                    phone: "+91 98470 12345",
                    email: "sneha@example.com",
                    department: "Cardiology",
                    source: "web_form",
                    status: "new",
                    notes: "Requested callback for preventive cardiac screening.",
                },
                {
                    name: "Kiran Joseph",
                    phone: "+91 98470 54321",
                    department: "Orthopedics",
                    source: "ai_chat",
                    status: "contacted",
                    notes: "Inquired about knee physiotherapy timings.",
                },
                {
                    name: "Rahul Sharma",
                    phone: "+91 98765 11111",
                    email: "rahul@medicore.com",
                    department: "Cardiology",
                    source: "web_form",
                    status: "converted",
                    convertedPatient: patient1._id,
                },
            ]);
        }

        const followUpCount = await FollowUp.countDocuments();
        if (followUpCount === 0) {
            const nextWeek = new Date();
            nextWeek.setDate(nextWeek.getDate() + 7);
            await FollowUp.create({
                patient: patient1._id,
                doctor: doctors[0]._id,
                appointment: completedAppt._id,
                reason: "1-month blood pressure & lipid review",
                dueDate: nextWeek,
                status: "pending",
            });
        }

        const feedbackCount = await Feedback.countDocuments();
        if (feedbackCount === 0) {
            await Feedback.create([
                {
                    patient: patient1._id,
                    doctor: doctors[0]._id,
                    appointment: completedAppt._id,
                    rating: 5,
                    comment: "Very thorough consultation and friendly nursing staff.",
                    sentiment: "positive",
                    urgency: "low",
                    tags: ["staff_care"],
                    escalated: false,
                },
            ]);
        }

        const ticketCount = await Ticket.countDocuments();
        if (ticketCount === 0) {
            await Ticket.create({
                patient: patient1._id,
                user: patientUser1._id,
                category: "billing",
                subject: "Insurance claim receipt copy",
                description: "Please confirm if digital PDF receipt works for corporate reimbursement.",
                priority: "normal",
                sentiment: "neutral",
                status: "open",
            });
        }

        await AuditLog.create({
            actorName: "Seed Script",
            actorRole: "system",
            action: "INITIALIZE_DEMO_DATA",
            resourceType: "System",
            details: "Seeded HMS, CRM, and Audit demo records",
        });
    }

    console.log("Seed completed successfully!");
    console.log("Demo accounts (Password: Password@123):");
    console.log("  Admin  : admin@medicore.com");
    console.log("  Doctor : ananya.nair@medicore.com");
    console.log("  Patient: rahul@medicore.com");
    await mongoose.disconnect();
};

runSeed().catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
});
