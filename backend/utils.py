from __future__ import annotations

import re
from io import BytesIO
from uuid import uuid4

from pypdf import PdfReader


MAX_CHUNKS = 300
MIN_CHARS_PER_CHUNK = 600
MAX_CHARS_PER_CHUNK = 1500


def extract_text_from_pdf(file_bytes: bytes) -> str:
    reader = PdfReader(BytesIO(file_bytes))
    pages = [(page.extract_text() or "").strip() for page in reader.pages]
    text = "\n".join(page for page in pages if page)
    cleaned = re.sub(r"\s+", " ", text).strip()
    if not cleaned:
        raise ValueError("The uploaded PDF does not contain extractable text.")
    return cleaned


def split_text_into_chunks(text: str) -> list[str]:
    sentences = re.split(r"(?<=[.!?])\s+", text)
    sentences = [sentence.strip() for sentence in sentences if sentence.strip()]
    if not sentences:
        raise ValueError("No usable text was found after parsing the PDF.")

    target_chunk_count = min(MAX_CHUNKS, max(1, (len(text) + 899) // 900))
    ideal_chars = max(1, len(text) // target_chunk_count)
    max_chars = max(MIN_CHARS_PER_CHUNK, min(MAX_CHARS_PER_CHUNK, ideal_chars))

    chunks: list[str] = []
    current: list[str] = []
    current_len = 0

    for sentence in sentences:
        sentence_len = len(sentence)
        should_flush = current and current_len + sentence_len > max_chars
        if should_flush:
            chunks.append(" ".join(current))
            current = [sentence]
            current_len = sentence_len
            continue

        current.append(sentence)
        current_len += sentence_len

    if current:
        chunks.append(" ".join(current))

    while len(chunks) > MAX_CHUNKS:
        merged: list[str] = []
        for index in range(0, len(chunks), 2):
            pair = chunks[index : index + 2]
            merged.append(" ".join(pair))
        chunks = merged

    return chunks


def point_payload(point_id: str, x: float, y: float, text: str) -> dict[str, float | str]:
    return {
        "id": point_id,
        "x": x,
        "y": y,
        "text": text,
    }


def query_id() -> str:
    return f"query-{uuid4().hex[:10]}"


def point_id() -> str:
    return f"pt-{uuid4().hex[:10]}"
