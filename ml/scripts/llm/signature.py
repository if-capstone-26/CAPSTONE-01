"""Decides which UKO need a new LLM run. A UKO keeps its last run while the results of the checks behind it (its
anomaly cluster, its active EWS alerts and the urgency of each metric) and the model are unchanged, within the
same month; the backend returns the signature of each UKO's current run (GET /api/ingest/runs/signatures)."""

from __future__ import annotations

import hashlib
import json
import urllib.error
import urllib.request

REQUEST_TIMEOUT_SECONDS = 30


def signature_parts(payload: dict, model_version: str) -> dict:
    """The results a run is based on; the numbers that change every day (values, MoM, YTD) are left out."""
    return {
        "model": model_version,
        "cluster": payload["cluster"]["id"],
        "urgency": sorted([m["key"], m["urgency"]] for m in payload["metrics"]),
        "alerts": sorted({(a["metric"], a["rule"], a["severity"]) for a in payload["ews_alerts"] if a["is_active"]}),
    }


def uko_signature(payload: dict, model_version: str) -> str:
    """sha256 of the signature parts of one LLM input."""
    text = json.dumps(signature_parts(payload, model_version), sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(text.encode()).hexdigest()


def rerun_reason(previous: dict | None, signature: str, as_of: str) -> str | None:
    """Why the UKO needs a new run, or None when its current run still holds."""
    if previous is None or not previous.get("periodEnd"):
        return "no previous run"
    if previous.get("periodEnd", "")[:7] != as_of[:7]:
        return "new month"
    if previous.get("inputSignature") != signature:
        return "checks changed"
    return None


def signatures_url(post_url: str) -> str:
    """The signatures endpoint next to the runs ingest URL."""
    return post_url.rstrip("/") + "/signatures"


def fetch_signatures(url: str, api_key: str) -> dict[str, dict] | None:
    """Current run per UKO code for every UKO with an active operational user (signature and period null before
    its first run); None when the backend cannot be read, so every UKO runs."""
    request = urllib.request.Request(url, headers={"X-Api-Key": api_key})
    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            rows = json.loads(response.read())
    except (urllib.error.URLError, TimeoutError, ValueError):
        return None
    return {row["ukoCode"]: row for row in rows}
