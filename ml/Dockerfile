FROM python:3.12-slim
WORKDIR /app
# One image for the ews, clustering and llm jobs (the LLM itself runs in the ollama service).
COPY requirements.txt requirements-ews.txt requirements-clustering.txt requirements-llm.txt ./
RUN pip install --no-cache-dir -r requirements-llm.txt
COPY scripts ./scripts
COPY models ./models
# Operational playbook (#108) the LLM recommendations come from, and the source list it is checked against.
COPY playbook ./playbook
COPY corpus/manifest.csv ./corpus/manifest.csv
USER nobody
CMD ["python", "scripts/run_ews.py", "--report", "/tmp/ews_evaluation.md"]
