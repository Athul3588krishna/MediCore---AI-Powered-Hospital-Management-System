import json
import os
import tempfile
import threading
from datetime import datetime, timezone
from pathlib import Path
from embeddings.embedder import HybridTextEmbedder


class LocalVectorStore:
    """Persists document chunks and cached embeddings atomically on disk with lock-minimized search."""

    def __init__(self, storage_dir: Path) -> None:
        self.storage_dir = Path(storage_dir)
        self.storage_dir.mkdir(parents=True, exist_ok=True)
        self.index_path = self.storage_dir / "index.json"
        self.embeddings_path = self.storage_dir / "embeddings.json"
        self.documents: dict[str, dict] = {}
        self.chunks: list[dict] = []
        self.embedder = HybridTextEmbedder()
        self._lock = threading.RLock()
        self._load()

    @staticmethod
    def _write_json_atomic(path: Path, payload: dict) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp_name = tempfile.mkstemp(dir=str(path.parent), suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as tmp_file:
                json.dump(payload, tmp_file, indent=2)
                tmp_file.flush()
                os.fsync(tmp_file.fileno())
            os.replace(tmp_name, path)
        except Exception:
            if os.path.exists(tmp_name):
                os.unlink(tmp_name)
            raise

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
            if self.embeddings_path.exists():
                try:
                    cache = json.loads(self.embeddings_path.read_text(encoding="utf-8"))
                    self.embedder.load_dense_cache(cache)
                except (json.JSONDecodeError, OSError):
                    pass
            self._rebuild_index()

    def _save(self) -> None:
        payload = {"documents": self.documents, "chunks": self.chunks}
        self._write_json_atomic(self.index_path, payload)
        cache = self.embedder.export_dense_cache()
        if cache:
            self._write_json_atomic(self.embeddings_path, cache)
        elif self.embeddings_path.exists():
            try:
                self.embeddings_path.unlink()
            except OSError:
                pass

    def _rebuild_index(self) -> None:
        self.embedder.fit([c["text"] for c in self.chunks])

    def find_by_content_hash(self, content_hash: str) -> dict | None:
        if not content_hash:
            return None
        with self._lock:
            for meta in self.documents.values():
                if meta.get("content_hash") == content_hash:
                    return dict(meta)
        return None

    def upsert_document(
        self,
        doc_id: str,
        filename: str,
        text_chunks: list[str],
        builtin: bool = False,
        content_hash: str | None = None,
    ) -> dict:
        """Insert or replace a document's chunks and persist the updated store atomically."""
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
                "content_hash": content_hash,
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
        """Return the top_k most relevant chunks scoring above min_score without blocking on network I/O."""
        if not query.strip():
            return []

        with self._lock:
            if not self.chunks:
                return []
            chunks_snapshot = list(self.chunks)
            embedder_snapshot = self.embedder.snapshot()

        # Perform outbound semantic query embedding outside the store lock
        query_dense = self.embedder.embed_query_if_enabled(query, embedder_snapshot["semantic_enabled"])
        scores = self.embedder.score_from_snapshot(embedder_snapshot, query, query_dense)
        ranked_indices = sorted(range(len(scores)), key=lambda i: scores[i], reverse=True)

        results = []
        for idx in ranked_indices[:top_k]:
            score = float(scores[idx])
            if score < min_score:
                continue
            chunk = chunks_snapshot[idx]
            results.append(
                {
                    "doc_id": chunk["doc_id"],
                    "source": chunk["source"],
                    "text": chunk["text"],
                    "score": round(score, 4),
                }
            )
        return results
