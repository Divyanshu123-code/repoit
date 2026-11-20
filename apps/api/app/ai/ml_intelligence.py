"""Machine Learning-driven codebase intelligence and context reranker.

Combines ML defect risk probabilities, static rule violations, and dependency
blast radius to rerank code chunks and enrich LLM reasoning with predictive diagnostics.

Enforces:
- Hard Rule 5: Labelled by source ('static', 'ml_predicted', 'graph_derived', 'llm_generated').
- Hard Rule 6: Defect predictions are risk estimates, never confirmed bugs. Include model version.
"""

from __future__ import annotations

import logging
import re
import uuid

from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.graph.models import DependencyEdge
from app.indexing.models import SearchResultItem
from app.ml.models import MLPrediction
from app.static.models import StaticFinding

logger = logging.getLogger("repopilot.ai.ml_intelligence")


def detect_mentioned_files(user_text: str, available_paths: list[str]) -> list[str]:
    """Detect explicitly mentioned files or module names in user query."""
    text_lower = user_text.lower()
    matches: list[str] = []

    for path in available_paths:
        p_lower = path.lower()
        base_name = p_lower.split("/")[-1]
        base_no_ext = base_name.replace(".py", "")

        # Exact path match or filename match
        is_matched = (
            p_lower in text_lower
            or base_name in text_lower
            or (
                len(base_no_ext) > 3
                and bool(re.search(r"\b" + re.escape(base_no_ext) + r"\b", text_lower))
            )
        )
        if is_matched and path not in matches:
            matches.append(path)

    return matches


def rerank_chunks_with_ml(
    chunks: list[SearchResultItem],
    risk_map: dict[str, float],
    findings_count_map: dict[str, int],
    mentioned_files: list[str],
) -> list[SearchResultItem]:
    """Rerank retrieved code chunks using a multi-factor ML scoring function.

    Score factors:
    - Base semantic vector similarity: score (0.0 .. 1.0)
    - ML defect risk boost: +0.35 * risk_probability (prioritizes high-risk code)
    - Static defects boost: +0.25 if module contains active static bugs
    - Query target relevance: +0.40 if file was explicitly named by the user
    """
    if not chunks:
        return []

    scored_chunks: list[tuple[float, SearchResultItem]] = []
    mentioned_set = set(mentioned_files)

    for item in chunks:
        base_score = float(item.score)
        risk = risk_map.get(item.path, 0.0)
        has_findings = 1.0 if findings_count_map.get(item.path, 0) > 0 else 0.0
        is_mentioned = 1.0 if item.path in mentioned_set else 0.0

        # Composite ML ranking score
        composite_score = base_score + (0.35 * risk) + (0.25 * has_findings) + (0.40 * is_mentioned)

        scored_chunks.append((composite_score, item))

    # Sort descending by composite score
    scored_chunks.sort(key=lambda x: x[0], reverse=True)
    return [item for _, item in scored_chunks]


async def build_ml_diagnostics_context(
    session: AsyncSession,
    repository_id: uuid.UUID,
    target_files: list[str],
) -> str:
    """Build a rich diagnostics block combining ML defect risk, static findings, and graph impact."""
    if not target_files:
        return ""

    diagnostics_blocks: list[str] = []

    for file_path in target_files[:6]:
        file_lines: list[str] = [f"#### Diagnostics for `{file_path}`:"]

        # 1. Query ML Defect Risk Prediction
        risk_stmt = (
            select(MLPrediction)
            .where(MLPrediction.repository_id == repository_id)
            .where(MLPrediction.file_path == file_path)
            .order_by(desc(MLPrediction.created_at))
            .limit(1)
        )
        risk_res = await session.execute(risk_stmt)
        prediction = risk_res.scalar_one_or_none()

        if prediction:
            pct = round(prediction.risk_probability * 100, 1)
            file_lines.append(
                f"- **ML Defect Risk**: {pct}% risk ({prediction.risk_band} band) "
                f"[source: ml_predicted, model: {prediction.model_version}]\n"
                f"  *Disclaimer: Statistical risk estimate from ML model, never a confirmed bug (Hard Rule 6).*"
            )
            if prediction.top_features:
                feature_items = [
                    f"{f.get('feature')}: {f.get('value')} (SHAP: {round(float(f.get('importance', 0)), 3)})"
                    for f in prediction.top_features[:3]
                    if isinstance(f, dict) and "feature" in f
                ]
                if feature_items:
                    file_lines.append(f"  *Top ML Risk Drivers: {', '.join(feature_items)}*")
        else:
            file_lines.append("- **ML Defect Risk**: Not flagged as high risk by ML classifier.")

        # 2. Query Static Analysis Findings (Ruff)
        findings_stmt = (
            select(StaticFinding)
            .where(StaticFinding.repository_id == repository_id)
            .where(StaticFinding.file_path == file_path)
            .order_by(StaticFinding.line_start)
            .limit(5)
        )
        findings_res = await session.execute(findings_stmt)
        findings = list(findings_res.scalars().all())

        if findings:
            file_lines.append(f"- **Static Findings ({len(findings)}) [source: static]:**")
            for f in findings:
                file_lines.append(
                    f"  * [{f.severity}] `{f.rule}` at line {f.line_start}: {f.message} (Category: {f.category})"
                )
        else:
            file_lines.append(
                "- **Static Findings**: No lint or security defects detected in this file."
            )

        # 3. Query Dependency Graph Coupling & Blast Radius
        incoming_stmt = (
            select(DependencyEdge.source_file)
            .where(DependencyEdge.repository_id == repository_id)
            .where(DependencyEdge.target_module == file_path)
        )
        incoming_res = await session.execute(incoming_stmt)
        incoming_callers = [str(r[0]) for r in incoming_res.all()]

        outgoing_stmt = (
            select(DependencyEdge.target_module)
            .where(DependencyEdge.repository_id == repository_id)
            .where(DependencyEdge.source_file == file_path)
        )
        outgoing_res = await session.execute(outgoing_stmt)
        outgoing_deps = [str(r[0]) for r in outgoing_res.all()]

        file_lines.append(
            f"- **Architectural Coupling [source: graph_derived]:** "
            f"Imported by {len(incoming_callers)} modules (blast radius on change); "
            f"depends on {len(outgoing_deps)} internal modules."
        )
        if incoming_callers:
            callers_preview = ", ".join(f"`{c}`" for c in incoming_callers[:4])
            if len(incoming_callers) > 4:
                callers_preview += f" (+{len(incoming_callers) - 4} more)"
            file_lines.append(f"  *Dependent Callers: {callers_preview}*")

        diagnostics_blocks.append("\n".join(file_lines))

    return "\n\n".join(diagnostics_blocks)
