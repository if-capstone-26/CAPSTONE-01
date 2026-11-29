"""Output contract of #77: the JSON schema given to the model, validation, and normalisation.

The model writes only the text (`model_schema`, built per UKO so Ollama's constrained decoding enforces one
insight per metric); `from_model` adds the identifiers, urgency and trend from the input to give the contract
output (`output_schema`). `validate` checks a contract output, including what a schema cannot express:
priorities 1..n, that every number in the text was given in the input, and that it is used correctly.
`normalise` then overwrites the fields the code decides (urgency, trend) with the computed values.
"""

from __future__ import annotations

import copy

from .config import (
    MAX_INSIGHT_CHARS,
    MAX_RECOMMENDATIONS,
    MAX_SUMMARY_CHARS,
    MAX_TITLE_CHARS,
    TRENDS,
    URGENCIES,
    max_urgency,
)
from .consistency import consistency_errors
from .formatting import numbers_in
from .inputs import quotable_numbers


def output_schema(payload: dict) -> dict:
    """JSON schema of the output for this input."""
    keys = [m["key"] for m in payload["metrics"]]
    return {
        "type": "object",
        "additionalProperties": False,
        "required": ["uko_code", "as_of", "cluster_id", "overall_urgency", "summary", "metrics", "recommendations"],
        "properties": {
            "uko_code": {"type": "string", "enum": [payload["uko"]["code"]]},
            "as_of": {"type": "string", "enum": [payload["as_of"]]},
            "cluster_id": {"type": "integer", "enum": [payload["cluster"]["id"]]},
            "overall_urgency": {"type": "string", "enum": list(URGENCIES)},
            "summary": {"type": "string", "minLength": 1, "maxLength": MAX_SUMMARY_CHARS},
            "metrics": {
                "type": "array",
                "minItems": len(keys),
                "maxItems": len(keys),
                "items": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": ["key", "urgency", "trend", "insight"],
                    "properties": {
                        "key": {"type": "string", "enum": keys},
                        "urgency": {"type": "string", "enum": list(URGENCIES)},
                        "trend": {"type": "string", "enum": list(TRENDS)},
                        "insight": {"type": "string", "minLength": 1, "maxLength": MAX_INSIGHT_CHARS},
                    },
                },
            },
            "recommendations": {
                "type": "array",
                "minItems": 1,
                "maxItems": MAX_RECOMMENDATIONS,
                "items": {
                    "type": "object",
                    "additionalProperties": False,
                    "required": ["title", "related_metrics", "priority", "urgency"],
                    "properties": {
                        "title": {"type": "string", "minLength": 1, "maxLength": MAX_TITLE_CHARS},
                        "related_metrics": {
                            "type": "array",
                            "minItems": 1,
                            "items": {"type": "string", "enum": keys},
                        },
                        "priority": {"type": "integer", "minimum": 1, "maximum": MAX_RECOMMENDATIONS},
                        "urgency": {"type": "string", "enum": list(URGENCIES)},
                    },
                },
            },
        },
    }


def model_schema(payload: dict) -> dict:
    """JSON schema of what the model writes: only the text. Insights are an object with one required property
    per metric key, so constrained decoding cannot repeat or skip a metric; identifiers, urgency and trend are
    filled in by `from_model`."""
    keys = [m["key"] for m in payload["metrics"]]
    contract = output_schema(payload)["properties"]
    insight = contract["metrics"]["items"]["properties"]["insight"]
    recommendation = copy.deepcopy(contract["recommendations"])
    item = recommendation["items"]
    item["required"] = [field for field in item["required"] if field != "urgency"]
    del item["properties"]["urgency"]
    return {
        "type": "object",
        "additionalProperties": False,
        "required": ["metrics", "summary", "recommendations"],
        "properties": {
            "metrics": {
                "type": "object",
                "additionalProperties": False,
                "required": keys,
                "properties": {key: insight for key in keys},
            },
            "summary": contract["summary"],
            "recommendations": recommendation,
        },
    }


def to_model(output: dict) -> dict:
    """The model-shaped answer of a contract output (few-shot examples, template, tests)."""
    return {
        "metrics": {m["key"]: m["insight"] for m in output["metrics"]},
        "summary": output["summary"],
        "recommendations": [
            {"title": r["title"], "related_metrics": r["related_metrics"], "priority": r["priority"]}
            for r in output["recommendations"]
        ],
    }


def from_model(answer: dict, payload: dict) -> dict:
    """The contract output of a schema-valid model answer, with the code-decided fields from the input."""
    by_key = {m["key"]: m for m in payload["metrics"]}
    return {
        "uko_code": payload["uko"]["code"],
        "as_of": payload["as_of"],
        "cluster_id": payload["cluster"]["id"],
        "overall_urgency": payload["overall_urgency"],
        "summary": answer["summary"],
        "metrics": [
            {"key": key, "urgency": m["urgency"], "trend": m["trend"], "insight": answer["metrics"][key]}
            for key, m in by_key.items()
        ],
        "recommendations": [
            {
                "title": r["title"],
                "related_metrics": r["related_metrics"],
                "priority": r["priority"],
                "urgency": max_urgency(by_key[key]["urgency"] for key in r["related_metrics"]),
            }
            for r in answer["recommendations"]
        ],
    }


def read_answer(answer, payload: dict) -> tuple[dict | None, list[str]]:
    """(contract output, errors) of a parsed model answer; the output is None when its shape is wrong."""
    if not isinstance(answer, dict):
        return None, ["output harus objek JSON"]
    errors: list[str] = []
    check(answer, model_schema(payload), "$", errors)
    if errors:
        return None, errors
    output = from_model(answer, payload)
    return output, validate(output, payload)


def check(value, schema: dict, path: str, errors: list[str]) -> None:
    """Minimal JSON-schema check for the keywords output_schema uses."""
    kind = schema.get("type")
    types = {"object": dict, "array": list, "string": str}
    if kind == "integer":
        if not isinstance(value, int) or isinstance(value, bool):
            errors.append(f"{path}: harus bilangan bulat")
            return
    elif kind in types and not isinstance(value, types[kind]):
        errors.append(f"{path}: harus {kind}")
        return
    if "enum" in schema and value not in schema["enum"]:
        errors.append(f"{path}: {value!r} bukan salah satu dari {schema['enum']}")
    if kind == "string":
        if len(value.strip()) < schema.get("minLength", 0):
            errors.append(f"{path}: tidak boleh kosong")
        if len(value) > schema.get("maxLength", len(value)):
            errors.append(f"{path}: maksimal {schema['maxLength']} karakter")
    if kind == "integer" and not schema.get("minimum", value) <= value <= schema.get("maximum", value):
        errors.append(f"{path}: di luar {schema['minimum']}..{schema['maximum']}")
    if kind == "array":
        if not schema.get("minItems", 0) <= len(value) <= schema.get("maxItems", len(value)):
            errors.append(f"{path}: jumlah item harus {schema.get('minItems', 0)}..{schema.get('maxItems', '∞')}")
        for i, item in enumerate(value):
            check(item, schema["items"], f"{path}[{i}]", errors)
    if kind == "object":
        for key in schema.get("required", []):
            if key not in value:
                errors.append(f"{path}.{key}: wajib ada")
        for key, item in value.items():
            if key in schema["properties"]:
                check(item, schema["properties"][key], f"{path}.{key}", errors)
            elif schema.get("additionalProperties") is False:
                errors.append(f"{path}.{key}: field tidak dikenal")


def texts(output: dict) -> list[tuple[str, str]]:
    """(path, text) of every free-text field."""
    found = [("summary", output.get("summary", ""))]
    found += [(f"metrics.{m.get('key')}", m.get("insight", "")) for m in output.get("metrics", [])]
    found += [(f"recommendations[{i}].title", r.get("title", "")) for i, r in enumerate(output.get("recommendations", []))]
    return [(path, text) for path, text in found if isinstance(text, str)]


def validate(output, payload: dict) -> list[str]:
    """Every problem with `output` for this input, in Indonesian (fed back to the model on retry)."""
    errors: list[str] = []
    if not isinstance(output, dict):
        return ["output harus objek JSON"]
    check(output, output_schema(payload), "$", errors)
    if errors:
        return errors

    keys = [m["key"] for m in output["metrics"]]
    if len(set(keys)) != len(keys):
        errors.append("metrics: setiap key hanya boleh muncul sekali")
    priorities = sorted(r["priority"] for r in output["recommendations"])
    if priorities != list(range(1, len(priorities) + 1)):
        errors.append("recommendations: priority harus 1, 2, ... tanpa duplikat")

    allowed = quotable_numbers(payload)
    for path, text in texts(output):
        unknown = sorted(numbers_in(text) - allowed)
        if unknown:
            errors.append(
                f"{path}: angka {', '.join(unknown)} tidak ada di input; salin angka persis dari field nilai / "
                "perubahan_mom / perubahan_ytd / median_klaster"
            )
    return errors + consistency_errors(output, payload)


def normalise(output: dict, payload: dict) -> dict:
    """Valid output with code-decided fields restored: metric urgency and trend, overall urgency, and each
    recommendation's urgency (the highest of its related metrics). Metrics follow the input order."""
    result = copy.deepcopy(output)
    by_key = {m["key"]: m for m in payload["metrics"]}
    order = {key: i for i, key in enumerate(by_key)}
    result["metrics"] = sorted(result["metrics"], key=lambda m: order[m["key"]])
    for metric in result["metrics"]:
        metric["urgency"] = by_key[metric["key"]]["urgency"]
        metric["trend"] = by_key[metric["key"]]["trend"]
    result["overall_urgency"] = payload["overall_urgency"]
    result["recommendations"] = sorted(result["recommendations"], key=lambda r: r["priority"])
    for rec in result["recommendations"]:
        rec["related_metrics"] = list(dict.fromkeys(rec["related_metrics"]))
        rec["urgency"] = max_urgency(by_key[key]["urgency"] for key in rec["related_metrics"])
    return result
