# ReliabilityIQ — AI-Powered Software Reliability Platform

A local-first portfolio project that demonstrates application monitoring, fault injection,
incident detection, and evidence-based diagnosis. This is an MVP scaffold, not a production
incident-management system.

## MVP features
- FastAPI application with health, metrics, and demo fault endpoints
- Prometheus metrics for request counts and latency
- Simple rule-based incident detection endpoint
- Docker Compose setup for the app, Prometheus, and Grafana
- Example dashboard provisioning can be added in the next milestone

## Requirements
- Docker Desktop with Docker Compose, or Python 3.10+
- Windows users can run these commands in PowerShell from this folder.

## Run with Docker
```bash
docker compose up --build
```
Then open:
- API health: http://localhost:8000/health
- API docs: http://localhost:8000/docs
- Prometheus: http://localhost:9090
- Grafana: http://localhost:3000 (default demo credentials: admin / admin)

## Run locally without Docker
```bash
py -3.10 -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload
```

## Demo endpoints
- `GET /health` — service health
- `GET /metrics` — Prometheus metrics
- `GET /demo/ok` — successful request
- `GET /demo/slow` — deliberately slow request
- `GET /demo/error` — deliberately returns HTTP 500
- `GET /incidents/evaluate` — evaluates recent in-memory metrics and returns rule-based findings

Generate demo traffic in PowerShell:
```powershell
1..20 | ForEach-Object { try { Invoke-WebRequest http://localhost:8000/demo/error -UseBasicParsing | Out-Null } catch {} }
1..10 | ForEach-Object { Invoke-WebRequest http://localhost:8000/demo/slow -UseBasicParsing | Out-Null }
Invoke-RestMethod http://localhost:8000/incidents/evaluate
```

## Roadmap
1. Instrument services and reliable incident detection (current scaffold)
2. Add a second service and OpenTelemetry traces
3. Persist incidents in PostgreSQL
4. Build a React dashboard
5. Add an LLM investigator that must cite log/metric evidence
6. Add GitHub Actions CI, tests, security scans, and deployment docs

## Safety
Fault endpoints are intentionally for local demonstration only. Do not expose them to the public internet.
