"""Generates one UKO's output: ask the model, validate, retry with the errors, fall back to the template."""

from __future__ import annotations

import json
from dataclasses import dataclass, field

from .clients import Client, OllamaError, TemplateClient, template_output
from .config import MAX_ATTEMPTS
from .inputs import llm_view
from .prompt import build_messages
from .schema import model_schema, normalise, read_answer


@dataclass
class Result:
    output: dict
    generator: str  # client name that produced the accepted output
    attempts: int
    errors: list[list[str]] = field(default_factory=list)  # validation errors of each rejected attempt

    @property
    def fell_back(self) -> bool:
        return self.generator.startswith("template") and bool(self.errors)


class GenerationFailed(ValueError):
    """Every attempt was rejected and `fallback` is off; `history` holds the errors of each attempt."""

    def __init__(self, message: str, history: list[list[str]]):
        super().__init__(message)
        self.history = history


def parse(text: str):
    try:
        return json.loads(text)
    except json.JSONDecodeError as error:
        return error


def generate(
    payload: dict, client: Client, attempts: int = MAX_ATTEMPTS, fallback: bool = True, few_shot: bool = True
) -> Result:
    """Asks `client` up to `attempts` times; each retry shows the model its rejected answer and the errors.

    A server error (OllamaError) is not retried here: it would fail again for every UKO, so it propagates.
    `few_shot=False` leaves the worked example out of the prompt, as for a fine-tuned model.
    Raises GenerationFailed (a ValueError) when every attempt is invalid and `fallback` is off.
    """
    view = llm_view(payload)
    schema = model_schema(payload)
    history: list[list[str]] = []
    previous: str | None = None
    for attempt in range(1, attempts + 1):
        messages = build_messages(view, previous, history[-1] if history else None, few_shot=few_shot)
        text = client.chat(messages, schema, payload)
        answer = parse(text)
        output, errors = (None, [f"JSON tidak valid: {answer}"]) if isinstance(answer, Exception)             else read_answer(answer, payload)
        if not errors:
            return Result(normalise(output, payload), client.name, attempt, history)
        history.append(errors)
        previous = text
    if not fallback:
        raise GenerationFailed(f"UKO {payload['uko']['code']}: no valid output after {attempts} attempts: {history[-1]}",
                               history)
    return Result(normalise(template_output(payload), payload), TemplateClient.name, attempts, history)


__all__ = ["GenerationFailed", "Result", "generate", "OllamaError"]
