from typing import Any
from pydantic import BaseModel, Field


class HistoryMessage(BaseModel):
    role: str = "user"
    text: str = ""


class ChatRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=2000)
    history: list[HistoryMessage] = Field(default_factory=list)
    user_role: str = "patient"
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
    age: int | None = None
    gender: str | None = None


class TriageResponse(BaseModel):
    recommended_departments: list[str]
    urgency: str
    advice: str
    disclaimer: str
    mode: str


class PatientSummaryRequest(BaseModel):
    patient_name: str = "Patient"
    allergies: list[str] = Field(default_factory=list)
    medical_history: list[str] = Field(default_factory=list)
    records: list[dict[str, Any]] = Field(default_factory=list)


class PatientSummaryResponse(BaseModel):
    summary: str
    allergy_alerts: list[str] = Field(default_factory=list)
    key_conditions: list[str] = Field(default_factory=list)
    recent_medications: list[str] = Field(default_factory=list)
    mode: str


class ExplainRecordRequest(BaseModel):
    diagnosis: str = Field(..., min_length=1)
    symptoms: list[str] = Field(default_factory=list)
    prescriptions: list[dict[str, Any]] = Field(default_factory=list)
    lab_reports: list[dict[str, Any]] = Field(default_factory=list)
    notes: str = ""
    language: str = "english"


class ExplainRecordResponse(BaseModel):
    explanation: str
    medication_guide: list[str] = Field(default_factory=list)
    disclaimer: str
    mode: str


class SentimentRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    rating: int | None = None
    category: str = "feedback"


class SentimentResponse(BaseModel):
    sentiment: str
    urgency: str
    tags: list[str] = Field(default_factory=list)
    suggested_action: str
    mode: str
