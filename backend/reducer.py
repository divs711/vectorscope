from __future__ import annotations

import asyncio
import threading

import numpy as np
from umap import UMAP


class ProjectionReducer:
    def __init__(self, min_points_for_umap: int = 12) -> None:
        self.min_points_for_umap = min_points_for_umap
        self._umap_model: UMAP | None = None
        self._projection_matrix: np.ndarray | None = None
        self._lock = threading.Lock()

    @property
    def ready(self) -> bool:
        return self._umap_model is not None

    def reset(self) -> None:
        with self._lock:
            self._umap_model = None
            self._projection_matrix = None

    def provisional_coordinate(self, vector: np.ndarray) -> tuple[float, float]:
        with self._lock:
            if self._projection_matrix is None or self._projection_matrix.shape[0] != vector.shape[0]:
                rng = np.random.default_rng(42)
                self._projection_matrix = rng.normal(0, 1, size=(int(vector.shape[0]), 2)).astype("float32")
            projection_matrix = self._projection_matrix

        projected = vector @ projection_matrix
        norm = np.linalg.norm(projected)
        if norm > 0:
            projected = projected / norm

        return float(projected[0]), float(projected[1])

    async def fit_transform(self, vectors: np.ndarray) -> np.ndarray:
        return await asyncio.to_thread(self._fit_transform_sync, vectors)

    def _fit_transform_sync(self, vectors: np.ndarray) -> np.ndarray:
        if len(vectors) < self.min_points_for_umap:
            coords = [self.provisional_coordinate(vector) for vector in vectors]
            return np.asarray(coords, dtype="float32")

        n_neighbors = max(3, min(15, len(vectors) - 1))
        model = UMAP(
            n_components=2,
            n_neighbors=n_neighbors,
            min_dist=0.15,
            metric="cosine",
            random_state=42,
            transform_seed=42,
        )
        transformed = model.fit_transform(vectors)
        with self._lock:
            self._umap_model = model
        return transformed.astype("float32")

    async def transform(self, vector: np.ndarray) -> tuple[float, float]:
        return await asyncio.to_thread(self._transform_sync, vector)

    def _transform_sync(self, vector: np.ndarray) -> tuple[float, float]:
        with self._lock:
            model = self._umap_model

        if model is None:
            return self.provisional_coordinate(vector)

        transformed = model.transform(np.expand_dims(vector, axis=0))[0]
        return float(transformed[0]), float(transformed[1])
