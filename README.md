MediCore AI 🏥
AI-Powered Hospital Management System

MediCore AI is a full-stack hospital management platform designed to simplify hospital operations through modern web technologies and Artificial Intelligence.

The system provides centralized management of patients, doctors, appointments, medical records, and billing, along with an AI-powered assistant using Retrieval-Augmented Generation (RAG).

🚀 Project Overview

MediCore AI aims to digitize hospital operations by providing a unified platform for patients, doctors, and administrators.

The application combines the MERN stack with AI and RAG technology to provide intelligent, context-aware assistance using hospital-related documents.

🎯 Objectives
Simplify hospital management operations.
Maintain centralized patient records.
Improve appointment scheduling.
Manage doctors and their availability.
Digitize medical records and billing.
Provide an AI-powered hospital information assistant.
Improve accessibility and operational efficiency.
✨ Key Features
1. Authentication & Patient Management
Secure user registration and login.
JWT-based authentication.
Role-based access control.
Patient profile management.
Medical history management.
2. Doctor & Appointment Management
Doctor profile management.
Doctor specialization management.
Appointment scheduling.
Appointment booking and cancellation.
Doctor availability management.
3. Medical Records & Billing
Electronic Medical Records (EMR).
Medical report uploads.
Prescription management.
Lab report management.
Invoice generation.
Billing history.
4. AI Assistant & RAG Integration
AI-powered hospital information chatbot.
Hospital document processing.
PDF text extraction.
Text chunking and embedding generation.
Vector database integration.
Semantic document retrieval.
Context-aware AI responses.
🛠️ Technology Stack
Technology	Purpose
React.js	Frontend
Vite	Frontend build tool
Tailwind CSS	UI styling
Node.js	Backend runtime
Express.js	REST API
MongoDB	Database
Mongoose	ODM
JWT	Authentication
bcryptjs	Password hashing
Python	AI service
FastAPI	AI backend
LangChain	RAG pipeline
Gemini API	Large Language Model
ChromaDB	Vector database
🏗️ System Architecture
text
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

📂 Project Structure
text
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
│   │   ├──
