
from datetime import datetime, timezone

from sqlalchemy import (
    Column,
    Integer,
    String,
    Text,
    DateTime,
    JSON,
    ForeignKey,
    Index,
)

from app.database import Base


class Incident(Base):
    __tablename__ = "incidents"

    id = Column(Integer, primary_key=True, index=True)

    # Alert information
    alert_name = Column(String(255), nullable=False)
    status = Column(String(50), nullable=False)
    severity = Column(String(50), default="unspecified")
    service = Column(String(255), default="unknown")

    # Incident description
    summary = Column(Text, nullable=True)
    description = Column(Text, nullable=True)

    # Unique alert identification
    fingerprint = Column(String(255), nullable=False, index=True)

    # Incident timestamps
    starts_at = Column(DateTime(timezone=True), nullable=True)
    ends_at = Column(DateTime(timezone=True), nullable=True)

    # Grafana labels
    labels = Column(JSON, nullable=True)

    # Incident lifecycle management
    assigned_to = Column(String(255), nullable=True)

    acknowledged_at = Column(
        DateTime(timezone=True),
        nullable=True,
    )

    resolution_note = Column(Text, nullable=True)

    # Database creation timestamp
    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )

class IncidentEvent(Base):
    __tablename__ = "incident_events"

    id = Column(Integer, primary_key=True, index=True)

    incident_id = Column(
        Integer,
        ForeignKey("incidents.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    event_type = Column(String(50), nullable=False)

    description = Column(Text, nullable=False)

    performed_by = Column(
        String(255),
        nullable=True,
    )

    created_at = Column(
        DateTime(timezone=True),
        default=lambda: datetime.now(timezone.utc),
        nullable=False,
    )
