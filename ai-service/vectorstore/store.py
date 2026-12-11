import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from embeddings.embedder import HybridTextEmbedder


class LocalVectorStore:
    """Persists document chunks on disk and serves thread-safe ranked similarity search."""

    def __init__(self, storage_dir: Path) -> None:
        self.storage_dir = Path(storage_dir)
        self.storage_dir.mkdir(parents=True, exist_ok=True)
        self.index_path = self.storage_dir / "index.json"
        self.documents: dict[str, dict] = {}
        self.chunks: list[dict] = []
        self.embedder = HybridTextEmbedder()
        self._lock = threading.RLock()
        self._load()

    def _load(self) -> None:
        with self._lock:
            if self.index_path.exists():
                try:
                    data = json.loads(self.index_path.read_text(encoding="utf-8"))
                    self.documents = data.get("documents", {})
                    self.chunks = data.get("chunks", [])
                except (json.JSONDecodeError, OSError):
                    self.documents = {}
                    self.chunks = []
            self._rebuild_index()

    def _save(self) -> None:
        payload = {"documents": self.documents, "chunks": self.chunks}
        self.index_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    def _rebuild_index(self) -> None:
        self.embedder.fit([c["text"] for c in self.chunks])

    def upsert_document(self, doc_id: str, filename: str, text_chunks: list[str], builtin: bool = False) -> dict:
        """Insert or replace a document's chunks and persist the updated store."""
        with self._lock:
            self.chunks = [c for c in self.chunks if c["doc_id"] != doc_id]

            for idx, text in enumerate(text_chunks):
                self.chunks.append(
                    {
                        "chunk_id": f"{doc_id}#{idx}",
                        "doc_id": doc_id,
                        "source": filename,
                        "text": text,
                    }
                )

            doc_meta = {
                "doc_id": doc_id,
                "filename": filename,
                "chunks": len(text_chunks),
                "builtin": builtin,
                "indexed_at": datetime.now(timezone.utc).isoformat(),
            }
            self.documents[doc_id] = doc_meta
            self._rebuild_index()
            self._save()
            return doc_meta

    def delete_document(self, doc_id: str) -> bool:
        """Remove a document and all of its chunks by doc_id."""
        with self._lock:
            if doc_id not in self.documents:
                return False
            del self.documents[doc_id]
            self.chunks = [c for c in self.chunks if c["doc_id"] != doc_id]
            self._rebuild_index()
            self._save()
            return True

    def list_documents(self) -> list[dict]:
        """Return metadata for all indexed documents."""
        with self._lock:
            return list(self.documents.values())

    def search(self, query: str, top_k: int = 4, min_score: float = 0.05) -> list[dict]:
        """Return the top_k most relevant chunks scoring above min_score."""
        with self._lock:
            if not self.chunks or not query.strip():
                return []

            scores = self.embedder.score_query(query)
            ranked_indices = sorted(range(len(scores)), key=lambda i: scores[i], reverse=True)

            results = []
            for idx in ranked_indices[:top_k]:
                score = float(scores[idx])
                if score < min_score:
                    continue
                chunk = self.chunks[idx]
                results.append(
                    {
                        "doc_id": chunk["doc_id"],
                        "source": chunk["source"],
                        "text": chunk["text"],
                        "score": round(score, 4),
                    }
                )
            return results
