from collections import deque
from sqlalchemy import text
from datetime import datetime, timezone
from typing import Deque, Dict, Any
from fastapi.middleware.cors import CORSMiddleware
from app.database import engine, Base, SessionLocal
from contextlib import asynccontextmanager
import time

import asyncio
import hashlib
import json

from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import Response, JSONResponse

from prometheus_client import (
    Counter,
    Gauge,
    Histogram,
    generate_latest,
    CONTENT_TYPE_LATEST,
)

from app import models
from app.ai_service import analyze_incident


# ==================================================
# 1. APPLICATION INITIALIZATION
# ==================================================


def update_service_metrics():
    # API is considered healthy while this application is running.
    api_start = time.perf_counter()
    service_up.labels(service="api").set(1)

    api_elapsed = (time.perf_counter() - api_start) * 1000
    service_response_time.labels(service="api").set(
        round(api_elapsed, 2)
    )

    # Check PostgreSQL connectivity.
    db_start = time.perf_counter()

    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))

        db_status = 1

    except Exception:
        db_status = 0

    db_elapsed = (time.perf_counter() - db_start) * 1000

    service_up.labels(service="database").set(db_status)
    service_response_time.labels(service="database").set(
        round(db_elapsed, 2)
    )


async def service_monitor_loop():
    while True:
        await asyncio.to_thread(update_service_metrics)
        await asyncio.sleep(15)


@asynccontextmanager
async def lifespan(app: FastAPI):
    monitor_task = asyncio.create_task(service_monitor_loop())

    try:
        yield
    finally:
        monitor_task.cancel()

        try:
            await monitor_task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="ReliabilityIQ API",
    description="MVP for application telemetry and evidence-based incident detection.",
    version="0.1.0",
    lifespan=lifespan,
)

Base.metadata.create_all(bind=engine)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==================================================
# 2. PROMETHEUS METRICS
# ==================================================

REQUESTS = Counter(
    "reliabilityiq_http_requests_total",
    "Total HTTP requests handled",
    ["method", "path", "status"],
)

LATENCY = Histogram(
    "reliabilityiq_http_request_duration_seconds",
    "HTTP request latency in seconds",
    ["method", "path"],
)

ERRORS = Counter(
    "reliabilityiq_demo_errors_total",
    "Demo errors deliberately triggered",
    ["kind"],
)
service_up = Gauge(
    "reliabilityiq_service_up",
    "Whether a monitored service is healthy",
    ["service"],
)

service_response_time = Gauge(
    "reliabilityiq_service_response_time_ms",
    "Service health check response time in milliseconds",
    ["service"],
)

# ==================================================
# INCIDENT ACTIVITY HISTORY HELPER
# ==================================================

def record_incident_event(
    db,
    incident_id: int,
    event_type: str,
    description: str,
    performed_by: str = "System",
):
    event = models.IncidentEvent(
        incident_id=incident_id,
        event_type=event_type,
        description=description,
        performed_by=performed_by,
    )

    db.add(event)

# ==================================================
# 3. IN-MEMORY EVENT BUFFER
# ==================================================

recent_events: Deque[Dict[str, Any]] = deque(maxlen=500)


# ==================================================
# 4. REQUEST MONITORING MIDDLEWARE
# ==================================================

@app.middleware("http")
async def observe_requests(request: Request, call_next):
    started = time.perf_counter()
    status = 500

    try:
        response = await call_next(request)
        status = response.status_code
        return response

    except Exception:
        status = 500
        raise

    finally:
        elapsed = time.perf_counter() - started
        path = request.url.path

        REQUESTS.labels(
            request.method,
            path,
            str(status),
        ).inc()

        LATENCY.labels(
            request.method,
            path,
        ).observe(elapsed)

        recent_events.append({
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "method": request.method,
            "path": path,
            "status": status,
            "duration_ms": round(elapsed * 1000, 2),
        })


# ==================================================
# 5. BASIC APPLICATION ENDPOINTS
# ==================================================

@app.get("/")
def root():
    return {
        "name": "ReliabilityIQ",
        "version": "0.1.0",
        "docs": "/docs",
    }


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/services/health")
def services_health():
    api_start = time.perf_counter()

    services = {
        "api": {
            "status": "healthy",
            "response_time_ms": 0,
        },
        "database": {
            "status": "unknown",
            "response_time_ms": None,
        },
    }

    # Check PostgreSQL connectivity
    db_start = time.perf_counter()

    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))

        db_elapsed = (time.perf_counter() - db_start) * 1000

        services["database"]["status"] = "healthy"
        services["database"]["response_time_ms"] = round(
            db_elapsed, 2
        )

    except Exception:
        db_elapsed = (time.perf_counter() - db_start) * 1000

        services["database"]["status"] = "unhealthy"
        services["database"]["response_time_ms"] = round(
            db_elapsed, 2
        )

    # Calculate API health-check processing time
    api_elapsed = (time.perf_counter() - api_start) * 1000

    services["api"]["response_time_ms"] = round(
        api_elapsed, 2
    )

    # Update Prometheus metrics
    for service_name, service_data in services.items():
        is_healthy = service_data["status"] == "healthy"

        service_up.labels(service=service_name).set(
            1 if is_healthy else 0
        )

        service_response_time.labels(
            service=service_name
        ).set(service_data["response_time_ms"])

    overall_status = (
        "healthy"
        if all(
            service["status"] == "healthy"
            for service in services.values()
        )
        else "degraded"
    )

    return {
        "status": overall_status,
        "services": services,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/metrics")
def metrics():
    return Response(
        generate_latest(),
        media_type=CONTENT_TYPE_LATEST,
    )


# ==================================================
# 6. DEMO ENDPOINTS
# ==================================================

@app.get("/demo/ok")
def demo_ok():
    return {
        "message": "This request succeeded."
    }


@app.get("/demo/slow")
async def demo_slow():
    await asyncio.sleep(2.5)

    return {
        "message": "Slow endpoint completed.",
        "delay_seconds": 2.5,
    }


@app.get("/demo/error")
def demo_error():
    ERRORS.labels("http_500").inc()

    recent_events.append({
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "kind": "demo_error",
        "path": "/demo/error",
        "status": 500,
        "duration_ms": 0,
    })

    return JSONResponse(
        status_code=500,
        content={
            "error": "Intentional demo failure",
            "hint": "This endpoint is for local testing only.",
        },
    )


# ==================================================
# 7. RECENT EVENTS ENDPOINT
# ==================================================

@app.get("/events/recent")
def recent():
    return {
        "count": len(recent_events),
        "events": list(recent_events)[-100:],
    }


# ==================================================
# 8. RULE-BASED INCIDENT EVALUATION
# ==================================================

@app.get("/incidents/evaluate")
def evaluate_incidents():
    """Evaluate recent events using explainable baseline rules."""

    events = list(recent_events)
    findings = []

    # Detect HTTP 5xx errors.
    error_events = [
        event for event in events
        if event.get("status", 200) >= 500
    ]

    if len(error_events) >= 3:
        findings.append({
            "incident_type": "elevated_server_errors",
            "severity": (
                "high" if len(error_events) >= 10 else "medium"
            ),
            "summary": (
                f"Observed {len(error_events)} HTTP 5xx "
                "events in the recent event buffer."
            ),
            "evidence": [
                f"{event.get('path')} returned status {event.get('status')}"
                for event in error_events[-5:]
            ],
            "recommended_checks": [
                "Inspect application logs around the incident timestamps.",
                "Compare the error onset with the most recent deployment.",
                "Check dependent services and database connectivity.",
            ],
            "confidence": "rule-based signal; root cause not confirmed",
        })

    # Detect slow requests.
    slow_events = [
        event for event in events
        if event.get("duration_ms", 0) >= 1000
    ]

    if len(slow_events) >= 3:
        findings.append({
            "incident_type": "elevated_request_latency",
            "severity": "medium",
            "summary": (
                f"Observed {len(slow_events)} requests "
                "taking at least 1,000 ms."
            ),
            "evidence": [
                f"{event.get('path')} took {event.get('duration_ms')} ms"
                for event in slow_events[-5:]
            ],
            "recommended_checks": [
                "Inspect traces to identify which dependency consumed the time.",
                "Check CPU, memory, and database latency.",
                "Compare latency before and after recent changes.",
            ],
            "confidence": "rule-based signal; root cause not confirmed",
        })

    return {
        "evaluated_at": datetime.now(timezone.utc).isoformat(),
        "events_considered": len(events),
        "incident_count": len(findings),
        "incidents": findings,
        "note": (
            "This MVP uses local in-memory events. "
            "Restarting the container clears them."
        ),
    }


# ==================================================
# 9. INCIDENT HISTORY WITH PAGINATION
# ==================================================

@app.get("/incidents")
def get_incidents(
    limit: int = 50,
    skip: int = 0,
):
    """Retrieve incidents from PostgreSQL with pagination."""

    db = SessionLocal()

    try:
        limit = max(1, min(limit, 100))
        skip = max(0, skip)

        total = db.query(models.Incident).count()

        incidents = (
            db.query(models.Incident)
            .order_by(models.Incident.created_at.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )

        return {
            "total": total,
            "count": len(incidents),
            "limit": limit,
            "skip": skip,
            "incidents": [
                {
                    "id": incident.id,
                    "alert_name": incident.alert_name,
                    "status": incident.status,
                    "severity": incident.severity,
                    "service": incident.service,
                    "summary": incident.summary,
                    "description": incident.description,
                    "fingerprint": incident.fingerprint,
                    "starts_at": (
                        incident.starts_at.isoformat()
                        if incident.starts_at else None
                    ),
                    "ends_at": (
                        incident.ends_at.isoformat()
                        if incident.ends_at else None
                    ),
                    "assigned_to": incident.assigned_to,
                    "acknowledged_at": (
                        incident.acknowledged_at.isoformat()
                        if incident.acknowledged_at else None
                    ),
                    "resolution_note": incident.resolution_note,
                    "created_at": incident.created_at.isoformat(),
                    "labels": incident.labels,
                }
                for incident in incidents
            ],
        }

    finally:
        db.close()


# ==================================================
# 10. INCIDENT FILTERING WITH PAGINATION
# ==================================================

@app.get("/incidents/filter")
def filter_incidents(
    status: str = None,
    severity: str = None,
    service: str = None,
    limit: int = 50,
    skip: int = 0,
):
    """Filter incidents with pagination and lifecycle information."""

    db = SessionLocal()

    try:
        limit = max(1, min(limit, 100))
        skip = max(0, skip)

        query = db.query(models.Incident)

        if status:
            query = query.filter(
                models.Incident.status == status
            )

        if severity:
            query = query.filter(
                models.Incident.severity == severity
            )

        if service:
            query = query.filter(
                models.Incident.service == service
            )

        total = query.count()

        incidents = (
            query
            .order_by(models.Incident.created_at.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )

        return {
            "total": total,
            "count": len(incidents),
            "limit": limit,
            "skip": skip,
            "filters": {
                "status": status,
                "severity": severity,
                "service": service,
            },
            "incidents": [
                {
                    "id": incident.id,
                    "alert_name": incident.alert_name,
                    "status": incident.status,
                    "severity": incident.severity,
                    "service": incident.service,
                    "summary": incident.summary,
                    "description": incident.description,
                    "assigned_to": incident.assigned_to,
                    "acknowledged_at": (
                        incident.acknowledged_at.isoformat()
                        if incident.acknowledged_at else None
                    ),
                    "resolution_note": incident.resolution_note,
                    "created_at": incident.created_at.isoformat(),
                    "ends_at": (
                        incident.ends_at.isoformat()
                        if incident.ends_at else None
                    ),
                }
                for incident in incidents
            ],
        }

    finally:
        db.close()


# ==================================================
# 11. INCIDENT LIFECYCLE MANAGEMENT
# ==================================================

@app.post("/incidents/{incident_id}/acknowledge")
def acknowledge_incident(incident_id: int):
    """Acknowledge an incident and record the acknowledgement time."""

    db = SessionLocal()

    try:
        incident = (
            db.query(models.Incident)
            .filter(models.Incident.id == incident_id)
            .first()
        )

        if incident is None:
            raise HTTPException(
                status_code=404,
                detail="Incident not found",
            )

        if incident.status == "resolved":
            raise HTTPException(
                status_code=409,
                detail="A resolved incident cannot be acknowledged",
            )

        incident.status = "acknowledged"
        incident.acknowledged_at = datetime.now(timezone.utc)
        record_incident_event(
         db,
        incident.id,
        "acknowledged",
        "Incident acknowledged",
         "Saquib Hussain",
)

        db.commit()
        db.refresh(incident)

        return {
            "message": "Incident acknowledged successfully",
            "incident_id": incident.id,
            "status": incident.status,
            "acknowledged_at": incident.acknowledged_at.isoformat(),
        }

    finally:
        db.close()


@app.post("/incidents/{incident_id}/assign")
def assign_incident(
    incident_id: int,
    assigned_to: str,
):
    """Assign an incident to an engineer."""

    db = SessionLocal()

    try:
        incident = (
            db.query(models.Incident)
            .filter(models.Incident.id == incident_id)
            .first()
        )

        if incident is None:
            raise HTTPException(
                status_code=404,
                detail="Incident not found",
            )

        assigned_to = assigned_to.strip()

        if not assigned_to:
            raise HTTPException(
                status_code=400,
                detail="Engineer name cannot be empty",
            )

        incident.assigned_to = assigned_to
        record_incident_event(
            db,
            incident.id,
            "assigned",
            f"Incident assigned to {assigned_to}",
            "Dashboard User",
        )

        db.commit()
        db.refresh(incident)

        return {
            "message": "Incident assigned successfully",
            "incident_id": incident.id,
            "assigned_to": incident.assigned_to,
            "status": incident.status,
        }

    finally:
        db.close()


@app.post("/incidents/{incident_id}/resolve")
def resolve_incident(
    incident_id: int,
    resolution_note: str,
):
    """Resolve an incident and store the resolution notes."""

    db = SessionLocal()

    try:
        incident = (
            db.query(models.Incident)
            .filter(models.Incident.id == incident_id)
            .first()
        )

        if incident is None:
            raise HTTPException(
                status_code=404,
                detail="Incident not found",
            )

        resolution_note = resolution_note.strip()

        if not resolution_note:
            raise HTTPException(
                status_code=400,
                detail="Resolution note cannot be empty",
            )

        incident.status = "resolved"
        incident.resolution_note = resolution_note
        incident.ends_at = datetime.now(timezone.utc)
        record_incident_event(
            db,
            incident.id,
            "resolved",
            f"Incident resolved: {resolution_note}",
            "Dashboard User",
        )

        db.commit()
        db.refresh(incident)

        return {
            "message": "Incident resolved successfully",
            "incident_id": incident.id,
            "status": incident.status,
            "resolution_note": incident.resolution_note,
            "ends_at": incident.ends_at.isoformat(),
        }

    finally:
        db.close()


@app.post("/incidents/{incident_id}/analyze")
async def analyze_incident_endpoint(incident_id: int):
    """Generate AI analysis for an existing incident."""

    db = SessionLocal()

    try:
        incident = (
            db.query(models.Incident)
            .filter(models.Incident.id == incident_id)
            .first()
        )

        if not incident:
            raise HTTPException(
                status_code=404,
                detail="Incident not found",
            )

        incident_data = {
            "id": incident.id,
            "alert_name": incident.alert_name,
            "status": incident.status,
            "severity": incident.severity,
            "service": incident.service,
            "summary": incident.summary,
            "description": incident.description,
            "labels": incident.labels,
            "created_at": incident.created_at,
        }

        result = await asyncio.to_thread(
            analyze_incident,
            incident_data,
        )

        return {
            "incident_id": incident.id,
            "incident_name": incident.alert_name,
            "ai_analysis": result,
        }

    except RuntimeError as exc:
        raise HTTPException(
            status_code=502,
            detail=str(exc),
        )

    finally:
        db.close()

# ==================================================
# 12. INDIVIDUAL INCIDENT DETAILS
# ==================================================

@app.get("/incidents/{incident_id}")
def get_incident(incident_id: int):
    """Retrieve complete incident details using its database ID."""

    db = SessionLocal()

    try:
        incident = (
            db.query(models.Incident)
            .filter(models.Incident.id == incident_id)
            .first()
        )

        if incident is None:
            raise HTTPException(
                status_code=404,
                detail="Incident not found",
            )

        return {
            "id": incident.id,
            "alert_name": incident.alert_name,
            "status": incident.status,
            "severity": incident.severity,
            "service": incident.service,
            "summary": incident.summary,
            "description": incident.description,
            "fingerprint": incident.fingerprint,
            "starts_at": (
                incident.starts_at.isoformat()
                if incident.starts_at else None
            ),
            "ends_at": (
                incident.ends_at.isoformat()
                if incident.ends_at else None
            ),
            "assigned_to": incident.assigned_to,
            "acknowledged_at": (
                incident.acknowledged_at.isoformat()
                if incident.acknowledged_at else None
            ),
            "resolution_note": incident.resolution_note,
            "created_at": incident.created_at.isoformat(),
            "labels": incident.labels,
        }

    finally:
        db.close()
        
@app.get("/incidents/{incident_id}/events")
def get_incident_events(incident_id: int):
    """Retrieve the activity history of an incident."""

    db = SessionLocal()

    try:
        incident = (
            db.query(models.Incident)
            .filter(models.Incident.id == incident_id)
            .first()
        )

        if incident is None:
            raise HTTPException(
                status_code=404,
                detail="Incident not found",
            )

        events = (
            db.query(models.IncidentEvent)
            .filter(models.IncidentEvent.incident_id == incident_id)
            .order_by(
                models.IncidentEvent.created_at.asc(),
                models.IncidentEvent.id.asc(),
            )
            .all()
        )

        return {
            "incident_id": incident_id,
            "total_events": len(events),
            "events": [
                {
                    "id": event.id,
                    "event_type": event.event_type,
                    "description": event.description,
                    "performed_by": event.performed_by,
                    "created_at": event.created_at.isoformat(),
                }
                for event in events
            ],
        }

    finally:
        db.close()


# ==================================================
# 13. GRAFANA TIMESTAMP CONVERSION
# ==================================================

def parse_grafana_time(value):
    """Convert Grafana ISO timestamps to timezone-aware datetimes."""

    if not value or value.startswith("0001-01-01"):
        return None

    return datetime.fromisoformat(
        value.replace("Z", "+00:00")
    )


# ==================================================
# 14. GRAFANA WEBHOOK AND POSTGRESQL PERSISTENCE
# ==================================================

@app.post("/webhooks/grafana")
async def grafana_webhook(request: Request):
    """Receive Grafana alerts and persist incidents in PostgreSQL."""

    try:
        payload = await request.json()
    except Exception:
        return JSONResponse(
            status_code=400,
            content={"error": "Invalid JSON payload"},
        )

    alerts = payload.get("alerts", [])

    if not isinstance(alerts, list):
        return JSONResponse(
            status_code=400,
            content={"error": "The alerts field must be a list"},
        )

    db = SessionLocal()

    created_count = 0
    updated_count = 0

    try:
        for alert in alerts:
            labels = alert.get("labels") or {}
            annotations = alert.get("annotations") or {}

            alert_name = labels.get("alertname", "unknown")
            service = labels.get("service", "unknown")

            fingerprint = alert.get("fingerprint")

            # Generate a stable fallback fingerprint.
            if not fingerprint:
                fingerprint_data = json.dumps(
                    {
                        "alert_name": alert_name,
                        "labels": labels,
                    },
                    sort_keys=True,
                )

                fingerprint = hashlib.sha256(
                    fingerprint_data.encode()
                ).hexdigest()

            status = alert.get("status", "unknown")

            starts_at = parse_grafana_time(
                alert.get("startsAt")
            )

            ends_at = parse_grafana_time(
                alert.get("endsAt")
            )

            # Find an existing incident using its fingerprint.
            incident = (
                db.query(models.Incident)
                .filter(
                    models.Incident.fingerprint == fingerprint
                )
                .first()
            )

            if incident:
                # Capture the previous incident status.
                previous_status = (
                    incident.status or "unknown"
                ).lower()

                new_status = (status or "unknown").lower()

                # Update the existing incident.
                incident.status = status
                incident.severity = labels.get(
                    "severity",
                    incident.severity,
                )
                incident.service = service
                incident.summary = annotations.get(
                    "summary",
                    incident.summary,
                )
                incident.description = annotations.get(
                    "description",
                    incident.description,
                )
                incident.starts_at = starts_at
                incident.ends_at = ends_at
                incident.labels = labels

                # Record only genuine status changes.
                if previous_status != new_status:
                    record_incident_event(
                        db,
                        incident.id,
                        "status_changed",
                        (
                            f"Incident status changed from "
                            f"{previous_status} to {new_status}"
                        ),
                        "Grafana",
                    )

                updated_count += 1

            else:
                # Create a new incident.
                incident = models.Incident(
                    alert_name=alert_name,
                    status=status,
                    severity=labels.get(
                        "severity",
                        "unspecified",
                    ),
                    service=service,
                    summary=annotations.get("summary", ""),
                    description=annotations.get("description", ""),
                    fingerprint=fingerprint,
                    starts_at=starts_at,
                    ends_at=ends_at,
                    labels=labels,
                )

                db.add(incident)

                # Generate the incident ID before recording its activity.
                db.flush()

                # Record incident creation in the audit trail.
                record_incident_event(
                    db,
                    incident.id,
                    "created",
                    f"Incident created from Grafana alert: {alert_name}",
                    "Grafana",
                )

                created_count += 1

            # Preserve existing in-memory event tracking.
            recent_events.append({
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "source": "grafana",
                "kind": "grafana_alert",
                "alert_name": alert_name,
                "state": status,
                "severity": labels.get(
                    "severity",
                    "unspecified",
                ),
                "service": service,
                "summary": annotations.get("summary", ""),
                "description": annotations.get("description", ""),
                "fingerprint": fingerprint,
                "starts_at": alert.get("startsAt", ""),
                "ends_at": alert.get("endsAt", ""),
                "labels": labels,
            })

        db.commit()

        return {
            "status": "accepted",
            "alerts_received": len(alerts),
            "incidents_created": created_count,
            "incidents_updated": updated_count,
            "message": "Grafana alerts persisted in PostgreSQL",
        }

    except Exception as exc:
        db.rollback()

        return JSONResponse(
            status_code=500,
            content={
                "error": "Failed to persist Grafana alerts",
                "detail": str(exc),
            },
        )

    finally:
        db.close()

