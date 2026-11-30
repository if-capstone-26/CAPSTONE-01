"""Model adapters. Each turns chat messages (+ the output schema) into the raw JSON text of an answer.

- OllamaClient: a local Ollama server (default model Qwen 2.5 7B Instruct) with schema-constrained output.
- TemplateClient: deterministic, rule-based text from the same input; used without a model (tests, CI) and as
  the fallback when the model keeps failing validation.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Protocol

from .config import (
    CONTEXT_TOKENS,
    MAX_INSIGHT_CHARS,
    MAX_RECOMMENDATIONS,
    PROMPT_VERSION,
    SEED,
    TEMPERATURE,
    ACTIONS,
    OllamaSettings,
    max_urgency,
)
from .playbook import flagged as is_flagged
from .schema import to_model

URGENCY_TEXT = {"critical": "perlu tindakan segera", "warning": "perlu diperhatikan", "info": "dalam batas wajar"}
TREND_TEXT = {"improving": "membaik", "stable": "stabil", "worsening": "memburuk"}
KEEP_GOING = "Pertahankan kinerja dan pantau metrik utama setiap minggu."


class Client(Protocol):
    name: str

    def chat(self, messages: list[dict], schema: dict, payload: dict) -> str: ...


class OllamaError(RuntimeError):
    pass


class OllamaClient:
    """Calls POST /api/chat with `format` = the JSON schema (Ollama structured outputs)."""

    def __init__(self, settings: OllamaSettings, timeout: int | None = None):
        self.settings = settings
        self.timeout = timeout or settings.timeout
        self.name = f"ollama:{settings.model}"

    def request(self, path: str, body: dict | None = None) -> dict:
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(
            self.settings.url.rstrip("/") + path,
            data=data,
            headers={"Content-Type": "application/json"},
            method="GET" if body is None else "POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                return json.loads(response.read())
        except urllib.error.HTTPError as error:
            raise OllamaError(f"Ollama {path}: {error.code} {error.read().decode(errors='replace')}") from error
        except urllib.error.URLError as error:
            raise OllamaError(f"Ollama is not reachable at {self.settings.url}: {error.reason}") from error
        except TimeoutError as error:
            raise OllamaError(
                f"Ollama {path} gave no answer within {self.timeout}s; raise OLLAMA_TIMEOUT_SECONDS on a slow host"
            ) from error

    def check(self) -> None:
        """Fails early, with the fix, when the server is down or the model is not pulled."""
        models = {m["name"] for m in self.request("/api/tags").get("models", [])}
        if self.settings.model not in models and f"{self.settings.model}:latest" not in models:
            raise OllamaError(f"Model {self.settings.model} is not pulled; run: ollama pull {self.settings.model}")

    def chat(self, messages: list[dict], schema: dict, payload: dict) -> str:
        body = {
            "model": self.settings.model,
            "messages": messages,
            "format": schema,
            "stream": False,
            "options": {"temperature": TEMPERATURE, "seed": SEED, "num_ctx": CONTEXT_TOKENS},
        }
        return self.request("/api/chat", body)["message"]["content"]


class TemplateClient:
    """Rule-based answer in the model's shape: always valid, plain wording. Ignores the messages."""

    name = f"template-{PROMPT_VERSION}"

    def chat(self, messages: list[dict], schema: dict, payload: dict) -> str:
        return json.dumps(to_model(template_output(payload)), ensure_ascii=False)


def insight(metric: dict) -> str:
    display = metric["display"]
    parts = [f"{metric['label']} {display['value']}"]
    if display["mom_change"]:
        parts.append(f"{display['mom_change']} MoM")
    if display["cluster_median"]:
        parts.append(f"median klaster {display['cluster_median']}")
    base = f"{', '.join(parts)}; tren {TREND_TEXT[metric['trend']]}, {URGENCY_TEXT[metric['urgency']]}"
    for count in range(len(metric["urgency_basis"]), 0, -1):
        text = f"{base} ({'; '.join(metric['urgency_basis'][:count])})."
        if len(text) <= MAX_INSIGHT_CHARS:
            return text
    return f"{base}."


def template_output(payload: dict) -> dict:
    metrics = payload["metrics"]
    severity = {"critical": 2, "warning": 1, "info": 0}
    flagged = sorted((m for m in metrics if m["urgency"] != "info"), key=lambda m: -severity[m["urgency"]])
    if flagged:
        names = ", ".join(f"{m['label']} {m['display']['value']}" for m in flagged[:3])
        summary = f"{payload['uko']['name']} ({payload['cluster']['label']}): perhatian utama pada {names}."
    else:
        summary = f"{payload['uko']['name']}: semua metrik dalam batas wajar."
    return {
        "uko_code": payload["uko"]["code"],
        "as_of": payload["as_of"],
        "cluster_id": payload["cluster"]["id"],
        "overall_urgency": payload["overall_urgency"],
        "summary": summary,
        "metrics": [
            {"key": m["key"], "urgency": m["urgency"], "trend": m["trend"], "insight": insight(m)} for m in metrics
        ],
        "recommendations": template_recommendations(payload, flagged),
    }


def template_recommendations(payload: dict, flagged: list[dict]) -> list[dict]:
    """The top playbook candidates (only those about a warning / critical metric when the UKO has one); without
    any, the standard action of each flagged metric, or keep going."""
    by_key = {m["key"]: m for m in payload["metrics"]}
    candidates = payload.get("actions", [])
    if flagged:
        candidates = [a for a in candidates if is_flagged(a, by_key)]
    picked = [(a["action"], a["related_metrics"]) for a in candidates[:MAX_RECOMMENDATIONS]]
    if not picked:
        picked = [(ACTIONS[m["key"]], [m["key"]]) for m in flagged[:MAX_RECOMMENDATIONS]]
    if not picked:
        picked = [(KEEP_GOING, [payload["metrics"][0]["key"]])]
    return [
        {"title": title, "related_metrics": keys, "priority": i,
         "urgency": max_urgency(by_key[key]["urgency"] for key in keys)}
        for i, (title, keys) in enumerate(picked, start=1)
    ]


PROVIDERS = ("ollama", "template")


def make_client(provider: str) -> Client:
    """The client of a --provider value; an Ollama client is checked first (server up, model pulled)."""
    if provider == "template":
        return TemplateClient()
    client = OllamaClient(OllamaSettings.from_env())
    client.check()
    return client
