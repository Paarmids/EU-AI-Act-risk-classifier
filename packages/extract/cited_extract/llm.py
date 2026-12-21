"""One structured call to the Claude API, with every stop reason handled."""
from __future__ import annotations

import json
import os
from dataclasses import dataclass
from typing import Any, Protocol

import anthropic

MODEL = os.environ.get("CITED_MODEL", "claude-opus-5-6")
EFFORT = os.environ.get("CITED_EFFORT", "medium")
FALLBACK_BETA = "server-side-fallback-2026-07-01"


class ModelError(Exception):
    """The model gave no usable output. The message is safe to show to users."""

    def __init__(self, message: str, status: int = 502) -> None:
        super().__init__(message)
        self.status = status


class Client(Protocol):
    beta: Any


@dataclass
class Reply:
    data: dict
    model: str
    usage: dict


def default_client() -> anthropic.Anthropic:
    # Credentials come from the environment: ANTHROPIC_API_KEY, or an `ant auth login` profile.
    return anthropic.Anthropic()


def structured(client: Client, *, system: str, content: list[dict], schema: dict, max_tokens: int = 16000) -> Reply:
    """Sends one request whose answer must match `schema`. Retries once if the model's
    output never matched the schema; raises ModelError for any other unusable stop."""
    for attempt in (1, 2):
        try:
            r = client.beta.messages.create(
                model=MODEL,
                max_tokens=max_tokens,
                betas=[FALLBACK_BETA],
                fallbacks="default",
                # The system prompt holds the whole catalog and never changes between requests.
                cache_control={"type": "ephemeral"},
                system=system,
                messages=[{"role": "user", "content": content}],
                output_config={"effort": EFFORT, "format": {"type": "json_schema", "schema": schema}},
            )
        except anthropic.AuthenticationError:
            raise ModelError("The service has no valid Claude API credentials.", 503) from None
        except anthropic.RateLimitError:
            raise ModelError("The Claude API is rate limited. Try again in a minute.", 429) from None
        except anthropic.BadRequestError:
            raise ModelError("The Claude API rejected the request.", 502) from None
        except anthropic.APIStatusError as e:
            raise ModelError(f"The Claude API returned an error ({e.status_code}).", 502) from None
        except anthropic.APIConnectionError:
            raise ModelError("Could not reach the Claude API.", 502) from None

        stop = r.stop_reason
        if stop == "schema_enforcement_failed" and attempt == 1:
            continue
        if stop == "refusal":
            raise ModelError("The model declined this request.", 422)
        if stop == "max_tokens":
            raise ModelError("The answer was too long. Try a shorter text.", 422)
        if stop != "end_turn":
            raise ModelError(f"The model stopped without an answer ({stop}).", 502)
        text = next((b.text for b in reversed(r.content) if getattr(b, "type", None) == "text"), None)
        if not text:
            raise ModelError("The model returned no answer.", 502)
        try:
            data = json.loads(text)
        except json.JSONDecodeError:
            raise ModelError("The model's answer was not valid JSON.", 502) from None
        u = getattr(r, "usage", None)
        usage = {k: getattr(u, k, 0) or 0 for k in ("input_tokens", "output_tokens", "cache_read_input_tokens", "cache_creation_input_tokens")}
        return Reply(data=data, model=getattr(r, "model", MODEL), usage=usage)
    raise ModelError("The model's answer did not match the expected format.", 502)
