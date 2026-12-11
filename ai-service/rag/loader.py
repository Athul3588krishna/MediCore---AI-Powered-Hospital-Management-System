import io
from pathlib import Path
from pypdf import PdfReader


SUPPORTED_EXTENSIONS = {".pdf", ".txt", ".md"}


def extract_text_from_bytes(filename: str, content: bytes) -> str:
    """Extract readable plain text from PDF, TXT, or Markdown file bytes."""
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise ValueError(f"Unsupported file format '{ext}'. Allowed: .pdf, .txt, .md")

    if ext == ".pdf":
        reader = PdfReader(io.BytesIO(content))
        pages = []
        for idx, page in enumerate(reader.pages, start=1):
            page_text = (page.extract_text() or "").strip()
            if page_text:
                pages.append(f"[Page {idx}]\n{page_text}")
        return "\n\n".join(pages).strip()

    try:
        return content.decode("utf-8").strip()
    except UnicodeDecodeError:
        return content.decode("latin-1", errors="ignore").strip()


def load_file_text(file_path: Path) -> str:
    """Read and extract text from a document path on disk."""
    return extract_text_from_bytes(file_path.name, file_path.read_bytes())
