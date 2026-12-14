"""Tests for GeminiEmbeddingProvider, JS/TS import resolution, and repository deletion."""

from __future__ import annotations

import json
import uuid

import httpx
import pytest
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import sessionmaker

import app.auth.models
import app.main  # noqa: F401
from app.ai.providers.factory import get_embedding_provider
from app.ai.providers.gemini_embedding import GeminiEmbeddingProvider
from app.core.config import Settings
from app.core.db import Base
from app.graph.builder import resolve_import_to_file
from app.repos.models import Repository
from app.repos.service import delete_repository, get_repository_by_id


@pytest.mark.asyncio
async def test_gemini_embedding_provider_scrubs_secrets_and_parses_vectors() -> None:
    captured_bodies: list[dict[str, object]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        assert "key=" not in str(request.url)
        assert request.headers.get("x-goog-api-key") == "test-gemini-key"
        body = json.loads(request.content.decode("utf-8"))
        captured_bodies.append(body)
        return httpx.Response(
            200,
            json={
                "embeddings": [
                    {"values": [0.1, 0.2, 0.3, 0.4]},
                ]
            },
        )

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        provider = GeminiEmbeddingProvider(
            api_key="test-gemini-key",
            model_name="text-embedding-004",
            dimension=4,
            client=client,
        )
        vecs = await provider.embed_documents(["token = 'ghp_123456789012345678901234567890123456'"])

    assert len(vecs) == 1
    assert vecs[0] == [0.1, 0.2, 0.3, 0.4]
    sent_text = str(captured_bodies[0])
    assert "ghp_1234567890" not in sent_text


def test_factory_resolves_gemini_embedding_provider() -> None:
    settings = Settings(
        EMBEDDING_PROVIDER="gemini",
        GEMINI_API_KEY="fake-key-for-test",
        EMBEDDING_MODEL="text-embedding-004",
        EMBEDDING_DIMENSION=768,
    )
    provider = get_embedding_provider(settings=settings)
    assert isinstance(provider, GeminiEmbeddingProvider)
    assert provider.dimension == 768


def test_js_ts_relative_import_resolution() -> None:
    known = {"src/App.tsx", "src/components/CodeBlock.tsx", "src/utils/index.ts"}
    assert (
        resolve_import_to_file("src/App.tsx", "./components/CodeBlock", known)
        == "src/components/CodeBlock.tsx"
    )
    assert (
        resolve_import_to_file("src/components/CodeBlock.tsx", "../utils", known)
        == "src/utils/index.ts"
    )
    assert resolve_import_to_file("src/App.tsx", "react", known) is None


@pytest.mark.asyncio
async def test_delete_repository_removes_repo() -> None:
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = sessionmaker(  # type: ignore[call-overload]
        bind=engine, class_=AsyncSession, expire_on_commit=False
    )

    repo_id = uuid.uuid4()
    async with session_factory() as session:
        session.add(
            Repository(
                id=repo_id,
                source="upload",
                full_name="test/delete-me",
                status="ready",
            )
        )
        await session.commit()

        deleted = await delete_repository(session, repo_id)
        assert deleted is True

        found = await get_repository_by_id(session, repo_id)
        assert found is None

    await engine.dispose()
