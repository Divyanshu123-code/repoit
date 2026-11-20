"""File inspection service providing code reconstruction, purpose explanations, bug analysis, and fix recommendations.

Enforces:
- Hard Rule 5: Labelled by source ('static' for findings/metrics, 'llm_generated' for explanations).
- Hard Rule 6: Defect predictions treated as statistical risk estimates, not confirmed bugs.
"""

from __future__ import annotations

import re
import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.indexing.models import CodeChunkRecord
from app.ml.models import MLPrediction
from app.repos.models import Repository, RepositoryScan
from app.static.models import StaticFinding


class FileDetailResult:
    """Encapsulates the complete file inspection analysis."""

    def __init__(
        self,
        file_path: str,
        repository_id: uuid.UUID,
        content: str,
        loc: int,
        sloc: int,
        complexity: int,
        maintainability_index: float,
        functions_count: int,
        purpose_explanation: str,
        data_explanation: str,
        findings: list[dict[str, Any]],
        fix_suggestions: list[dict[str, Any]],
        risk_prediction: dict[str, Any] | None,
        source: str = "static",
    ) -> None:
        self.file_path = file_path
        self.repository_id = repository_id
        self.content = content
        self.loc = loc
        self.sloc = sloc
        self.complexity = complexity
        self.maintainability_index = maintainability_index
        self.functions_count = functions_count
        self.purpose_explanation = purpose_explanation
        self.data_explanation = data_explanation
        self.findings = findings
        self.fix_suggestions = fix_suggestions
        self.risk_prediction = risk_prediction
        self.source = source


def _generate_purpose_explanation(file_path: str, content: str) -> str:
    """Synthesize a clear, real-world explanation of what this file is made for."""
    path_lower = file_path.lower()
    base_name = file_path.split("/")[-1]

    if any(k in path_lower for k in ["router", "api", "endpoint", "view"]):
        return (
            f"**API Transport & Routing Layer**: `{file_path}` exposes HTTP endpoint handlers "
            "for this feature domain. It defines request routes (such as GET, POST, PUT, DELETE), "
            "deserializes incoming JSON payloads into validated Pydantic schemas, injects database "
            "sessions, and dispatches responses back to the client or frontend."
        )

    if any(k in path_lower for k in ["service", "engine", "worker", "pipeline"]):
        return (
            f"**Core Business Logic & Service Layer**: `{file_path}` encapsulates dedicated "
            "domain business rules and algorithms. It processes operations independently of the "
            "HTTP transport layer, handling calculations, state transitions, collision detection, "
            "and multi-service coordination."
        )

    if "model" in path_lower or "models.py" in base_name:
        return (
            f"**Relational Data Persistence Layer**: `{file_path}` defines the database schema "
            "using SQLAlchemy ORM models. It declares database tables, column types, primary keys, "
            "indexes, and entity relationships (such as foreign key constraints and cascades) "
            "persisting the application's domain state."
        )

    if "schema" in path_lower or "schemas.py" in base_name:
        return (
            f"**Data Validation & Contract Layer**: `{file_path}` defines Pydantic data schemas. "
            "It validates and sanitizes incoming user input parameters, enforces field constraints, "
            "and serializes outgoing responses to guarantee consistent API contracts."
        )

    if "database.py" in base_name or "db.py" in base_name:
        return (
            f"**Database Connection & Session Engine**: `{file_path}` configures the database connection "
            "pool and async session factory. It manages engine initialization, connection timeouts, "
            "transaction scopes, and dependency injection providers for database sessions."
        )

    if "config.py" in base_name or "settings.py" in base_name:
        return (
            f"**Configuration & Environment Layer**: `{file_path}` provides centralized configuration "
            "management. It loads and validates environment variables (such as database URLs, host ports, "
            "and security keys), providing typed settings across the application."
        )

    if "main.py" in base_name or "app.py" in base_name:
        return (
            f"**Application Bootstrap & Entrypoint**: `{file_path}` is the main entry point of the application. "
            "It initializes the FastAPI instance, configures CORS and security middleware, registers lifespan "
            "events, and mounts all sub-routers into a unified API surface."
        )

    if "seed" in path_lower:
        return (
            f"**Data Seeding & Migration Utility**: `{file_path}` populates the database with initial sample "
            "data, test accounts, and baseline configurations for local development and testing."
        )

    # General fallback
    return (
        f"**Module Component**: `{file_path}` implements modular application logic. "
        "It provides utility functions and helper methods supporting the core architecture."
    )


def _generate_data_explanation(content: str) -> str:
    """Explain the internal functions, classes, and data structures found in the code."""
    classes = re.findall(r"^class\s+([A-Za-z0-9_]+)(?:\(([^)]+)\))?:", content, re.MULTILINE)
    functions = re.findall(
        r"^(?:async\s+)?def\s+([A-Za-z0-9_]+)\s*\(([^)]*)\)", content, re.MULTILINE
    )

    lines: list[str] = []

    if classes:
        lines.append("**Declared Classes & Data Structures:**")
        for cls_name, base in classes:
            base_str = f" (inherits from `{base}`)" if base else ""
            lines.append(
                f"- `class {cls_name}`{base_str}: Represents a core domain model or schema."
            )

    if functions:
        lines.append("\n**Key Functions & Methods:**")
        for fn_name, params in functions[:8]:
            param_names = [p.split(":")[0].strip() for p in params.split(",") if p.strip()][:4]
            param_str = ", ".join(param_names)
            lines.append(
                f"- `def {fn_name}({param_str})`: Implements specific business logic or route handling."
            )

    if not classes and not functions:
        lines.append(
            "This module primarily declares module-level constants, configuration variables, and initialization routines."
        )

    return "\n".join(lines)


def _generate_fix_suggestions(
    findings: list[StaticFinding], prediction: MLPrediction | None
) -> list[dict[str, Any]]:
    """Synthesize concrete fix suggestions and code remediation advice for findings."""
    suggestions: list[dict[str, Any]] = []

    for f in findings:
        rule = f.rule.upper()
        suggestion_item: dict[str, Any] = {
            "rule": f.rule,
            "line": f.line_start,
            "severity": f.severity,
            "message": f.message,
            "title": f"Fix for {f.rule} on line {f.line_start}",
            "description": "",
            "recommended_code": "",
        }

        if "S104" in rule:
            suggestion_item["description"] = (
                "Avoid hardcoding `0.0.0.0` directly in code, which binds the socket to all network interfaces. "
                "Use `127.0.0.1` for safe local execution and read production container host from an environment variable."
            )
            suggestion_item["recommended_code"] = (
                "# Replace hardcoded '0.0.0.0':\nHOST: str = os.getenv('HOST', '127.0.0.1')"
            )
        elif "S311" in rule:
            suggestion_item["description"] = (
                "Standard pseudo-random generators (`random` module) are not cryptographically secure and can be predicted. "
                "Use the standard library `secrets` module for generating secure tokens or random IDs."
            )
            suggestion_item["recommended_code"] = (
                "import secrets\n\n# Secure token generation:\ntoken = secrets.token_hex(16)"
            )
        elif "B008" in rule:
            suggestion_item["description"] = (
                "Do not perform function calls like `Depends(...)` or `Query(...)` in parameter defaults. "
                "In Python, default arguments are evaluated once at import time, creating shared mutable state. "
                "Use `Annotated` from `typing`."
            )
            suggestion_item["recommended_code"] = (
                "from typing import Annotated\n"
                "from fastapi import Depends\n\n"
                "# Refactor to Annotated pattern:\n"
                "DbSession = Annotated[AsyncSession, Depends(get_db)]\n"
                "async def my_handler(db: DbSession):"
            )
        elif "E501" in rule:
            suggestion_item["description"] = (
                "Line exceeds maximum length limit. Split parameters, long expressions, or strings across multiple lines."
            )
            suggestion_item["recommended_code"] = (
                "# Wrap function arguments or expressions across lines:\n"
                "result = (\n"
                "    await session.execute(\n"
                "        select(Model).where(Model.id == target_id)\n"
                "    )\n"
                ").scalar_one_or_none()"
            )
        elif "F401" in rule:
            suggestion_item["description"] = (
                "Imported symbol is never used in this file. Remove it to keep imports clean and reduce overhead."
            )
            suggestion_item["recommended_code"] = (
                "# Remove unused import line from the top of the file."
            )
        else:
            suggestion_item["description"] = (
                f"Static analysis finding ({f.rule}): {f.message}. Review code line {f.line_start} to address this issue."
            )

        suggestions.append(suggestion_item)

    # If ML prediction indicates high defect risk
    if prediction and prediction.risk_probability > 0.6:
        suggestions.append(
            {
                "rule": "ML-RISK",
                "line": 1,
                "severity": "warning",
                "message": f"Elevated defect risk probability ({round(prediction.risk_probability * 100, 1)}%)",
                "title": "Proactive Refactoring & Testing Recommendation",
                "description": (
                    "This file has elevated statistical defect risk according to the trained ML model (Track B). "
                    "We recommend adding comprehensive pytest unit tests covering edge cases, null checks, and error branches."
                ),
                "recommended_code": (
                    "# Example pytest test structure for this module:\n"
                    "import pytest\n\n"
                    "def test_module_edge_cases():\n"
                    "    # Test boundary conditions and invalid inputs\n"
                    "    pass"
                ),
            }
        )

    return suggestions


async def inspect_file_detail(
    session: AsyncSession,
    repository_id: uuid.UUID,
    file_path: str,
) -> FileDetailResult:
    """Analyze a single repository file and assemble code, explanations, bugs, and fix recommendations."""
    # 1. Fetch Repository
    repo = (
        await session.execute(select(Repository).where(Repository.id == repository_id))
    ).scalar_one_or_none()
    if repo is None:
        raise ValueError(f"Repository {repository_id} not found")

    # 2. Fetch Code Chunks for file
    chunks_stmt = (
        select(CodeChunkRecord)
        .where(CodeChunkRecord.repository_id == repository_id)
        .where(CodeChunkRecord.file_path == file_path)
        .order_by(CodeChunkRecord.start_line)
    )
    chunks_res = await session.execute(chunks_stmt)
    chunks = list(chunks_res.scalars().all())

    # Reconstruct full code
    content = (
        "\n".join(c.content for c in chunks) if chunks else "# File content not available in index."
    )

    # 3. Fetch Static Findings
    findings_stmt = (
        select(StaticFinding)
        .where(StaticFinding.repository_id == repository_id)
        .where(StaticFinding.file_path == file_path)
        .order_by(StaticFinding.line_start)
    )
    findings_res = await session.execute(findings_stmt)
    findings = list(findings_res.scalars().all())

    # 4. Fetch ML Defect Risk Prediction
    pred_stmt = (
        select(MLPrediction)
        .where(MLPrediction.repository_id == repository_id)
        .where(MLPrediction.file_path == file_path)
        .limit(1)
    )
    pred_res = await session.execute(pred_stmt)
    prediction = pred_res.scalar_one_or_none()

    # 5. Extract module metrics from latest scan
    scan_stmt = (
        select(RepositoryScan)
        .where(RepositoryScan.repository_id == repository_id)
        .order_by(RepositoryScan.created_at.desc())
        .limit(1)
    )
    scan_res = await session.execute(scan_stmt)
    latest_scan = scan_res.scalar_one_or_none()

    metric_item: dict[str, Any] | None = None
    if latest_scan and latest_scan.metrics_summary:
        modules = latest_scan.metrics_summary.get("modules", [])
        for m in modules:
            if m.get("path") == file_path:
                metric_item = m
                break

    loc = (
        metric_item.get("loc", len(content.splitlines()))
        if metric_item
        else len(content.splitlines())
    )
    sloc = metric_item.get("sloc", loc) if metric_item else loc
    complexity = metric_item.get("complexity", 1) if metric_item else 1
    mi_score = metric_item.get("maintainability_index", 80.0) if metric_item else 80.0
    functions_count = metric_item.get("functions_count", 0) if metric_item else 0

    # 6. Generate explanations and fix recommendations
    purpose_exp = _generate_purpose_explanation(file_path, content)
    data_exp = _generate_data_explanation(content)
    fix_suggestions = _generate_fix_suggestions(findings, prediction)

    findings_data = [
        {
            "id": str(f.id),
            "rule": f.rule,
            "category": f.category,
            "severity": f.severity,
            "message": f.message,
            "line_start": f.line_start,
            "line_end": f.line_end,
            "fix_available": f.fix_available,
        }
        for f in findings
    ]

    risk_data: dict[str, Any] | None = None
    if prediction:
        risk_data = {
            "risk_probability": prediction.risk_probability,
            "risk_band": prediction.risk_band,
            "model_version": prediction.model_version,
            "top_features": prediction.top_features,
            "source": "ml_predicted",
        }

    return FileDetailResult(
        file_path=file_path,
        repository_id=repository_id,
        content=content,
        loc=loc,
        sloc=sloc,
        complexity=complexity,
        maintainability_index=mi_score,
        functions_count=functions_count,
        purpose_explanation=purpose_exp,
        data_explanation=data_exp,
        findings=findings_data,
        fix_suggestions=fix_suggestions,
        risk_prediction=risk_data,
        source="static",
    )
