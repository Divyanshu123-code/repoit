"""Google Gemini Embedding Provider implementation (Hard Rule 4 & 7).

Calls Google Gemini REST API (`batchEmbedContents`) using httpx with
automatic secret scrubbing before external transmission.
"""

from __future__ import annotations

import logging
from collections.abc import Sequence
from typing import Any

import httpx

from app.ai.providers.base import EmbeddingProvider
from app.ai.redaction import redact_secrets

logger = logging.getLogger("repopilot.ai.providers.gemini_embedding")

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"


class GeminiEmbeddingProvider(EmbeddingProvider):
    """Generates vector embeddings via Google Gemini REST API."""

    def __init__(
        self,
        api_key: str,
        model_name: str = "text-embedding-004",
        dimension: int = 1536,
        timeout_seconds: float = 30.0,
        batch_size: int = 50,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        if not api_key:
            raise ValueError("Gemini API key must not be empty.")
        self._api_key = api_key
        self._model_name = model_name
        self._dimension = dimension
        self._timeout_seconds = timeout_seconds
        self._batch_size = max(1, batch_size)
        self._client = client

    @property
    def model_name(self) -> str:
        return self._model_name

    @property
    def dimension(self) -> int:
        return self._dimension

    async def _post_batch(
        self, client: httpx.AsyncClient, texts: list[str]
    ) -> list[list[float]]:
        url = f"{GEMINI_API_BASE}/{self._model_name}:batchEmbedContents"
        requests_payload: list[dict[str, Any]] = []
        for t in texts:
            req_item: dict[str, Any] = {
                "model": f"models/{self._model_name}",
                "content": {"parts": [{"text": t}]},
            }
            if self._dimension > 0:
                req_item["outputDimensionality"] = self._dimension
            requests_payload.append(req_item)

        response = await client.post(
            url,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": self._api_key,
            },
            json={"requests": requests_payload},
            timeout=self._timeout_seconds,
        )
        if response.status_code != 200:
            raise RuntimeError(
                f"Gemini Embedding API error ({response.status_code}): {response.text[:300]}"
            )
        data = response.json()
        embeddings_raw = data.get("embeddings", [])
        return [item.get("values", []) for item in embeddings_raw]

    async def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []

        sanitized = [redact_secrets(t) if t else "" for t in texts]
        all_vectors: list[list[float]] = []

        if self._client is not None:
            for i in range(0, len(sanitized), self._batch_size):
                batch = sanitized[i : i + self._batch_size]
                all_vectors.extend(await self._post_batch(self._client, batch))
            return all_vectors

        async with httpx.AsyncClient() as client:
            for i in range(0, len(sanitized), self._batch_size):
                batch = sanitized[i : i + self._batch_size]
                all_vectors.extend(await self._post_batch(client, batch))
        return all_vectors

    async def embed_query(self, text: str) -> list[float]:
        vectors = await self.embed_documents([text])
        return vectors[0] if vectors else [0.0] * self._dimension
