import hmac
import logging
import os
from pathlib import Path
from fastapi import APIRouter, Depends, File, Header, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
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

logger = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = {".pdf", ".txt", ".md"}
_WARNED_NO_SECRET = False


def _max_upload_bytes() -> int:
    try:
        return max(1024, int(os.getenv("MAX_UPLOAD_BYTES", str(10 * 1024 * 1024))))
    except ValueError:
        return 10 * 1024 * 1024


def _validate_upload_bytes(filename: str, content: bytes) -> None:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"Unsupported file format '{ext}'. Allowed: .pdf, .txt, .md")
    if ext == ".pdf" and not content.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="Uploaded PDF file has an invalid signature header.")
    if ext in {".txt", ".md"} and b"\x00" in content[:4096]:
        raise HTTPException(status_code=400, detail="Uploaded text file contains binary data.")


def verify_internal_secret(x_internal_secret: str | None = Header(default=None)):
    global _WARNED_NO_SECRET
    expected = (os.getenv("AI_INTERNAL_SECRET") or "").strip()
    require_secret = (os.getenv("AI_REQUIRE_SECRET") or "").strip().lower() in {"1", "true", "yes"}
    is_prod = (os.getenv("ENVIRONMENT") or "").strip().lower() == "production"

    if not expected:
        if require_secret or is_prod:
            raise HTTPException(
                status_code=503,
                detail="AI_INTERNAL_SECRET must be configured in production mode.",
            )
        if not _WARNED_NO_SECRET:
            logger.warning("AI_INTERNAL_SECRET is not set; internal AI routes are unauthenticated (dev/test mode).")
            _WARNED_NO_SECRET = True
        return

    if not x_internal_secret or not hmac.compare_digest(x_internal_secret, expected):
        raise HTTPException(status_code=401, detail="Unauthorized internal AI request")


router = APIRouter(prefix="/api/ai", tags=["AI Assistant"], dependencies=[Depends(verify_internal_secret)])


@router.post("/chat", response_model=ChatResponse)
def chat(payload: ChatRequest, request: Request):
    pipeline = request.app.state.pipeline
    history = [item.model_dump() for item in payload.history]
    return pipeline.answer_question(
        question=payload.question.strip(),
        history=history,
        user_role=payload.user_role,
        live_context=payload.live_context,
    )


@router.post("/triage", response_model=TriageResponse)
def triage(payload: TriageRequest, request: Request):
    pipeline = request.app.state.pipeline
    return pipeline.triage_symptoms(
        symptoms=payload.symptoms.strip(),
        age=payload.age,
        gender=payload.gender,
    )


@router.post("/summarize-patient", response_model=PatientSummaryResponse)
def summarize_patient(payload: PatientSummaryRequest, request: Request):
    pipeline = request.app.state.pipeline
    return pipeline.summarize_patient_history(
        patient_name=payload.patient_name,
        allergies=payload.allergies,
        medical_history=payload.medical_history,
        records=payload.records,
    )


@router.post("/explain-record", response_model=ExplainRecordResponse)
def explain_record(payload: ExplainRecordRequest, request: Request):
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
def analyze_sentiment(payload: SentimentRequest, request: Request):
    pipeline = request.app.state.pipeline
    return pipeline.analyze_sentiment(
        text=payload.text.strip(),
        rating=payload.rating,
        category=payload.category,
    )


@router.get("/documents")
def list_documents(request: Request):
    pipeline = request.app.state.pipeline
    return {"documents": pipeline.store.list_documents()}


@router.post("/documents", status_code=201)
async def upload_document(request: Request, file: UploadFile = File(...)):
    pipeline = request.app.state.pipeline
    max_bytes = _max_upload_bytes()
    chunks: list[bytes] = []
    total = 0

    while True:
        piece = await file.read(1024 * 1024)
        if not piece:
            break
        total += len(piece)
        if total > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"Uploaded file exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
            )
        chunks.append(piece)

    content = b"".join(chunks)
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    filename = file.filename or "document.txt"
    _validate_upload_bytes(filename, content)

    try:
        doc = await run_in_threadpool(pipeline.ingest_bytes, filename, content)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return {"message": "Document indexed successfully", "document": doc}


@router.delete("/documents/{doc_id}")
def delete_document(doc_id: str, request: Request):
    pipeline = request.app.state.pipeline
    removed = pipeline.store.delete_document(doc_id)
    if not removed:
        raise HTTPException(status_code=404, detail="Document not found")
    return {"message": "Document removed"}
