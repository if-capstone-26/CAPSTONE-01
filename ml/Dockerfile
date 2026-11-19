FROM python:3.12-slim
WORKDIR /app
# One image for the ews, clustering and llm jobs (the LLM itself runs in the ollama service).
COPY requirements.txt requirements-ews.txt requirements-clustering.txt ./
RUN pip install --no-cache-dir -r requirements-ews.txt -r requirements-clustering.txt
COPY scripts ./scripts
COPY models ./models
USER nobody
CMD ["python", "scripts/run_ews.py", "--report", "/tmp/ews_evaluation.md"]
