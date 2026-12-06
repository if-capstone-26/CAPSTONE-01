"""Maps an output to the backend's POST /api/ingest/runs body and sends it."""

from __future__ import annotations

import json
import urllib.error
import urllib.request

import pandas as pd

from .config import METRIC_BY_KEY, TOP_BASE_SCORE

REQUEST_TIMEOUT_SECONDS = 60
MODEL_VERSION_CHARS = 64  # backend limit


def recommendation_body(rec: dict, output: dict) -> str:
    """Body shown under a recommendation: its urgency and the insights of its related metrics."""
    insights = {m["key"]: m["insight"] for m in output["metrics"]}
    labels = ", ".join(METRIC_BY_KEY[key].label for key in rec["related_metrics"])
    lines = [f"Urgensi: {rec['urgency']}. Metrik terkait: {labels}."]
    lines += [insights[key] for key in rec["related_metrics"] if key in insights]
    return "\n".join(lines)


def run_payload(
    payload: dict,
    output: dict,
    model_version: str,
    input_hash: str | None = None,
    input_signature: str | None = None,
) -> dict:
    """IngestRunDto addressed by UKO code. The run covers the month up to as_of; the full input and output are
    kept in `metrics` for audit. `input_hash` goes only on the run that completes a delivery (see
    `completes_delivery`): the backend stores it so CI can skip an unchanged rerun. `input_signature` lets the next
    run skip this UKO while its checks hold (see `signature.py`)."""
    as_of = pd.Timestamp(output["as_of"])
    body = {
        "ukoCode": output["uko_code"],
        "periodStart": str(as_of.replace(day=1).date()),
        "periodEnd": str(as_of.date()),
        "summaryText": output["summary"],
        "modelVersion": model_version[:MODEL_VERSION_CHARS],
        "metrics": {"overallUrgency": output["overall_urgency"], "input": payload, "output": output},
        "clusters": [
            {
                "label": payload["cluster"]["label"],
                "description": f"Klaster anomali {payload['cluster']['id']} ({payload['cluster']['size']} UKO), "
                f"urgensi {payload['cluster']['urgency']}",
                "recommendations": [
                    {
                        "title": rec["title"],
                        "body": recommendation_body(rec, output),
                        "baseScore": TOP_BASE_SCORE + 1 - rec["priority"],
                    }
                    for rec in output["recommendations"]
                ],
            }
        ],
    }
    if input_hash:
        body["inputHash"] = input_hash
    if input_signature:
        body["inputSignature"] = input_signature
    return body


def completes_delivery(index: int, total: int, rejected: int) -> bool:
    """Whether the run of the `index`-th of `total` UKO to generate completes the delivery: it is the last one and
    no earlier run was rejected. Every other run is posted without the hash, which makes the backend forget the
    stored one, so a run that stops halfway is never taken for the result of these inputs. UKO skipped because
    their checks are unchanged keep a current run for these inputs, so they do not count."""
    return index == total - 1 and rejected == 0


class IngestRejected(RuntimeError):
    """The backend refused this run (e.g. the UKO has no active operational user)."""


def post_run(url: str, api_key: str, body: dict) -> str:
    """Posts one run; returns its id. A 400 raises IngestRejected, other HTTP errors propagate."""
    request = urllib.request.Request(
        url,
        data=json.dumps(body, ensure_ascii=False).encode(),
        headers={"Content-Type": "application/json", "X-Api-Key": api_key},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            return json.loads(response.read())["id"]
    except urllib.error.HTTPError as error:
        if error.code == 400:
            raise IngestRejected(error.read().decode(errors="replace")) from error
        raise
