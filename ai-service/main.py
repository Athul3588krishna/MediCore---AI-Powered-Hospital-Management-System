import os
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.routes import router as ai_router
from rag.pipeline import HospitalRAGPipeline

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def create_app(base_dir: Path | None = None) -> FastAPI:
    app = FastAPI(title="MediCore AI RAG Service", version="1.0.0")

    allowed_origins = [
        origin.strip()
        for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:5000").split(",")
        if origin.strip()
    ]

    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.state.pipeline = HospitalRAGPipeline(base_dir or BASE_DIR)

    @app.get("/health")
    async def health():
        pipeline = app.state.pipeline
        return {
            "status": "ok",
            "documents_indexed": len(pipeline.store.documents),
            "total_chunks": len(pipeline.store.chunks),
            "llm_mode": pipeline.llm_mode(),
            "retrieval_mode": pipeline.store.embedder.retrieval_mode,
        }

    app.include_router(ai_router)
    return app


app = create_app()
