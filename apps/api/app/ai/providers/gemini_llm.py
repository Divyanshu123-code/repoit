"""Google Gemini LLM Provider implementation (Hard Rule 7).

Calls Google Gemini API (e.g. gemini-2.0-flash, gemini-1.5-flash) using httpx
with automatic secret scrubbing (Hard Rule 4).
"""

from __future__ import annotations

import logging
from typing import Any

import httpx

from app.ai.providers.base import LLMProvider
from app.ai.redaction import redact_secrets

logger = logging.getLogger("repopilot.ai.providers.gemini_llm")

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"


class GeminiLLMProvider(LLMProvider):
    """Generates chat completions via Google Gemini REST API (gemini-2.0-flash / gemini-1.5-flash)."""

    def __init__(
        self,
        api_key: str,
        model_name: str = "gemini-3.1-flash-lite",
        timeout_seconds: float = 45.0,
        client: httpx.AsyncClient | None = None,
    ) -> None:
        if not api_key:
            raise ValueError("Gemini API key must not be empty.")
        self._api_key = api_key
        self._model_name = model_name
        self._timeout_seconds = timeout_seconds
        self._client = client

    @property
    def model_name(self) -> str:
        return self._model_name

    def _convert_messages(
        self, messages: list[dict[str, str]]
    ) -> tuple[dict[str, Any] | None, list[dict[str, Any]]]:
        """Convert standard OpenAI-style messages to Gemini contents and system_instruction."""
        system_instruction: dict[str, Any] | None = None
        contents: list[dict[str, Any]] = []

        system_parts: list[str] = []
        for msg in messages:
            role = msg.get("role", "user")
            content = msg.get("content", "")
            if role == "system":
                system_parts.append(content)
            elif role == "assistant":
                contents.append(
                    {
                        "role": "model",
                        "parts": [{"text": content}],
                    }
                )
            else:
                contents.append(
                    {
                        "role": "user",
                        "parts": [{"text": content}],
                    }
                )

        if system_parts:
            system_instruction = {
                "parts": [{"text": "\n\n".join(system_parts)}],
            }

        # Gemini requires at least one user content item
        if not contents:
            contents.append(
                {
                    "role": "user",
                    "parts": [{"text": "Hello"}],
                }
            )

        return system_instruction, contents

    async def _post_generate(
        self,
        client: httpx.AsyncClient,
        messages: list[dict[str, str]],
        temperature: float,
        max_tokens: int,
    ) -> str:
        system_instruction, contents = self._convert_messages(messages)

        url = f"{GEMINI_API_BASE}/{self._model_name}:generateContent"
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self._api_key,
        }

        payload: dict[str, Any] = {
            "contents": contents,
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_tokens,
            },
        }
        if system_instruction:
            payload["system_instruction"] = system_instruction

        response = await client.post(
            url,
            headers=headers,
            json=payload,
            timeout=self._timeout_seconds,
        )

        if response.status_code != 200:
            error_msg = f"Gemini API error {response.status_code}: {response.text}"
            logger.error(error_msg)
            response.raise_for_status()

        data = response.json()
        candidates = data.get("candidates", [])
        if not candidates:
            raise RuntimeError("Received empty candidates list from Gemini API.")

        parts = candidates[0].get("content", {}).get("parts", [])
        if not parts:
            return ""

        text_parts = [p.get("text", "") for p in parts if "text" in p]
        return "".join(text_parts).strip()

    async def generate_completion(
        self,
        messages: list[dict[str, str]],
        temperature: float = 0.2,
        max_tokens: int = 2048,
    ) -> str:
        """Generate completion with secret scrubbing prior to dispatch (Hard Rule 4)."""
        scrubbed: list[dict[str, str]] = [
            {"role": m["role"], "content": redact_secrets(m["content"])} for m in messages
        ]

        if self._client is not None:
            return await self._post_generate(self._client, scrubbed, temperature, max_tokens)

        async with httpx.AsyncClient() as client:
            return await self._post_generate(client, scrubbed, temperature, max_tokens)
