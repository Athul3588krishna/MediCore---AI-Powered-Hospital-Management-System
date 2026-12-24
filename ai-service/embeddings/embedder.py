import hashlib
import logging
import math
import os
import re
import threading
from collections import Counter

try:
    from google import genai
except ImportError:  # pragma: no cover
    genai = None

logger = logging.getLogger(__name__)
TOKEN_RE = re.compile(r"[a-z0-9]+")


def hash_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:24]


def _tokenize_with_bigrams(text: str) -> list[str]:
    unigrams = TOKEN_RE.findall(text.lower())
    bigrams = [f"{unigrams[i]}_{unigrams[i + 1]}" for i in range(len(unigrams) - 1)]
    return unigrams + bigrams


def _tokenize_set(text: str) -> set[str]:
    return set(TOKEN_RE.findall(text.lower()))


def _cosine_dense(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return max(0.0, min(1.0, dot / (norm_a * norm_b)))


class HybridTextEmbedder:
    """Computes hybrid TF-IDF cosine + lexical overlap, optionally blended with cached Gemini semantic embeddings."""

    def __init__(self) -> None:
        self._idf: dict[str, float] = {}
        self._doc_vectors: list[dict[str, float]] = []
        self._doc_norms: list[float] = []
        self._corpus_tokens: list[set[str]] = []
        self._dense_vectors: list[list[float]] = []
        self._dense_cache: dict[str, list[float]] = {}
        self._semantic_enabled: bool = False
        self._client = None
        self._client_key: str | None = None
        self._client_lock = threading.Lock()

    def _semantic_requested(self) -> bool:
        api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
        flag = (os.getenv("ENABLE_SEMANTIC_EMBEDDINGS") or "").strip().lower() in {"1", "true", "yes"}
        return bool(api_key and flag and genai is not None)

    def _get_client(self):
        api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
        if not api_key or genai is None:
            return None
        with self._client_lock:
            if self._client is None or self._client_key != api_key:
                self._client = genai.Client(api_key=api_key)
                self._client_key = api_key
            return self._client

    def _embed_texts_gemini(self, texts: list[str]) -> list[list[float]]:
        client = self._get_client()
        if client is None or not texts:
            return []
        # Default configurable via env; consider gemini-embedding-001 on newer Gemini API tiers
        model_name = os.getenv("GEMINI_EMBED_MODEL", "text-embedding-004")
        vectors: list[list[float]] = []
        for text in texts:
            res = client.models.embed_content(model=model_name, contents=text[:4000])
            embeddings = getattr(res, "embeddings", None) or []
            if not embeddings or not getattr(embeddings[0], "values", None):
                return []
            vectors.append(list(embeddings[0].values))
        return vectors

    @property
    def retrieval_mode(self) -> str:
        return "hybrid_semantic" if self._semantic_enabled else "hybrid_tfidf"

    def load_dense_cache(self, cache: dict[str, list[float]]) -> None:
        if isinstance(cache, dict):
            self._dense_cache = {str(k): list(v) for k, v in cache.items() if isinstance(v, list) and v}

    def export_dense_cache(self) -> dict[str, list[float]]:
        return dict(self._dense_cache)

    def fit(self, texts: list[str]) -> None:
        """Index a list of text chunks into TF-IDF sparse dictionaries and reuse cached dense embeddings."""
        self._idf = {}
        self._doc_vectors = []
        self._doc_norms = []
        self._corpus_tokens = [_tokenize_set(t) for t in texts]
        self._dense_vectors = []
        self._semantic_enabled = False

        if not texts:
            self._dense_cache = {}
            return

        doc_terms = [_tokenize_with_bigrams(t) for t in texts]
        n_docs = len(texts)
        df: Counter[str] = Counter()
        for terms in doc_terms:
            df.update(set(terms))

        self._idf = {
            term: math.log((1 + n_docs) / (1 + freq)) + 1.0
            for term, freq in df.items()
        }

        for terms in doc_terms:
            if not terms:
                self._doc_vectors.append({})
                self._doc_norms.append(0.0)
                continue
            tf = Counter(terms)
            vec = {term: (count / len(terms)) * self._idf.get(term, 1.0) for term, count in tf.items()}
            norm = math.sqrt(sum(v * v for v in vec.values()))
            self._doc_vectors.append(vec)
            self._doc_norms.append(norm)

        if self._semantic_requested():
            try:
                hashes = [hash_text(t) for t in texts]
                missing_texts: list[str] = []
                missing_hashes: list[str] = []
                for h, t in zip(hashes, texts):
                    if h not in self._dense_cache and h not in missing_hashes:
                        missing_hashes.append(h)
                        missing_texts.append(t)

                if missing_texts:
                    embedded = self._embed_texts_gemini(missing_texts)
                    if len(embedded) == len(missing_texts):
                        for h, vec in zip(missing_hashes, embedded):
                            self._dense_cache[h] = vec

                # Prune stale cache entries not in active corpus
                active = set(hashes)
                self._dense_cache = {k: v for k, v in self._dense_cache.items() if k in active}

                dense = [self._dense_cache[h] for h in hashes if h in self._dense_cache]
                if len(dense) == len(texts):
                    self._dense_vectors = dense
                    self._semantic_enabled = True
            except Exception as exc:
                logger.warning("Semantic embedding indexing failed; falling back to TF-IDF: %s", exc)
                self._dense_vectors = []
                self._semantic_enabled = False

    def snapshot(self) -> dict:
        """Create an immutable snapshot of index state so scoring can run without holding the store lock."""
        return {
            "idf": dict(self._idf),
            "doc_vectors": list(self._doc_vectors),
            "doc_norms": list(self._doc_norms),
            "corpus_tokens": list(self._corpus_tokens),
            "dense_vectors": list(self._dense_vectors),
            "semantic_enabled": self._semantic_enabled,
        }

    def embed_query_if_enabled(self, query: str, semantic_enabled: bool) -> list[float]:
        if not semantic_enabled:
            return []
        try:
            embedded = self._embed_texts_gemini([query])
            return embedded[0] if embedded else []
        except Exception as exc:
            logger.warning("Query semantic embedding failed; using lexical scoring: %s", exc)
            return []

    @staticmethod
    def score_from_snapshot(snapshot: dict, query: str, query_dense: list[float] | None = None) -> list[float]:
        corpus_tokens = snapshot["corpus_tokens"]
        if not corpus_tokens:
            return []

        q_unigrams = _tokenize_set(query)
        q_terms = _tokenize_with_bigrams(query)
        if not q_unigrams:
            return [0.0] * len(corpus_tokens)

        idf = snapshot["idf"]
        doc_vectors = snapshot["doc_vectors"]
        doc_norms = snapshot["doc_norms"]
        dense_vectors = snapshot["dense_vectors"]

        q_tf = Counter(q_terms)
        q_vec = {term: (count / len(q_terms)) * idf.get(term, 1.0) for term, count in q_tf.items() if term in idf}
        q_norm = math.sqrt(sum(v * v for v in q_vec.values()))

        scores: list[float] = []
        for idx, doc_tokens in enumerate(corpus_tokens):
            overlap = len(q_unigrams & doc_tokens) / len(q_unigrams)
            doc_norm = doc_norms[idx]
            if q_norm > 0 and doc_norm > 0:
                doc_vec = doc_vectors[idx]
                dot = sum(val * doc_vec.get(term, 0.0) for term, val in q_vec.items())
                cosine = dot / (q_norm * doc_norm)
            else:
                cosine = 0.0

            lexical_score = 0.7 * cosine + 0.3 * overlap
            if query_dense and idx < len(dense_vectors):
                semantic_score = _cosine_dense(query_dense, dense_vectors[idx])
                scores.append(0.55 * semantic_score + 0.45 * lexical_score)
            else:
                scores.append(lexical_score)

        return scores

    def score_query(self, query: str) -> list[float]:
        snap = self.snapshot()
        query_dense = self.embed_query_if_enabled(query, snap["semantic_enabled"])
        return self.score_from_snapshot(snap, query, query_dense)
