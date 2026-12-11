import os
from fastapi import APIRouter, Depends, File, Header, HTTPException, Request, UploadFile
from app.schemas import (
    ChatRequest,
    ChatResponse,
    ExplainRecordRequest,
    ExplainRecordResponse,
    PatientSummaryRequest,
    PatientSummaryResponse,
    SentimentRequest,
    SentimentResponse,
    TriageRequest,
    TriageResponse,
)


def verify_internal_secret(x_internal_secret: str | None = Header(default=None)):
    expected = (os.getenv("AI_INTERNAL_SECRET") or "").strip()
    if expected and x_internal_secret != expected:
        raise HTTPException(status_code=401, detail="Unauthorized internal AI request")


router = APIRouter(prefix="/api/ai", tags=["AI Assistant"], dependencies=[Depends(verify_internal_secret)])


@router.post("/chat", response_model=ChatResponse)
async def chat(payload: ChatRequest, request: Request):
    pipeline = request.app.state.pipeline
    history = [item.model_dump() for item in payload.history]
    return pipeline.answer_question(
        question=payload.question.strip(),
        history=history,
        user_role=payload.user_role,
        live_context=payload.live_context,
    )


@router.post("/triage", response_model=TriageResponse)
async def triage(payload: TriageRequest, request: Request):
    pipeline = request.app.state.pipeline
    return pipeline.triage_symptoms(
        symptoms=payload.symptoms.strip(),
        age=payload.age,
        gender=payload.gender,
    )


@router.post("/summarize-patient", response_model=PatientSummaryResponse)
async def summarize_patient(payload: PatientSummaryRequest, request: Request):
    pipeline = request.app.state.pipeline
    return pipeline.summarize_patient_history(
        patient_name=payload.patient_name,
        allergies=payload.allergies,
        medical_history=payload.medical_history,
        records=payload.records,
    )


@router.post("/explain-record", response_model=ExplainRecordResponse)
async def explain_record(payload: ExplainRecordRequest, request: Request):
    pipeline = request.app.state.pipeline
    return pipeline.explain_medical_record(
        diagnosis=payload.diagnosis,
        symptoms=payload.symptoms,
        prescriptions=payload.prescriptions,
        lab_reports=payload.lab_reports,
        notes=payload.notes,
        language=payload.language,
    )


@router.post("/analyze-sentiment", response_model=SentimentResponse)
async def analyze_sentiment(payload: SentimentRequest, request: Request):
    pipeline = request.app.state.pipeline
    return pipeline.analyze_sentiment(
        text=payload.text.strip(),
        rating=payload.rating,
        category=payload.category,
    )


@router.get("/documents")
async def list_documents(request: Request):
    pipeline = request.app.state.pipeline
    return {"documents": pipeline.store.list_documents()}


@router.post("/documents", status_code=201)
async def upload_document(request: Request, file: UploadFile = File(...)):
    pipeline = request.app.state.pipeline
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    try:
        doc = pipeline.ingest_bytes(file.filename or "document.txt", content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {"message": "Document indexed successfully", "document": doc}


@router.delete("/documents/{doc_id}")
async def delete_document(doc_id: str, request: Request):
    pipeline = request.app.state.pipeline
    removed = pipeline.store.delete_document(doc_id)
    if not removed:
        raise HTTPException(status_code=404, detail="Document not found")
    return {"message": "Document removed"}
