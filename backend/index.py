from __future__ import annotations

import asyncio
import threading

import faiss
import numpy as np


class VectorIndex:
    def __init__(self) -> None:
        self._index: faiss.IndexFlatL2 | None = None
        self._ids: list[str] = []
        self._lock = threading.Lock()

    def reset(self) -> None:
        with self._lock:
            self._index = None
            self._ids = []

    def add(self, point_id: str, vector: np.ndarray) -> None:
        with self._lock:
            if self._index is None:
                self._index = faiss.IndexFlatL2(int(vector.shape[0]))

            self._index.add(np.expand_dims(vector, axis=0))
            self._ids.append(point_id)

    async def search(self, vector: np.ndarray, limit: int) -> list[dict[str, float | str | int]]:
        return await asyncio.to_thread(self._search_sync, vector, limit)

    def _search_sync(self, vector: np.ndarray, limit: int) -> list[dict[str, float | str | int]]:
        with self._lock:
            if self._index is None or not self._ids:
                return []

            k = min(limit, len(self._ids))
            distances, indices = self._index.search(np.expand_dims(vector, axis=0), k)
            ids_snapshot = list(self._ids)

        results: list[dict[str, float | str | int]] = []
        for rank, (distance, idx) in enumerate(zip(distances[0], indices[0]), start=1):
            if idx < 0 or idx >= len(ids_snapshot):
                continue

            similarity = float(1.0 / (1.0 + distance))
            results.append(
                {
                    "id": ids_snapshot[int(idx)],
                    "score": similarity,
                    "rank": rank,
                }
            )

        return results
