# MediCore AI 🏥
### AI-Powered Hospital Management System

MediCore AI is a full-stack hospital management platform designed to simplify hospital operations through modern web technologies and Artificial Intelligence.

The system provides centralized management of patients, doctors, appointments, medical records, and billing, along with an AI-powered assistant using Retrieval-Augmented Generation (RAG).

---

## 🚀 Project Overview

MediCore AI aims to digitize hospital operations by providing a unified platform for patients, doctors, and administrators.

The application combines the MERN stack with a Python FastAPI RAG service to provide intelligent, context-aware assistance using hospital documents.

## 🎯 Objectives

- Simplify hospital management operations.
- Maintain centralized patient records.
- Improve appointment scheduling.
- Manage doctors and their availability.
- Digitize medical records and billing.
- Provide an AI-powered hospital information assistant.
- Improve accessibility and operational efficiency.

## ✨ Key Features

### 1. Authentication, Governance & Role-Based Portals
- Separate login & registration portals: Patient/Admin (`/login`, `/register`) and Doctor Portal (`/doctor/login`, `/doctor/register`).
- Dedicated Doctor Workspace (`/doctor`) and Admin Analytics & Governance Console (`/admin`).
- Strict Doctor Onboarding: New doctor registrations default to `isVerified: false` and remain hidden from booking until approved by an Admin.
- JWT-based authentication, strict RBAC (`patient`, `doctor`, `admin`), booked-patient scoping for doctors, and clinical/financial `AuditLog` tracking.

### 2. Smart Scheduling, Live Queue & Teleconsultation
- Doctor directory with verified badges, specialization/availability filters, weekly schedules, and leave/blocked dates.
- Dynamic schedule-synced slot picker with conflict prevention, rescheduling, no-show risk estimation, and sequential OPD token numbers.
- Real-time OPD queue updates over WebSockets (`/ws`) + SSE (`/api/events/stream`) and built-in WebRTC peer-to-peer video teleconsultation rooms.

### 3. Clinical EMR, Protected Lab Reports & Billing
- One-click consultation completion (`complete-consultation`) creating linked EMR, itemized consultation invoice, and post-visit follow-up recall.
- Protected JWT-authenticated lab report downloads, downloadable PDF prescriptions (`/api/records/:id/pdf`), and PDF invoice receipts (`/api/invoices/:id/pdf`).
- Role-enforced payment validation (`UPI`, `Card`, `Online` for patients; `Cash`, `Insurance` for staff).

### 4. Healthcare CRM & Patient Engagement
- Public callback & checkup inquiry capture (`/crm/leads`) feeding an interactive Lead Conversion Pipeline (`new → contacted → booked → converted`).
- Post-visit follow-up recalls, patient satisfaction ratings with AI sentiment escalation, and threaded support/grievance ticketing (`/support`, `/crm`, `/doctor/crm`).

### 5. Multimodal & Agentic AI Assistant
- FastAPI RAG chatbot supporting `PDF`/`TXT`/`MD` document ingestion, conversational query expansion, live hospital context, and optional Gemini semantic embeddings (`ENABLE_SEMANTIC_EMBEDDINGS=true`) + hybrid TF-IDF retrieval.
- AI Symptom-to-Department Triage with matched doctor recommendations, Doctor pre-consultation patient history briefing, Patient-friendly medical record explainer (English & Manglish), and CRM sentiment/urgency classifier.

## 📸 Screenshots

All screenshots are captured at full-screen desktop resolution (`1920×1080`) with the backend, MongoDB, FastAPI RAG service (Gemini mode), and React frontend running live.

### Public Home & Callback Portal
![MediCore AI Home Portal](docs/screenshots/01-home.png)

### Patient Dashboard & Live OPD Queue
![Patient Dashboard](docs/screenshots/02-patient-dashboard.png)

### Verified Doctors Directory
![Verified Doctors Directory](docs/screenshots/03-doctors.png)

### Appointments, AI Symptom Triage & Teleconsultation
![Appointments and Teleconsultation](docs/screenshots/04-appointments.png)

### AI Assistant (RAG + Gemini)
![AI Assistant RAG Chat](docs/screenshots/05-ai-assistant.png)

### Clinical EMR & Medical Records
![Medical Records and Prescriptions](docs/screenshots/06-records.png)

### Billing & Invoices
![Billing and Invoices](docs/screenshots/07-billing.png)

### Doctor Workspace Portal (`MediCore MD`)
![Doctor Workspace Dashboard](docs/screenshots/08-doctor-dashboard.png)

### Admin Analytics, Doctor Verification & Audit Trail
![Admin Executive Analytics](docs/screenshots/09-admin-dashboard.png)

### Healthcare CRM & Patient Engagement Pipeline
![Healthcare CRM Portal](docs/screenshots/10-crm-portal.png)

---

## 🛠️ Technology Stack

| Technology | Purpose |
|---|---|
| React.js | Frontend |
| Vite | Frontend build tool |
| Tailwind CSS | UI styling |
| Node.js | Backend runtime |
| Express.js | REST API |
| MongoDB | Database |
| Mongoose | ODM |
| JWT | Authentication |
| bcryptjs | Password hashing |
| Multer | Lab report & document uploads |
| Python | AI service |
| FastAPI | AI backend |
| Hybrid TF-IDF Vector Store | Local document chunk retrieval |
| Gemini API | Large Language Model (`google-genai`) |
| PyPDF | PDF text extraction |

## 🏗️ System Architecture

```text
              MediCore AI
                   |
          React.js Frontend
                   |
             Axios / REST
                   |
          Node.js + Express
             /           \
        MongoDB     Python + FastAPI
                          |
                     RAG Pipeline
                          |
                 Chunking & Vector Store
                          |
                Gemini API / Grounded QA
```

## 📂 Project Structure

```text
medicore-ai/
│
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── layouts/
│   │   ├── services/
│   │   ├── context/
│   │   └── App.jsx
│   └── package.json
│
├── backend/
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── utils/
│   ├── tests/
│   ├── seed.js
│   ├── server.js
│   └── package.json
│
├── ai-service/
│   ├── app/
│   ├── documents/
│   ├── embeddings/
│   ├── rag/
│   ├── vectorstore/
│   ├── tests/
│   ├── main.py
│   └── requirements.txt
│
├── .gitignore
└── README.md
```

## ⚙️ Installation & Setup

### Prerequisites

- Node.js (v20+)
- npm
- MongoDB
- Python (3.11+)
- Git

### 1. Backend Setup

```bash
cd backend
npm install
cp .env.example .env
```

Update `backend/.env`:

```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/medicore_ai
JWT_SECRET=your_secret_key
JWT_EXPIRES_IN=7d
AI_SERVICE_URL=http://localhost:8000
```

Seed demo data (optional, requires MongoDB running):

```bash
npm run seed
```

Start backend:

```bash
npm run dev
```

### 2. AI Service Setup

```bash
cd ai-service
pip install -r requirements.txt
cp .env.example .env
```

Start the AI service on port `8000`:

```bash
uvicorn main:app --reload --port 8000
```

*(Set `GEMINI_API_KEY` in `ai-service/.env` to enable Gemini generative answers; otherwise the service uses grounded extractive retrieval automatically.)*

### 3. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

## 🧪 Running Tests

```bash
# Backend API tests
cd backend
npm test

# AI Service RAG tests
cd ai-service
python -m pytest

# Frontend production build check
cd frontend
npm run build
```

## ⚠️ Disclaimer

MediCore AI is an educational and portfolio project. It is not intended to replace professional medical advice, diagnosis, or treatment. AI-generated information is intended for hospital administrative and informational assistance only.
