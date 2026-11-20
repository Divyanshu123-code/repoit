"""Conversational repository intelligence service (ChatGPT for GitHub Repos).

Orchestrates multi-turn chat sessions with repository context injection,
semantic chunk retrieval, and grounded response synthesis.
"""

from __future__ import annotations

import logging
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.ai.context_builder import build_repository_context
from app.ai.ml_intelligence import (
    build_ml_diagnostics_context,
    detect_mentioned_files,
    rerank_chunks_with_ml,
)
from app.ai.providers import LLMProvider, get_llm_provider
from app.ai.redaction import redact_secrets
from app.chat.models import ChatMessage, ChatSession
from app.indexing.models import SearchResultItem
from app.indexing.search_service import SemanticSearchService
from app.ml.models import MLPrediction
from app.static.models import StaticFinding

logger = logging.getLogger("repopilot.ai.conversation")

CHATGPT_SYSTEM_PROMPT = """You are RepoPilot AI — a Principal Staff Software & Machine Learning Engineer and dedicated repository intelligence expert.
You have analyzed and indexed every single file, function, class, metric, defect prediction, and dependency in this codebase.

Your Core Capabilities & Guidelines:
1. Deep Repository Understanding & Architectural Overview:
   - When asked to explain the project (e.g. "tell me about this project", "explain this repo", "overview", "what does this do"):
     - Executive Summary: Explain clearly what the project actually is and what problem it solves in the real world.
     - Comprehensive File-by-File Breakdown: Walk through the architectural layers (API/Routers, Business Services, Data Models, Core Config), explicitly naming files and explaining their specific roles.
     - Architecture & Data Flow: Describe how user requests flow through the system (e.g. Router -> Schema Validation -> Service Engine -> Database Session).
     - Code Health & Scale: Mention lines of code, cyclomatic complexity, and maintainability index.
     - Open Door: State clearly that the user can ask about ANY file or line, and you will walk through the exact code.

2. Flawless, Production-Grade Engineering Solutions:
   - When asked to fix bugs, optimize performance, refactor, or add features:
     - Root Cause Diagnosis: Pinpoint the exact line numbers and logic causing the issue referencing bracketed citations [file_path:start_line-end_line].
     - Actionable Solution: Provide complete, copy-pasteable, modern Python code with full type annotations.
     - Downstream Safety (Blast Radius): Consider the dependent callers of this module so changes do not break integrations.
     - Verification Step: Provide a verification command (e.g. `pytest tests/test_...py`) so the user can verify the fix immediately.

3. Machine Learning & Predictive Quality Integration:
   - Incorporate the provided ML defect risk estimates (Track B model) and top statistical risk drivers (cyclomatic complexity, Halstead volume, coupling) when discussing module quality.
   - Note: ML defect predictions are statistical risk estimates, never confirmed bugs (Hard Rule 6).

4. Grounding & Citations:
   - Reference code evidence using verified bracketed citations [file_path:start_line-end_line].
   - Format responses in clean, structured Markdown (clear headings, bullet points, bold key terms, and syntax-highlighted code blocks).
"""


class ConversationService:
    """Manages multi-turn conversation sessions and intelligent RAG synthesis."""

    def __init__(
        self,
        search_service: SemanticSearchService | None = None,
        llm_provider: LLMProvider | None = None,
    ) -> None:
        self.search_service = search_service or SemanticSearchService()
        self.llm = llm_provider or get_llm_provider()

    async def create_session(
        self,
        session: AsyncSession,
        repository_id: uuid.UUID,
        title: str = "New Chat",
    ) -> ChatSession:
        """Create a new chat session for a repository."""
        chat_session = ChatSession(
            repository_id=repository_id,
            title=title,
        )
        session.add(chat_session)
        await session.commit()
        await session.refresh(chat_session)
        return chat_session

    async def list_sessions(
        self,
        session: AsyncSession,
        repository_id: uuid.UUID,
    ) -> list[ChatSession]:
        """List all chat sessions for a repository, ordered by updated_at descending."""
        stmt = (
            select(ChatSession)
            .where(ChatSession.repository_id == repository_id)
            .order_by(desc(ChatSession.updated_at))
        )
        result = await session.execute(stmt)
        return list(result.scalars().all())

    async def get_session(
        self,
        session: AsyncSession,
        session_id: uuid.UUID,
    ) -> ChatSession | None:
        """Fetch a session with its messages."""
        from sqlalchemy.orm import selectinload

        stmt = (
            select(ChatSession)
            .options(selectinload(ChatSession.messages))
            .where(ChatSession.id == session_id)
            .execution_options(populate_existing=True)
        )
        result = await session.execute(stmt)
        return result.scalar_one_or_none()

    async def delete_session(
        self,
        session: AsyncSession,
        session_id: uuid.UUID,
    ) -> bool:
        """Delete a chat session and associated messages."""
        chat_session = await self.get_session(session, session_id)
        if chat_session is None:
            return False
        await session.delete(chat_session)
        await session.commit()
        return True

    def _format_evidence(self, matches: list[SearchResultItem]) -> str:
        """Format retrieved code matches into an annotated context block."""
        blocks: list[str] = []
        for i, m in enumerate(matches, start=1):
            header = f"[{m.path}:{m.start_line}-{m.end_line}]"
            if m.symbol_name:
                header += f" (symbol: {m.symbol_name})"
            blocks.append(f"--- Code Evidence {i}: {header} ---\n{m.content}")
        return "\n\n".join(blocks)

    async def send_message(
        self,
        session: AsyncSession,
        session_id: uuid.UUID,
        user_text: str,
        max_citations: int = 5,
    ) -> tuple[ChatMessage, ChatMessage]:
        """Process user message in a multi-turn session and return (user_msg, assistant_msg)."""
        chat_session = await self.get_session(session, session_id)
        if chat_session is None:
            raise ValueError(f"Chat session {session_id} not found")

        clean_user_text = redact_secrets(user_text.strip())

        # 1. Update session title if first turn
        if chat_session.title == "New Chat":
            chat_session.title = clean_user_text[:50] + ("..." if len(clean_user_text) > 50 else "")

        # 2. Persist user turn
        user_message = ChatMessage(
            session_id=session_id,
            role="user",
            content=clean_user_text,
            source="user",
            model_version=self.llm.model_name,
        )
        session.add(user_message)
        await session.commit()
        await session.refresh(user_message)

        # 3. Retrieve rich repository profile & metrics
        repo_ctx = await build_repository_context(session, chat_session.repository_id)
        repo_summary = repo_ctx.format_summary_block()

        # Extract available paths from repo metrics
        available_paths: list[str] = []
        if repo_ctx.latest_scan and repo_ctx.latest_scan.metrics_summary:
            available_paths = [
                m.get("path", "")
                for m in repo_ctx.latest_scan.metrics_summary.get("modules", [])
                if isinstance(m, dict) and m.get("path")
            ]

        # Detect files mentioned in query
        mentioned_files = detect_mentioned_files(clean_user_text, available_paths)

        # 4. Semantic search with broader candidate pool for ML reranking
        raw_matches: list[SearchResultItem] = []
        try:
            raw_matches = await self.search_service.search(
                db=session,
                repository_id=chat_session.repository_id,
                query=clean_user_text,
                limit=max_citations * 2,
                min_score=0.0,
            )
        except Exception as search_err:  # noqa: BLE001
            logger.warning("Search failed during conversational turn: %s", search_err)

        # Build risk map and findings count map for candidate files
        candidate_paths = list(set([m.path for m in raw_matches] + mentioned_files))
        risk_map: dict[str, float] = {}
        findings_map: dict[str, int] = {}

        if candidate_paths:
            # Query risk probabilities
            r_stmt = (
                select(MLPrediction.file_path, MLPrediction.risk_probability)
                .where(MLPrediction.repository_id == chat_session.repository_id)
                .where(MLPrediction.file_path.in_(candidate_paths))
            )
            r_res = await session.execute(r_stmt)
            for f_path, prob in r_res.all():
                risk_map[f_path] = float(prob)

            # Query static finding counts
            f_stmt = (
                select(StaticFinding.file_path, func.count(StaticFinding.id))
                .where(StaticFinding.repository_id == chat_session.repository_id)
                .where(StaticFinding.file_path.in_(candidate_paths))
                .group_by(StaticFinding.file_path)
            )
            f_res = await session.execute(f_stmt)
            for f_path, cnt in f_res.all():
                findings_map[f_path] = int(cnt)

        # Rerank candidate chunks using ML scoring function
        reranked_matches = rerank_chunks_with_ml(
            raw_matches,
            risk_map=risk_map,
            findings_count_map=findings_map,
            mentioned_files=mentioned_files,
        )
        matches = reranked_matches[:max_citations]

        # Build ML Diagnostics Block for relevant files
        all_relevant_files = list(dict.fromkeys(mentioned_files + [m.path for m in matches]))
        ml_diagnostics = await build_ml_diagnostics_context(
            session=session,
            repository_id=chat_session.repository_id,
            target_files=all_relevant_files,
        )

        evidence_str = (
            self._format_evidence(matches) if matches else "No direct code chunks matched."
        )

        # 5. Build conversation prompt sequence
        prompt_sections: list[str] = [
            CHATGPT_SYSTEM_PROMPT,
            "=== VERIFIED REPOSITORY INTELLIGENCE ===",
            repo_summary,
        ]
        if ml_diagnostics:
            prompt_sections.extend(
                [
                    "=== ML DEFECT RISK, STATIC DIAGNOSTICS & ARCHITECTURAL IMPACT ===",
                    ml_diagnostics,
                ]
            )
        prompt_sections.extend(
            [
                "=== RETRIEVED CODE EXCERPTS ===",
                evidence_str,
            ]
        )
        system_instruction = "\n\n".join(prompt_sections)

        messages_payload: list[dict[str, str]] = [
            {"role": "system", "content": redact_secrets(system_instruction)},
        ]

        # Append prior turns in session (up to last 8 turns for conversational memory)
        existing_history = chat_session.messages or []
        for past_msg in existing_history[-8:]:
            messages_payload.append(
                {
                    "role": past_msg.role,
                    "content": redact_secrets(past_msg.content),
                }
            )

        # Append current user prompt
        messages_payload.append(
            {
                "role": "user",
                "content": clean_user_text,
            }
        )

        # 6. Generate LLM completion with graceful fallback
        try:
            raw_completion = await self.llm.generate_completion(messages_payload, temperature=0.2)
        except Exception as llm_err:  # noqa: BLE001
            logger.warning(
                "LLM provider generation failed (%s). Activating local synthesizer fallback...",
                llm_err,
            )
            from app.ai.providers.fake_llm import FakeLLMProvider

            fallback_llm = FakeLLMProvider(model_name=self.llm.model_name)
            raw_completion = await fallback_llm.generate_completion(
                messages_payload, temperature=0.2
            )

        # 7. Formulate structured citations
        citations_data: list[dict[str, Any]] = [
            {
                "file_path": m.path,
                "start_line": m.start_line,
                "end_line": m.end_line,
                "content": m.content,
                "symbol_name": m.symbol_name,
                "similarity_score": m.score,
                "source": "static",
            }
            for m in matches
        ]

        # 8. Check for abstention
        lower_comp = raw_completion.lower()
        is_abstained = (
            "not enough evidence" in lower_comp
            and "based on the codebase" not in lower_comp
            and len(matches) == 0
        )

        # 9. Persist assistant turn
        assistant_message = ChatMessage(
            session_id=session_id,
            role="assistant",
            content=raw_completion,
            abstained=is_abstained,
            citations=citations_data if not is_abstained else [],
            source="llm_generated",
            model_version=self.llm.model_name,
        )
        session.add(assistant_message)

        # Update session timestamp
        chat_session.updated_at = datetime.now(UTC)
        await session.commit()
        await session.refresh(assistant_message)

        return user_message, assistant_message
