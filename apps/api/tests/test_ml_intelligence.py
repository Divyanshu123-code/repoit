"""Unit tests for ML intelligence, diagnostics builder, and chunk reranker (Hard Rule 5, 6)."""

import uuid

import pytest
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import sessionmaker

from app.ai.ml_intelligence import (
    build_ml_diagnostics_context,
    detect_mentioned_files,
    rerank_chunks_with_ml,
)
from app.core.db import Base
from app.graph.models import DependencyEdge
from app.indexing.models import SearchResultItem
from app.ml.models import MLPrediction
from app.static.models import StaticFinding


def test_detect_mentioned_files() -> None:
    available = [
        "backend/database.py",
        "backend/routers/bookings.py",
        "backend/services/slot_engine.py",
        "backend/config.py",
    ]

    # Test full path
    assert detect_mentioned_files("Explain backend/database.py", available) == [
        "backend/database.py"
    ]

    # Test filename without path
    assert detect_mentioned_files("What does bookings.py do?", available) == [
        "backend/routers/bookings.py"
    ]

    # Test base word
    assert detect_mentioned_files("Check the slot_engine logic", available) == [
        "backend/services/slot_engine.py"
    ]

    # Test no match
    assert detect_mentioned_files("Explain the frontend styling", available) == []


def test_rerank_chunks_with_ml() -> None:
    chunk1 = SearchResultItem(
        id=uuid.uuid4(),
        path="backend/low_risk.py",
        start_line=1,
        end_line=10,
        score=0.85,
        content="def ok(): pass",
    )
    chunk2 = SearchResultItem(
        id=uuid.uuid4(),
        path="backend/high_risk.py",
        start_line=1,
        end_line=20,
        score=0.80,
        content="def buggy(): pass",
    )

    risk_map = {
        "backend/low_risk.py": 0.10,
        "backend/high_risk.py": 0.90,
    }
    findings_map = {
        "backend/low_risk.py": 0,
        "backend/high_risk.py": 3,
    }

    # chunk2 has slightly lower base similarity (0.80 vs 0.85),
    # but high ML risk (0.90) and static bugs, so it should be reranked to 1st place!
    reranked = rerank_chunks_with_ml(
        chunks=[chunk1, chunk2],
        risk_map=risk_map,
        findings_count_map=findings_map,
        mentioned_files=["backend/high_risk.py"],
    )

    assert len(reranked) == 2
    assert reranked[0].path == "backend/high_risk.py"
    assert reranked[1].path == "backend/low_risk.py"


@pytest.mark.asyncio
async def test_build_ml_diagnostics_context() -> None:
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
        repo_id = uuid.uuid4()

        # Add ML prediction
        prediction = MLPrediction(
            repository_id=repo_id,
            file_path="backend/routers/bookings.py",
            risk_probability=0.769,
            risk_band="HIGH",
            model_version="v2.0.0",
            top_features=[{"feature": "cyclomatic_complexity", "value": 33, "importance": 0.42}],
        )
        session.add(prediction)

        # Add Static Finding
        finding = StaticFinding(
            repository_id=repo_id,
            file_path="backend/routers/bookings.py",
            rule="S104",
            category="security",
            severity="HIGH",
            message="Possible binding to all interfaces",
            line_start=14,
            line_end=14,
        )
        session.add(finding)

        # Add Dependency Edge
        edge = DependencyEdge(
            repository_id=repo_id,
            source_file="backend/main.py",
            target_module="backend/routers/bookings.py",
            is_internal=True,
        )
        session.add(edge)
        await session.commit()

        # Build diagnostics
        diagnostics = await build_ml_diagnostics_context(
            session=session,
            repository_id=repo_id,
            target_files=["backend/routers/bookings.py"],
        )

        assert "backend/routers/bookings.py" in diagnostics
        assert "76.9% risk" in diagnostics
        assert "HIGH band" in diagnostics
        assert "v2.0.0" in diagnostics
        assert "Statistical risk estimate from ML model" in diagnostics  # Hard Rule 6
        assert "S104" in diagnostics
        assert "backend/main.py" in diagnostics  # Blast radius
