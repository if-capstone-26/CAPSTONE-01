"""LLM summary and recommendations per UKO (#77).

inputs (code computes every number) -> prompt -> model (Ollama, schema-constrained) -> validate -> retry ->
template fallback -> backend ingestion (POST /api/ingest/runs with ukoCode).
"""
