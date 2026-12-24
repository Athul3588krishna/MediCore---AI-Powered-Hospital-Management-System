import io
import shutil
from pathlib import Path
from fastapi.testclient import TestClient
from fpdf import FPDF
from main import create_app


DOCS_SRC = Path(__file__).resolve().parent.parent / "documents"


def _make_test_client(tmp_path: Path) -> TestClient:
    docs_dst = tmp_path / "documents"
    shutil.copytree(DOCS_SRC, docs_dst)
    app = create_app(tmp_path)
    return TestClient(app)


def test_health_and_builtin_documents(tmp_path: Path):
    client = _make_test_client(tmp_path)
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["documents_indexed"] >= 3
    assert body["total_chunks"] >= 3
    assert body["retrieval_mode"] in {"hybrid_tfidf", "hybrid_semantic"}

    docs_res = client.get("/api/ai/documents")
    assert docs_res.status_code == 200
    filenames = {d["filename"] for d in docs_res.json()["documents"]}
    assert "hospital_overview_and_timings.md" in filenames


def test_chat_retrieves_hospital_timings_and_live_context(tmp_path: Path):
    client = _make_test_client(tmp_path)

    res = client.post("/api/ai/chat", json={"question": "What are the OPD timings?", "user_role": "patient"})
    assert res.status_code == 200
    body = res.json()
    assert "8:00 AM" in body["answer"]
    assert any(s["source"] == "hospital_overview_and_timings.md" for s in body["sources"])

    # Follow-up short query + live_context
    res_live = client.post(
        "/api/ai/chat",
        json={
            "question": "Which doctors are available?",
            "history": [{"role": "user", "text": "Tell me about Cardiology"}],
            "live_context": {
                "available_doctors": [{"name": "Dr. Ananya Nair", "specialization": "Cardiology", "consultationFee": 800}]
            },
        },
    )
    assert res_live.status_code == 200
    live_body = res_live.json()
    assert "Dr. Ananya Nair" in live_body["answer"]
    assert live_body["suggested_action"]["type"] == "book_appointment"

    res2 = client.post("/api/ai/chat", json={"question": "What documents are needed for inpatient admission?"})
    assert res2.status_code == 200
    body2 = res2.json()
    assert "photo ID" in body2["answer"] or "admission" in body2["answer"].lower()
    assert any(s["source"] == "admissions_and_billing_policy.md" for s in body2["sources"])


def test_upload_pdf_and_txt_and_delete(tmp_path: Path):
    client = _make_test_client(tmp_path)

    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", size=12)
    pdf.cell(0, 10, text="MediCore Dialysis Wing opens at 6:30 AM daily on Floor 3.")
    pdf_bytes = bytes(pdf.output())

    upload_res = client.post(
        "/api/ai/documents",
        files={"file": ("dialysis_guide.pdf", io.BytesIO(pdf_bytes), "application/pdf")},
    )
    assert upload_res.status_code == 201
    doc = upload_res.json()["document"]
    assert doc["filename"] == "dialysis_guide.pdf"
    assert doc["chunks"] >= 1

    chat_res = client.post("/api/ai/chat", json={"question": "When does the Dialysis Wing open?"})
    assert chat_res.status_code == 200
    assert "6:30 AM" in chat_res.json()["answer"]
    assert any(s["source"] == "dialysis_guide.pdf" for s in chat_res.json()["sources"])

    del_res = client.delete(f"/api/ai/documents/{doc['doc_id']}")
    assert del_res.status_code == 200

    bad_res = client.post(
        "/api/ai/documents",
        files={"file": ("malware.exe", io.BytesIO(b"binary"), "application/octet-stream")},
    )
    assert bad_res.status_code == 400


def test_triage_clinical_summary_record_explainer_and_sentiment(tmp_path: Path, monkeypatch):
    client = _make_test_client(tmp_path)

    # Triage emergency & routine
    triage_em = client.post("/api/ai/triage", json={"symptoms": "severe chest pain and difficulty breathing"})
    assert triage_em.status_code == 200
    assert triage_em.json()["urgency"] == "emergency"
    assert "Cardiology" in triage_em.json()["recommended_departments"]

    triage_ortho = client.post("/api/ai/triage", json={"symptoms": "persistent knee joint pain"})
    assert triage_ortho.status_code == 200
    assert "Orthopedics" in triage_ortho.json()["recommended_departments"]

    # Doctor patient summary
    sum_res = client.post(
        "/api/ai/summarize-patient",
        json={
            "patient_name": "Rahul",
            "allergies": ["Penicillin"],
            "medical_history": ["Hypertension"],
            "records": [{"diagnosis": "Essential Hypertension", "symptoms": ["Headache"], "prescriptions": [{"medication": "Amlodipine", "dosage": "5mg"}]}],
        },
    )
    assert sum_res.status_code == 200
    assert "Penicillin" in sum_res.json()["summary"]
    assert "Penicillin" in sum_res.json()["allergy_alerts"]

    # Patient-friendly record explanation in English & Manglish
    exp_ml = client.post(
        "/api/ai/explain-record",
        json={
            "diagnosis": "Viral Fever",
            "symptoms": ["Fever"],
            "prescriptions": [{"medication": "Paracetamol", "dosage": "500mg", "frequency": "Twice daily", "duration": "3 days"}],
            "language": "malayalam",
        },
    )
    assert exp_ml.status_code == 200
    assert "Viral Fever" in exp_ml.json()["explanation"]
    assert "Marunnukal" in exp_ml.json()["explanation"]

    # Sentiment analysis for CRM escalation
    sent_neg = client.post(
        "/api/ai/analyze-sentiment",
        json={"text": "Worst waiting delay and overcharged on my bill, urgent fix needed!", "rating": 1, "category": "billing"},
    )
    assert sent_neg.status_code == 200
    assert sent_neg.json()["sentiment"] == "negative"
    assert sent_neg.json()["urgency"] == "high"
    assert "billing" in sent_neg.json()["tags"]

    # Internal secret verification when configured
    monkeypatch.setenv("AI_INTERNAL_SECRET", "topsecret-internal")
    unauth = client.post("/api/ai/triage", json={"symptoms": "fever"})
    assert unauth.status_code == 401
    auth_ok = client.post("/api/ai/triage", json={"symptoms": "fever"}, headers={"X-Internal-Secret": "topsecret-internal"})
    assert auth_ok.status_code == 200


def test_word_boundary_triage_magic_bytes_dedup_and_prod_secret(tmp_path: Path, monkeypatch):
    client = _make_test_client(tmp_path)

    # "ear" inside "heart" must NOT trigger ENT
    heart_res = client.post("/api/ai/triage", json={"symptoms": "mild heart pain"})
    assert heart_res.status_code == 200
    depts = heart_res.json()["recommended_departments"]
    assert "Cardiology" in depts
    assert "ENT" not in depts

    # Disguised non-PDF file rejected by magic-byte inspection
    fake_pdf = client.post(
        "/api/ai/documents",
        files={"file": ("fake.pdf", io.BytesIO(b"<html>not a pdf</html>"), "application/pdf")},
    )
    assert fake_pdf.status_code == 400

    # Duplicate uploads return the existing document record instead of polluting chunks
    txt_bytes = b"MediCore Eye Care Clinic operates Monday to Saturday from 9 AM to 5 PM."
    up1 = client.post("/api/ai/documents", files={"file": ("eye_care.txt", io.BytesIO(txt_bytes), "text/plain")})
    up2 = client.post("/api/ai/documents", files={"file": ("eye_care_copy.txt", io.BytesIO(txt_bytes), "text/plain")})
    assert up1.status_code == 201
    assert up2.status_code == 201
    assert up1.json()["document"]["doc_id"] == up2.json()["document"]["doc_id"]

    # Oversized upload rejected with 413
    monkeypatch.setenv("MAX_UPLOAD_BYTES", "2048")
    big_res = client.post(
        "/api/ai/documents",
        files={"file": ("big.txt", io.BytesIO(b"A" * 4096), "text/plain")},
    )
    assert big_res.status_code == 413

    # Production mode fails closed when AI_INTERNAL_SECRET is missing
    monkeypatch.delenv("AI_INTERNAL_SECRET", raising=False)
    monkeypatch.setenv("ENVIRONMENT", "production")
    prod_res = client.post("/api/ai/triage", json={"symptoms": "fever"})
    assert prod_res.status_code == 503
