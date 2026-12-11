import math
import os
import re
from collections import Counter

try:
    from google import genai
except ImportError:  # pragma: no cover
    genai = None


TOKEN_RE = re.compile(r"[a-z0-9]+")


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
    """Computes hybrid TF-IDF cosine + lexical overlap, optionally blended with Gemini semantic embeddings."""

    def __init__(self) -> None:
        self._idf: dict[str, float] = {}
        self._doc_vectors: list[dict[str, float]] = []
        self._doc_norms: list[float] = []
        self._corpus_tokens: list[set[str]] = []
        self._dense_vectors: list[list[float]] = []
        self._semantic_enabled: bool = False

    def _semantic_requested(self) -> bool:
        api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
        flag = (os.getenv("ENABLE_SEMANTIC_EMBEDDINGS") or "").strip().lower() in {"1", "true", "yes"}
        return bool(api_key and flag and genai is not None)

    def _embed_texts_gemini(self, texts: list[str]) -> list[list[float]]:
        api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
        if not api_key or genai is None or not texts:
            return []
        model_name = os.getenv("GEMINI_EMBED_MODEL", "text-embedding-004")
        client = genai.Client(api_key=api_key)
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

    def fit(self, texts: list[str]) -> None:
        """Index a list of text chunks into TF-IDF sparse dictionaries and optional dense embeddings."""
        self._idf = {}
        self._doc_vectors = []
        self._doc_norms = []
        self._corpus_tokens = [_tokenize_set(t) for t in texts]
        self._dense_vectors = []
        self._semantic_enabled = False

        if not texts:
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
                dense = self._embed_texts_gemini(texts)
                if len(dense) == len(texts):
                    self._dense_vectors = dense
                    self._semantic_enabled = True
            except Exception:
                self._dense_vectors = []
                self._semantic_enabled = False

    def score_query(self, query: str) -> list[float]:
        """Return relevance scores in [0, 1] aligned to the indexed corpus."""
        if not self._corpus_tokens:
            return []

        q_unigrams = _tokenize_set(query)
        q_terms = _tokenize_with_bigrams(query)
        if not q_unigrams:
            return [0.0] * len(self._corpus_tokens)

        q_tf = Counter(q_terms)
        q_vec = {term: (count / len(q_terms)) * self._idf.get(term, 1.0) for term, count in q_tf.items() if term in self._idf}
        q_norm = math.sqrt(sum(v * v for v in q_vec.values()))

        query_dense: list[float] = []
        if self._semantic_enabled and self._dense_vectors:
            try:
                embedded = self._embed_texts_gemini([query])
                if embedded:
                    query_dense = embedded[0]
            except Exception:
                query_dense = []

        scores: list[float] = []
        for idx, doc_tokens in enumerate(self._corpus_tokens):
            overlap = len(q_unigrams & doc_tokens) / len(q_unigrams)
            doc_norm = self._doc_norms[idx]
            if q_norm > 0 and doc_norm > 0:
                doc_vec = self._doc_vectors[idx]
                dot = sum(val * doc_vec.get(term, 0.0) for term, val in q_vec.items())
                cosine = dot / (q_norm * doc_norm)
            else:
                cosine = 0.0

            lexical_score = 0.7 * cosine + 0.3 * overlap
            if query_dense and idx < len(self._dense_vectors):
                semantic_score = _cosine_dense(query_dense, self._dense_vectors[idx])
                scores.append(0.55 * semantic_score + 0.45 * lexical_score)
            else:
                scores.append(lexical_score)

        return scores
