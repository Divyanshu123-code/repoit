"""Tests for Google Gemini LLM Provider (Hard Rule 4, Hard Rule 7)."""

import httpx
import pytest

from app.ai.providers.factory import get_llm_provider
from app.ai.providers.gemini_llm import GeminiLLMProvider
from app.core.config import Settings


def test_gemini_provider_requires_api_key() -> None:
    with pytest.raises(ValueError, match="Gemini API key must not be empty"):
        GeminiLLMProvider(api_key="")


def test_gemini_provider_model_name() -> None:
    provider = GeminiLLMProvider(api_key="test-key", model_name="gemini-2.0-flash")
    assert provider.model_name == "gemini-2.0-flash"


def test_gemini_message_conversion() -> None:
    provider = GeminiLLMProvider(api_key="test-key")
    messages = [
        {"role": "system", "content": "You are a helpful assistant."},
        {"role": "user", "content": "Explain python dicts."},
        {"role": "assistant", "content": "A dict is a hash map."},
        {"role": "user", "content": "How fast are lookups?"},
    ]

    system_instruction, contents = provider._convert_messages(messages)
    assert system_instruction is not None
    assert system_instruction["parts"][0]["text"] == "You are a helpful assistant."
    assert len(contents) == 3
    assert contents[0]["role"] == "user"
    assert contents[1]["role"] == "model"
    assert contents[2]["role"] == "user"


@pytest.mark.asyncio
async def test_gemini_generates_completion_with_secret_scrubbing() -> None:
    captured_payload: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        import json

        data = json.loads(request.content)
        captured_payload.update(data)
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [{"text": "Python dictionaries offer O(1) average lookup."}]
                        }
                    }
                ]
            },
        )

    mock_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    provider = GeminiLLMProvider(api_key="test-api-key", client=mock_client)

    prompt_with_secret = (
        "Here is my secret token: ghp_1234567890abcdefghijklmnopqrstuvwxyz. What is it?"
    )
    result = await provider.generate_completion(
        messages=[{"role": "user", "content": prompt_with_secret}],
        temperature=0.1,
        max_tokens=100,
    )

    assert result == "Python dictionaries offer O(1) average lookup."
    # Verify Hard Rule 4: Secret was scrubbed in sent payload
    sent_text = str(captured_payload)
    assert "ghp_1234567890abcdefghijklmnopqrstuvwxyz" not in sent_text
    assert "[REDACTED_GITHUB_TOKEN]" in sent_text


def test_factory_resolves_gemini_provider() -> None:
    settings = Settings(
        LLM_PROVIDER="gemini",
        GEMINI_API_KEY="test-gemini-key",
        GEMINI_MODEL="gemini-2.0-flash",
    )
    provider = get_llm_provider("gemini", settings=settings)
    assert isinstance(provider, GeminiLLMProvider)
    assert provider.model_name == "gemini-2.0-flash"


def test_factory_raises_when_gemini_key_missing() -> None:
    settings = Settings(
        LLM_PROVIDER="gemini",
        GEMINI_API_KEY=None,
    )
    with pytest.raises(ValueError, match="GEMINI_API_KEY environment variable is required"):
        get_llm_provider("gemini", settings=settings)
