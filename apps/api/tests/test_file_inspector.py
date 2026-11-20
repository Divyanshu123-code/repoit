"""Unit and API tests for file inspector endpoint."""

import uuid

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import sessionmaker

from app.core.db import Base, get_db_session
from app.indexing.models import ChunkStrategy, CodeChunkRecord
from app.main import app
from app.repos.models import Repository, RepositoryScan
from app.static.models import StaticFinding


@pytest.fixture
async def async_test_db() -> AsyncSession:
    """In-memory SQLite async test database with all models registered."""
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", echo=False)
    async with engine.begin() as conn:
        import app.auth.models
        import app.chat.models
        import app.graph.models
        import app.indexing.models
        import app.ml.models
        import app.repos.models
        import app.static.models
        import app.tests_gen.models  # noqa: F401

        await conn.run_sync(Base.metadata.create_all)

    session_factory = sessionmaker(  # type: ignore[call-overload]
        bind=engine, class_=AsyncSession, expire_on_commit=False
    )
    async with session_factory() as session:
        yield session


@pytest.mark.asyncio
async def test_file_detail_endpoint(async_test_db: AsyncSession) -> None:
    """Verify file detail endpoint returns code, explanations, findings, and fix recommendations."""
    repo_id = uuid.uuid4()
    repo = Repository(
        id=repo_id,
        source="github",
        url="https://github.com/test/repo",
        full_name="test/repo",
        default_branch="main",
        status="ready",
    )
    async_test_db.add(repo)

    scan = RepositoryScan(
        repository_id=repo_id,
        status="completed",
        current_stage="completed",
        file_count=2,
        total_lines=50,
        total_symbols=3,
        metrics_summary={
            "total_loc": 50,
            "total_sloc": 40,
            "avg_complexity": 2.0,
            "avg_maintainability_index": 85.0,
            "modules": [
                {
                    "path": "backend/routers/users.py",
                    "loc": 30,
                    "sloc": 25,
                    "complexity": 3,
                    "maintainability_index": 75.0,
                    "functions_count": 2,
                    "fan_in": 1,
                    "fan_out": 2,
                }
            ],
        },
    )
    async_test_db.add(scan)

    # Add code chunk
    chunk = CodeChunkRecord(
        repository_id=repo_id,
        file_path="backend/routers/users.py",
        start_line=1,
        end_line=15,
        content="async def get_user(user_id: str):\n    return {'user_id': user_id}",
        strategy=ChunkStrategy.SYMBOL_BASED,
        char_count=60,
        estimated_tokens=15,
        content_sha256="fake_sha",
    )
    async_test_db.add(chunk)

    # Add a static finding
    finding = StaticFinding(
        repository_id=repo_id,
        scan_id=scan.id,
        file_path="backend/routers/users.py",
        rule="S104",
        category="security",
        severity="error",
        message="Possible binding to all interfaces",
        line_start=5,
        line_end=5,
    )
    async_test_db.add(finding)
    await async_test_db.commit()

    async def override_get_db() -> AsyncSession:
        return async_test_db

    app.dependency_overrides[get_db_session] = override_get_db

    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            res = await client.get(
                f"/repositories/{repo_id}/file-detail?file_path=backend/routers/users.py"
            )
            assert res.status_code == 200
            data = res.json()
            assert data["file_path"] == "backend/routers/users.py"
            assert "async def get_user" in data["content"]
            assert "Routing Layer" in data["purpose_explanation"]
            assert len(data["findings"]) == 1
            assert data["findings"][0]["rule"] == "S104"
            assert len(data["fix_suggestions"]) >= 1
            assert "HOST" in data["fix_suggestions"][0]["recommended_code"]
    finally:
        app.dependency_overrides.pop(get_db_session, None)
