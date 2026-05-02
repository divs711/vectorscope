from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import Any

import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

try:
    from .embedding import EmbeddingService
    from .index import VectorIndex
    from .reducer import ProjectionReducer
    from .utils import extract_text_from_pdf, point_id, point_payload, query_id, split_text_into_chunks
    from .websocket import ConnectionManager
except ImportError:
    from embedding import EmbeddingService
    from index import VectorIndex
    from reducer import ProjectionReducer
    from utils import extract_text_from_pdf, point_id, point_payload, query_id, split_text_into_chunks
    from websocket import ConnectionManager


@dataclass
class StoredPoint:
    id: str
    text: str
    embedding: np.ndarray
    x: float
    y: float


@dataclass
class DocumentState:
    points: list[StoredPoint] = field(default_factory=list)
    document_name: str | None = None
    document_token: str = "empty"
    upload_task: asyncio.Task[Any] | None = None
    query_tasks: set[asyncio.Task[Any]] = field(default_factory=set)


class QueryRequest(BaseModel):
    text: str = Field(min_length=2, max_length=2000)
    limit: int = Field(default=8, ge=1, le=20)


embedding_service = EmbeddingService()
vector_index = VectorIndex()
projection_reducer = ProjectionReducer()
ws_manager = ConnectionManager()
state = DocumentState()
state_lock = asyncio.Lock()


app = FastAPI(title="VectorScope API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _status_event(phase: str, message: str, **extra: Any) -> dict[str, Any]:
    payload = {"type": "status", "phase": phase, "message": message}
    payload.update(extra)
    return payload


async def _snapshot_points() -> list[dict[str, str | float]]:
    async with state_lock:
        return [point_payload(point.id, point.x, point.y, point.text) for point in state.points]


async def _cancel_upload_task() -> None:
    task: asyncio.Task[Any] | None = None
    async with state_lock:
        if state.upload_task and not state.upload_task.done():
            task = state.upload_task
            state.upload_task = None

    if task:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass


async def _replace_document(filename: str) -> str:
    await _cancel_upload_task()

    async with state_lock:
        state.points = []
        state.document_name = filename
        state.document_token = query_id()
        token = state.document_token
        projection_reducer.reset()
        vector_index.reset()

    await ws_manager.broadcast(_status_event("reset", "Document state cleared.", documentName=filename))
    await ws_manager.broadcast({"type": "points_reset", "points": []})
    return token


async def _set_upload_task(task: asyncio.Task[Any]) -> None:
    async with state_lock:
        state.upload_task = task


async def _clear_upload_task(task: asyncio.Task[Any]) -> None:
    async with state_lock:
        if state.upload_task is task:
            state.upload_task = None


async def _add_point(current_token: str, text: str, embedding: np.ndarray) -> dict[str, Any] | None:
    async with state_lock:
        if current_token != state.document_token:
            return None

        current_id = point_id()
        reducer_ready = projection_reducer.ready

    if reducer_ready:
        x, y = await projection_reducer.transform(embedding)
    else:
        x, y = projection_reducer.provisional_coordinate(embedding)

    async with state_lock:
        if current_token != state.document_token:
            return None
        point = StoredPoint(id=current_id, text=text, embedding=embedding, x=x, y=y)
        state.points.append(point)
        vector_index.add(current_id, embedding)
        return {"id": current_id, "x": x, "y": y, "text": text, "count": len(state.points)}


async def _refit_projection_if_ready(current_token: str) -> None:
    async with state_lock:
        if current_token != state.document_token or projection_reducer.ready:
            return
        if len(state.points) < projection_reducer.min_points_for_umap:
            return
        vectors = np.asarray([point.embedding for point in state.points], dtype="float32")
        point_ids = [point.id for point in state.points]
        texts = [point.text for point in state.points]

    coordinates = await projection_reducer.fit_transform(vectors)

    async with state_lock:
        if current_token != state.document_token:
            return
        for point, coord in zip(state.points, coordinates):
            point.x = float(coord[0])
            point.y = float(coord[1])

        payload = {
            "type": "points_reset",
            "points": [
                point_payload(point_id_value, float(coord[0]), float(coord[1]), text)
                for point_id_value, text, coord in zip(point_ids, texts, coordinates)
            ],
        }

    await ws_manager.broadcast(payload)


async def _process_upload(file_bytes: bytes, filename: str, current_token: str) -> None:
    try:
        await ws_manager.broadcast(_status_event("upload_started", "Parsing PDF and generating embeddings.", documentName=filename))
        text = await asyncio.to_thread(extract_text_from_pdf, file_bytes)
        chunks = await asyncio.to_thread(split_text_into_chunks, text)

        if not chunks:
            raise ValueError("No chunks were produced from the uploaded document.")

        total = len(chunks)
        for index, chunk in enumerate(chunks, start=1):
            embedding = await embedding_service.embed_text(chunk)
            point = await _add_point(current_token, chunk, embedding)
            if point is None:
                return

            await ws_manager.broadcast(
                {
                    "type": "embedding",
                    "id": point["id"],
                    "x": point["x"],
                    "y": point["y"],
                    "text": point["text"],
                    "index": index,
                    "total": total,
                }
            )

            if index == projection_reducer.min_points_for_umap:
                await _refit_projection_if_ready(current_token)

            await asyncio.sleep(0.02)

        await ws_manager.broadcast(
            _status_event("upload_complete", "Document indexing complete.", documentName=filename, total=total)
        )
    except asyncio.CancelledError:
        await ws_manager.broadcast(_status_event("upload_cancelled", "Upload processing was cancelled."))
        raise
    except Exception as exc:
        await ws_manager.broadcast(_status_event("error", str(exc)))
    finally:
        task = asyncio.current_task()
        if task:
            await _clear_upload_task(task)


async def _stream_query(request: QueryRequest, current_token: str) -> None:
    try:
        async with state_lock:
            if not state.points or current_token != state.document_token:
                return

        query_embedding = await embedding_service.embed_text(request.text)
        if projection_reducer.ready:
            x, y = await projection_reducer.transform(query_embedding)
        else:
            x, y = projection_reducer.provisional_coordinate(query_embedding)

        qid = query_id()
        await ws_manager.broadcast(
            {
                "type": "query",
                "id": qid,
                "x": x,
                "y": y,
                "text": request.text,
            }
        )
        await ws_manager.broadcast(_status_event("query_started", "Query search in progress.", limit=request.limit))

        if current_token != state.document_token:
            return
        results = await vector_index.search(query_embedding, request.limit)

        for result in results:
            if current_token != state.document_token:
                return
            await ws_manager.broadcast(
                {
                    "type": "neighbor",
                    "id": result["id"],
                    "score": result["score"],
                    "rank": result["rank"],
                }
            )
            await asyncio.sleep(0.08)

        await ws_manager.broadcast(_status_event("query_complete", "Query stream complete.", limit=request.limit))
    except Exception as exc:
        await ws_manager.broadcast(_status_event("error", str(exc)))
    finally:
        task = asyncio.current_task()
        if task:
            async with state_lock:
                state.query_tasks.discard(task)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/points")
async def get_points() -> dict[str, Any]:
    async with state_lock:
        points = [point_payload(point.id, point.x, point.y, point.text) for point in state.points]
        document_name = state.document_name
    return {"points": points, "documentName": document_name}


@app.post("/upload")
async def upload_document(file: UploadFile = File(...)) -> dict[str, Any]:
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF uploads are supported.")

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    current_token = await _replace_document(file.filename)
    task = asyncio.create_task(_process_upload(file_bytes, file.filename, current_token))
    await _set_upload_task(task)

    return {"status": "accepted", "documentName": file.filename}


@app.post("/query")
async def query_document(request: QueryRequest) -> dict[str, Any]:
    async with state_lock:
        if not state.points:
            raise HTTPException(status_code=400, detail="Upload a document before querying.")
        current_token = state.document_token

    task = asyncio.create_task(_stream_query(request, current_token))
    async with state_lock:
        state.query_tasks.add(task)

    return {"status": "accepted", "limit": request.limit}


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    await ws_manager.connect(websocket)
    try:
        await websocket.send_json({"type": "hello", "message": "VectorScope live stream connected."})
        points = await _snapshot_points()
        if points:
            await websocket.send_json({"type": "points_reset", "points": points})
        while True:
            await websocket.receive_text()
    except Exception:
        pass
    finally:
        await ws_manager.disconnect(websocket)
