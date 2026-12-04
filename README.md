# MediCore AI 🏥
### AI-Powered Hospital Management System

MediCore AI is a full-stack hospital management platform designed to simplify hospital operations through modern web technologies and Artificial Intelligence.

The system provides centralized management of patients, doctors, appointments, medical records, and billing, along with an AI-powered assistant using Retrieval-Augmented Generation (RAG).

---

## 🚀 Project Overview

MediCore AI aims to digitize hospital operations by providing a unified platform for patients, doctors, and administrators.

The application combines the MERN stack with AI and RAG technology to provide intelligent, context-aware assistance using hospital-related documents.

## 🎯 Objectives

- Simplify hospital management operations.
- Maintain centralized patient records.
- Improve appointment scheduling.
- Manage doctors and their availability.
- Digitize medical records and billing.
- Provide an AI-powered hospital information assistant.
- Improve accessibility and operational efficiency.

## ✨ Key Features

### 1. Authentication & Patient Management
- Secure user registration and login.
- JWT-based authentication.
- Role-based access control.
- Patient profile management.
- Medical history management.

### 2. Doctor & Appointment Management
- Doctor profile management.
- Doctor specialization management.
- Appointment scheduling.
- Appointment booking and cancellation.
- Doctor availability management.

### 3. Medical Records & Billing
- Electronic Medical Records (EMR).
- Medical report uploads.
- Prescription management.
- Lab report management.
- Invoice generation.
- Billing history.

### 4. AI Assistant & RAG Integration
- AI-powered hospital information chatbot.
- Hospital document processing.
- PDF text extraction.
- Text chunking and embedding generation.
- Vector database integration.
- Semantic document retrieval.
- Context-aware AI responses.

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
| Python | AI service |
| FastAPI | AI backend |
| LangChain | RAG pipeline |
| Gemini API | Large Language Model |
| ChromaDB | Vector database |

## 🏗️ System Architecture

```text
              MediCore AI
                   |
          React.js Frontend
                   |
             Axios / REST
                   |
          Node.js + Express
                   |
              MongoDB
                   |
          Python + FastAPI
                   |
             RAG Pipeline
                   |
        Document Embeddings
                   |
               ChromaDB
                   |
              Gemini API
                   |
             AI Response
```

## 📂 Project Structure

```text
medicore-ai/
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── layouts/
│   │   ├── services/
│   │   ├── hooks/
│   │   ├── context/
│   │   ├── assets/
│   │   └── App.jsx
│   └── package.json
│
├── backend/
│   ├── config/
│   ├── controllers/
│   ├── middleware/
│   ├── models/
│   ├── routes/
│   ├── services/
│   ├── utils/
│   ├── server.js
│   └── package.json
│
├── ai-service/
│   ├── app/
│   ├── rag/
│   ├── embeddings/
│   ├── vectorstore/
│   ├── main.py
│   └── requirements.txt
│
├── .gitignore
└── README.md
```

## ⚙️ Installation & Setup

### Prerequisites

- Node.js
- npm
- MongoDB
- Python
- Git

### 1. Clone Repository

```bash
git clone <your-repository-url>
cd medicore-ai
```

### 2. Frontend Setup

```bash
cd frontend
npm install
npm run dev
```

### 3. Backend Setup

```bash
cd backend
npm install
```

Create a `.env` file:

```env
PORT=5000
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_secret_key
```

Start backend:

```bash
npm run dev
```

### 4. AI Service Setup

```bash
cd ai-service
python -m venv venv
```

Activate the virtual environment and install dependencies:

```bash
pip install -r requirements.txt
```

Start the AI service:

```bash
uvicorn main:app --reload
```

## 🔐 Security

- JWT-based authentication.
- Password hashing.
- Role-based authorization.
- Protected API endpoints.
- Environment variable configuration.
- Secure access to patient information.

## 📈 Future Enhancements

- Online payment integration.
- Email and SMS notifications.
- Advanced analytics dashboard.
- Hospital branch management.
- AI-assisted hospital document search.
- Appointment reminders.

## 👨‍💻 Project Information

**Project Name:** MediCore AI

**Category:** Full Stack Web Application

**Domain:** Healthcare Technology

**Architecture:** MERN Stack + AI + RAG

**Development Type:** Individual Academic / Placement Portfolio Project

## ⚠️ Disclaimer

MediCore AI is an educational and portfolio project. It is not intended to replace professional medical advice, diagnosis, or treatment. AI-generated information is intended for hospital administrative and informational assistance only.

---

**Built with ❤️ using MERN Stack and Artificial Intelligence.**