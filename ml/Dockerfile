FROM python:3.12-slim
WORKDIR /app
COPY requirements-ews.txt ./
RUN pip install --no-cache-dir -r requirements-ews.txt
COPY scripts ./scripts
USER nobody
CMD ["python", "scripts/run_ews.py", "--report", "/tmp/ews_evaluation.md"]
