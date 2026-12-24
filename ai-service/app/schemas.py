from typing import Any
from pydantic import BaseModel, Field


class HistoryMessage(BaseModel):
    role: str = Field(default="user", max_length=20)
    text: str = Field(default="", max_length=2000)


class ChatRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=2000)
    history: list[HistoryMessage] = Field(default_factory=list, max_length=20)
    user_role: str = Field(default="patient", max_length=20)
    live_context: dict[str, Any] = Field(default_factory=dict)


class SourceCitation(BaseModel):
    source: str
    snippet: str
    score: float


class ChatResponse(BaseModel):
    answer: str
    sources: list[SourceCitation] = Field(default_factory=list)
    mode: str
    suggested_action: dict[str, Any] | None = None


class TriageRequest(BaseModel):
    symptoms: str = Field(..., min_length=2, max_length=1500)
    age: int | None = Field(default=None, ge=0, le=130)
    gender: str | None = Field(default=None, max_length=32)


class TriageResponse(BaseModel):
    recommended_departments: list[str]
    urgency: str
    advice: str
    disclaimer: str
    mode: str


class PatientSummaryRequest(BaseModel):
    patient_name: str = Field(default="Patient", max_length=120)
    allergies: list[str] = Field(default_factory=list, max_length=50)
    medical_history: list[str] = Field(default_factory=list, max_length=50)
    records: list[dict[str, Any]] = Field(default_factory=list, max_length=30)


class PatientSummaryResponse(BaseModel):
    summary: str
    allergy_alerts: list[str] = Field(default_factory=list)
    key_conditions: list[str] = Field(default_factory=list)
    recent_medications: list[str] = Field(default_factory=list)
    mode: str


class ExplainRecordRequest(BaseModel):
    diagnosis: str = Field(..., min_length=1, max_length=500)
    symptoms: list[str] = Field(default_factory=list, max_length=50)
    prescriptions: list[dict[str, Any]] = Field(default_factory=list, max_length=50)
    lab_reports: list[dict[str, Any]] = Field(default_factory=list, max_length=30)
    notes: str = Field(default="", max_length=4000)
    language: str = Field(default="english", max_length=20)


class ExplainRecordResponse(BaseModel):
    explanation: str
    medication_guide: list[str] = Field(default_factory=list)
    disclaimer: str
    mode: str


class SentimentRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    rating: int | None = Field(default=None, ge=1, le=5)
    category: str = Field(default="feedback", max_length=50)


class SentimentResponse(BaseModel):
    sentiment: str
    urgency: str
    tags: list[str] = Field(default_factory=list)
    suggested_action: str
    mode: str
