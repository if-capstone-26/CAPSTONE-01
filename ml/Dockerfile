FROM python:3.12-slim
# requirements-ews.txt for the EWS job; the llm job builds with requirements-llm.txt (adds the clustering).
ARG REQUIREMENTS=requirements-ews.txt
WORKDIR /app
COPY requirements*.txt ./
RUN pip install --no-cache-dir -r ${REQUIREMENTS}
COPY scripts ./scripts
COPY models ./models
USER nobody
CMD ["python", "scripts/run_ews.py", "--report", "/tmp/ews_evaluation.md"]
