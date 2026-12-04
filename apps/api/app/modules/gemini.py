from typing import Any

import httpx

from app.core.config import Settings
from app.core.errors import Problem


async def generate_json(
    cfg: Settings,
    *,
    model: str,
    system: str,
    contents: list[dict[str, Any]],
    schema: dict[str, Any],
    timeout: float = 25,
) -> tuple[str, int, int]:
    if not cfg.gemini_api_key.get_secret_value():
        raise Problem(
            503, "ai_unconfigured", "Configure a Google AI Studio key to test this agent."
        )
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": cfg.gemini_api_key.get_secret_value()},
                json={
                    "systemInstruction": {"parts": [{"text": system}]},
                    "contents": contents,
                    "generationConfig": {
                        "maxOutputTokens": 2048,
                        "responseMimeType": "application/json",
                        "responseSchema": schema,
                    },
                },
            )
            response.raise_for_status()
        payload = response.json()
        if payload.get("promptFeedback", {}).get("blockReason"):
            raise Problem(
                422, "ai_response_blocked", "This message could not be answered. Try rephrasing it."
            )
        candidate = payload["candidates"][0]
        if candidate.get("finishReason") in {
            "SAFETY",
            "RECITATION",
            "BLOCKLIST",
            "PROHIBITED_CONTENT",
            "SPII",
            "IMAGE_SAFETY",
            "IMAGE_PROHIBITED_CONTENT",
            "IMAGE_RECITATION",
        }:
            raise Problem(
                422, "ai_response_blocked", "This message could not be answered. Try rephrasing it."
            )
        if candidate.get("finishReason") != "STOP":
            raise ValueError("Incomplete generation")
        output = "".join(
            part.get("text", "")
            for part in candidate["content"]["parts"]
            if not part.get("thought")
        )
        if not output or len(output) > 12000:
            raise ValueError("Invalid output")
        usage = payload.get("usageMetadata", {})
        return (
            output,
            max(0, int(usage.get("promptTokenCount", 0))),
            max(0, int(usage.get("candidatesTokenCount", 0))),
        )
    except httpx.HTTPStatusError as exc:
        status = exc.response.status_code
        if status == 401:
            raise Problem(503, "ai_provider_auth", "Check the Google AI Studio key.") from exc
        if status >= 500:
            raise Problem(503, "ai_provider_busy", "Google AI is temporarily unavailable.") from exc
        messages = {
            400: "Google AI rejected this request. Check the model and API key configuration.",
            401: "Google AI rejected the configured API key.",
            403: "Google AI rejected access. Check the API key and project permissions.",
            404: "This Gemini model is unavailable. Choose another model and save the draft.",
            429: "Google AI quota was reached. Check your project limits or try again later.",
        }
        raise Problem(
            503, "ai_unavailable", messages.get(status, "Google AI rejected the request.")
        ) from exc
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError, AttributeError) as exc:
        raise Problem(
            503, "ai_unavailable", "Google AI could not complete this reply. Please retry."
        ) from exc
