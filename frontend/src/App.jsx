
import { useEffect, useState } from "react";

import {
    getIncidents,
    getIncidentEvents,
    acknowledgeIncident,
    assignIncident,
    resolveIncident,
    analyzeIncident,
} from "./api";
import {
    Activity,
    AlertCircle,
    AlertTriangle,
    BarChart3,
    Bell,
    CheckCircle2,
    ChevronDown,
    CircleDot,
    Clock3,
    LayoutDashboard,
    Search,
    Server,
    Settings,
    ShieldCheck,
    Users,
    Zap,
    RefreshCw,
    History,
    UserCheck,
    Check,
} from "lucide-react";

import "./App.css";

function App() {
    const [incidents, setIncidents] = useState([]);
    const [selectedIncident, setSelectedIncident] = useState(null);

    const [events, setEvents] = useState([]);
    const [eventsLoading, setEventsLoading] = useState(false);
    // AI INCIDENT COPILOT
    const [aiAnalysis, setAiAnalysis] = useState(null);
    const [aiLoading, setAiLoading] = useState(false);
    const [aiError, setAiError] = useState("");

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [actionLoading, setActionLoading] = useState(false);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("all");
    const [severityFilter, setSeverityFilter] = useState("all");
    const [sortOrder, setSortOrder] = useState("severity");
    const [dateFilter, setDateFilter] = useState("all");
    // ==========================================
    // LOAD INCIDENTS
    // ==========================================

    async function loadIncidents() {
        try {
            setLoading(true);
            setError("");

            const data = await getIncidents();

            setIncidents(data);

            setSelectedIncident((current) => {
                if (!current) {
                    return data[0] || null;
                }

                return (
                    data.find((item) => item.id === current.id) ||
                    data[0] ||
                    null
                );
            });

            return data;
        } catch (err) {
            setError(err.message || "Failed to load incidents.");
            return [];
        } finally {
            setLoading(false);
        }
    }

    // ==========================================
    // LOAD INCIDENT ACTIVITY HISTORY
    // ==========================================

    async function loadEvents(incidentId) {
        if (!incidentId) {
            setEvents([]);
            return;
        }

        try {
            setEventsLoading(true);

            const data = await getIncidentEvents(incidentId);

            setEvents(data.events || []);
        } catch (err) {
            setError(
                err.message || "Failed to load incident activity history."
            );

            setEvents([]);
        } finally {
            setEventsLoading(false);
        }
    }
    // ==========================================
    // AI INCIDENT ANALYSIS
    // ==========================================

    async function handleAnalyzeIncident() {
        if (!selectedIncident?.id) return;

        try {
            setAiLoading(true);
            setAiError("");
            setAiAnalysis(null);

            const result = await analyzeIncident(selectedIncident.id);

            setAiAnalysis(result.ai_analysis);

        } catch (err) {
            setAiError(
                err.message || "Failed to generate AI incident analysis."
            );
        } finally {
            setAiLoading(false);
        }
    }

    // Initial incident loading
    useEffect(() => {
        loadIncidents();
    }, []);

    // Automatically refresh incidents and activity history every 30 seconds
    useEffect(() => {
        const refreshInterval = setInterval(async () => {
            const updatedIncidents = await loadIncidents();

            if (selectedIncident?.id) {
                await loadEvents(selectedIncident.id);
            }
        }, 30000);

        return () => clearInterval(refreshInterval);
    }, [selectedIncident?.id]);


    // Load activity whenever a different incident is selected
    useEffect(() => {
        if (selectedIncident?.id) {
            loadEvents(selectedIncident.id);
        } else {
            setEvents([]);
        }
    }, [selectedIncident?.id]);

    // ==========================================
    // INCIDENT ACTION HANDLER
    // ==========================================

    async function handleAction(action, incidentId) {
        try {
            setActionLoading(true);
            setError("");

            await action();

            await loadIncidents();

            // Refresh activity after successful action
            await loadEvents(incidentId);
        } catch (err) {
            setError(err.message || "Incident action failed.");
        } finally {
            setActionLoading(false);
        }
    }


    // ==========================================
    // ASSIGN INCIDENT
    // ==========================================

    async function handleAssign(incident) {
        const assignedTo = window.prompt(
            "Enter the engineer's name:",
            incident.assigned_to || ""
        );

        if (!assignedTo || !assignedTo.trim()) return;

        await handleAction(
            () => assignIncident(incident.id, assignedTo.trim()),
            incident.id
        );
    }

    // ==========================================
    // RESOLVE INCIDENT
    // ==========================================

    async function handleResolve(incident) {
        const note = window.prompt(
            "Enter the resolution note:"
        );

        if (!note || !note.trim()) return;

        await handleAction(
            () => resolveIncident(incident.id, note.trim()),
            incident.id
        );
    }

    // ==========================================
    // DASHBOARD METRICS
    // ==========================================

    const totalIncidents = incidents.length;

    const firingCount = incidents.filter(
        (item) => item.status?.toLowerCase() === "firing"
    ).length;

    const acknowledgedCount = incidents.filter(
        (item) => item.status?.toLowerCase() === "acknowledged"
    ).length;

    const resolvedCount = incidents.filter(
        (item) => item.status?.toLowerCase() === "resolved"
    ).length;

    // ==========================================
    // SEARCH, FILTERING AND SORTING
    // ==========================================

    const filteredIncidents = incidents.filter((incident) => {
        const searchText = search.toLowerCase();

        const matchesSearch =
            String(incident.id).includes(searchText) ||
            (incident.alert_name || "").toLowerCase().includes(searchText) ||
            (incident.service || "").toLowerCase().includes(searchText);

        const matchesStatus =
            statusFilter === "all" ||
            incident.status?.toLowerCase() === statusFilter;

        const matchesSeverity =
            severityFilter === "all" ||
            incident.severity?.toLowerCase() === severityFilter;

        const incidentDate = new Date(incident.created_at);
        const now = new Date();
        const sevenDaysAgo = new Date(
            now.getTime() - 7 * 24 * 60 * 60 * 1000
        );
        const thirtyDaysAgo = new Date(
            now.getTime() - 30 * 24 * 60 * 60 * 1000
        );

        const matchesDate =
            !Number.isNaN(incidentDate.getTime()) &&
            (
                dateFilter === "all" ||
                (dateFilter === "today" &&
                    incidentDate.toDateString() === now.toDateString()) ||
                (dateFilter === "7days" &&
                    incidentDate >= sevenDaysAgo &&
                    incidentDate <= now) ||
                (dateFilter === "30days" &&
                    incidentDate >= thirtyDaysAgo &&
                    incidentDate <= now)
            );

        return (
            matchesSearch &&
            matchesStatus &&
            matchesSeverity &&
            matchesDate
        );
    });

    const severityPriority = {
        critical: 1,
        high: 2,
        warning: 3,
        medium: 4,
        low: 5,
    };

    const sortedIncidents = [...filteredIncidents].sort((a, b) => {
        if (sortOrder === "severity") {
            return (
                (severityPriority[a.severity?.toLowerCase()] ?? 99) -
                (severityPriority[b.severity?.toLowerCase()] ?? 99)
            );
        }

        if (sortOrder === "newest") {
            return new Date(b.created_at) - new Date(a.created_at);
        }

        if (sortOrder === "oldest") {
            return new Date(a.created_at) - new Date(b.created_at);
        }

        return 0;
    });




    // ==========================================
    // DATE FORMATTER
    // ==========================================

    function formatDate(value) {
        if (!value) return "—";

        const date = new Date(value);

        if (Number.isNaN(date.getTime())) return "—";

        return date.toLocaleString();
    }

    // ==========================================
    // EVENT ICON
    // ==========================================


    function getEventIcon(eventType) {
        switch (eventType?.toLowerCase()) {
            case "acknowledged":
                return <CheckCircle2 size={17} />;

            case "assigned":
                return <UserCheck size={17} />;

            case "resolved":
                return <Check size={17} />;

            case "created":
                return <Activity size={17} />;

            case "status_changed":
                return <RefreshCw size={17} />;

            default:
                return <History size={17} />;
        }
    }

    function getEventLabel(eventType) {
        const labels = {
            created: "Incident Created",
            acknowledged: "Incident Acknowledged",
            assigned: "Incident Assigned",
            resolved: "Incident Resolved",
            status_changed: "Status Changed",
        };

        return labels[eventType?.toLowerCase()] || "Incident Activity";
    }

    function getStatusTransition(description) {
        const match = description?.match(
            /changed from (.+?) to (.+)$/i
        );

        if (!match) return null;

        return {
            previous: match[1],
            current: match[2],
        };
    }

    // ==========================================
    // RENDER DASHBOARD
    // ==========================================

    return (
        <div className="app-shell">

            {/* SIDEBAR */}

            <aside className="sidebar">

                <div className="brand">
                    <div className="brand-icon">
                        <Activity size={23} />
                    </div>

                    <div>
                        <h2>ReliabilityIQ</h2>
                        <span>OBSERVABILITY PLATFORM</span>
                    </div>
                </div>

                <div className="nav-label">WORKSPACE</div>

                <nav className="navigation">

                    <a className="nav-item active" href="#overview">
                        <LayoutDashboard size={18} />
                        Overview
                    </a>

                    <a className="nav-item" href="#incidents">
                        <AlertCircle size={18} />
                        Incidents
                        <span className="nav-count">{totalIncidents}</span>
                    </a>

                    <a className="nav-item" href="#services">
                        <Server size={18} />
                        Services
                    </a>

                    <a className="nav-item" href="#monitoring">
                        <BarChart3 size={18} />
                        Monitoring
                    </a>

                    <a className="nav-item" href="#activity">
                        <History size={18} />
                        Activity History
                    </a>

                    <a className="nav-item" href="#team">
                        <Users size={18} />
                        Team
                    </a>

                </nav>

                <div className="nav-label tools-label">SYSTEM</div>

                <nav className="navigation">

                    <a className="nav-item" href="#alerts">
                        <Bell size={18} />
                        Alert Rules
                    </a>

                    <a className="nav-item" href="#settings">
                        <Settings size={18} />
                        Settings
                    </a>

                </nav>

                <div className="sidebar-bottom">

                    <div className="system-status">
                        <span className="online-dot" />

                        <div>
                            <strong>System operational</strong>
                            <small>Monitoring active</small>
                        </div>
                    </div>

                    <div className="profile">
                        <div className="avatar">SH</div>

                        <div className="profile-info">
                            <strong>Saquib Hussain</strong>
                            <small>Administrator</small>
                        </div>

                        <ChevronDown size={16} />
                    </div>

                </div>

            </aside>

            {/* MAIN CONTENT */}

            <main className="main-content" id="overview">

                {/* TOP BAR */}

                <header className="topbar">

                    <div className="breadcrumb">
                        Workspace <span>/</span> <strong>Overview</strong>
                    </div>

                    <div className="topbar-actions">

                        <div className="search-box">
                            <Search size={16} />

                            <input
                                placeholder="Search incidents..."
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                            />

                            <kbd>⌘ K</kbd>
                        </div>

                        <button
                            className="icon-button"
                            aria-label="Notifications"
                        >
                            <Bell size={19} />
                        </button>

                        <div className="top-avatar">SH</div>

                    </div>

                </header>

                <section className="page-content">

                    {/* PAGE HEADING */}

                    <div className="page-heading">

                        <div>

                            <div className="eyebrow">
                                <span className="live-dot" />
                                LIVE OPERATIONS
                            </div>

                            <h1>Incident Overview</h1>

                            <p>
                                Monitor application health, investigate alerts and manage
                                incidents from one place.
                            </p>

                        </div>

                        <button
                            className="refresh-button"
                            onClick={loadIncidents}
                            disabled={loading}
                        >
                            <RefreshCw size={16} />
                            {loading ? "Refreshing..." : "Refresh dashboard"}
                        </button>

                    </div>

                    {/* ERROR MESSAGE */}

                    {error && (
                        <div className="error-message" role="alert">
                            {error}
                        </div>
                    )}

                    {/* METRIC CARDS */}

                    <div className="metrics-grid">

                        <MetricCard
                            title="Total Incidents"
                            value={totalIncidents}
                            detail="Across monitored services"
                            icon={<AlertCircle />}
                            color="blue"
                        />

                        <MetricCard
                            title="Firing"
                            value={firingCount}
                            detail="Requires investigation"
                            icon={<AlertTriangle />}
                            color="red"
                        />

                        <MetricCard
                            title="Acknowledged"
                            value={acknowledgedCount}
                            detail="Currently being handled"
                            icon={<Clock3 />}
                            color="orange"
                        />

                        <MetricCard
                            title="Resolved"
                            value={resolvedCount}
                            detail="Successfully recovered"
                            icon={<CheckCircle2 />}
                            color="green"
                        />

                    </div>
                    {/* INCIDENT ANALYTICS */}

                    <div className="info-card" style={{ marginBottom: "24px" }}>
                        <div className="card-heading">
                            <div>
                                <h3>Incident Trend</h3>
                                <p>Incidents created over the last 7 days</p>
                            </div>

                            <BarChart3 size={20} />
                        </div>

                        <IncidentTrendChart incidents={incidents} />
                    </div>

                    <div className="info-card" style={{ marginBottom: "24px" }}>
                        <div className="card-heading">
                            <div>
                                <h3>Severity Distribution</h3>
                                <p>Breakdown of incidents by severity level</p>
                            </div>

                            <AlertTriangle size={20} />
                        </div>

                        <SeverityDistributionChart incidents={incidents} />
                    </div>

                    {/* INCIDENT STATUS ANALYTICS */}

                    <div className="info-card" style={{ marginBottom: "24px" }}>
                        <div className="card-heading">
                            <div>
                                <h3>Incident Status Analytics</h3>
                                <p>Current lifecycle status of all incidents</p>
                            </div>

                            <Activity size={20} />
                        </div>

                        <IncidentStatusChart incidents={incidents} />
                    </div>


                    {/* RESOLUTION PERFORMANCE */}

                    <div className="info-card" style={{ marginBottom: "24px" }}>
                        <div className="card-heading">
                            <div>
                                <h3>Resolution Performance</h3>
                                <p>Incident resolution time analysis</p>
                            </div>

                            <Clock3 size={20} />
                        </div>

                        <ResolutionPerformanceChart incidents={incidents} />
                    </div>


                    {/* INCIDENT MANAGEMENT */}

                    <div className="section-heading">

                        <div>
                            <h2>Incident Management</h2>
                            <p>Review and manage recent system incidents.</p>
                        </div>
                        <div className="incident-filters">
                            <select
                                value={dateFilter}
                                onChange={(e) => setDateFilter(e.target.value)}
                            >
                                <option value="all">All dates</option>
                                <option value="today">Today</option>
                                <option value="7days">Last 7 days</option>
                                <option value="30days">Last 30 days</option>
                            </select>
                            <select
                                value={statusFilter}
                                onChange={(e) => setStatusFilter(e.target.value)}
                            >
                                <option value="all">All statuses</option>
                                <option value="firing">Firing</option>
                                <option value="acknowledged">Acknowledged</option>
                                <option value="resolved">Resolved</option>
                            </select>

                            <select
                                value={severityFilter}
                                onChange={(e) => setSeverityFilter(e.target.value)}
                            >
                                <option value="all">All severities</option>
                                <option value="critical">Critical</option>
                                <option value="high">High</option>
                                <option value="warning">Warning</option>
                                <option value="medium">Medium</option>
                                <option value="low">Low</option>
                            </select>

                            <select
                                value={sortOrder}
                                onChange={(e) => setSortOrder(e.target.value)}
                            >
                                <option value="severity">Highest Priority</option>
                                <option value="newest">Newest First</option>
                                <option value="oldest">Oldest First</option>
                            </select>
                        </div>

                    </div>

                    <div className="incident-table-wrapper" id="incidents">

                        <table className="incident-table">

                            <thead>
                                <tr>
                                    <th>INCIDENT</th>
                                    <th>SERVICE</th>
                                    <th>SEVERITY</th>
                                    <th>STATUS</th>
                                    <th>ASSIGNED TO</th>
                                    <th>CREATED</th>
                                    <th>ACTIONS</th>
                                </tr>
                            </thead>

                            <tbody>

                                {loading ? (

                                    <tr>
                                        <td colSpan="7">Loading incidents...</td>
                                    </tr>

                                ) : sortedIncidents.length === 0 ? (

                                    <tr>
                                        <td colSpan="7">
                                            {error
                                                ? "Unable to load incidents."
                                                : "No incidents found."}
                                        </td>
                                    </tr>

                                ) : (

                                    sortedIncidents.map((incident) => (

                                        <tr
                                            key={incident.id}
                                            onClick={() => setSelectedIncident(incident)}
                                            style={{
                                                cursor: "pointer",
                                                background:
                                                    selectedIncident?.id === incident.id
                                                        ? "#e3e8ef"
                                                        : undefined,
                                            }}
                                        >

                                            <td>
                                                <div className="incident-name">

                                                    <strong>{incident.alert_name}</strong>

                                                    <small>
                                                        INC-{String(incident.id).padStart(3, "0")}
                                                    </small>

                                                </div>
                                            </td>

                                            <td>{incident.service || "Unknown"}</td>

                                            <td>
                                                <SeverityBadge severity={incident.severity} />
                                            </td>

                                            <td>
                                                <StatusBadge status={incident.status} />
                                            </td>

                                            <td>{incident.assigned_to || "Unassigned"}</td>

                                            <td className="time-cell">
                                                {formatDate(incident.created_at)}
                                            </td>

                                            <td>

                                                <div
                                                    className="incident-actions"
                                                    onClick={(event) => event.stopPropagation()}
                                                >

                                                    {incident.status?.toLowerCase() === "firing" && (

                                                        <button
                                                            disabled={actionLoading}
                                                            onClick={() =>
                                                                handleAction(
                                                                    () => acknowledgeIncident(incident.id),
                                                                    incident.id
                                                                )
                                                            }
                                                        >
                                                            Acknowledge
                                                        </button>

                                                    )}

                                                    {incident.status?.toLowerCase() !== "resolved" && (

                                                        <>
                                                            <button
                                                                disabled={actionLoading}
                                                                onClick={() => handleAssign(incident)}
                                                            >
                                                                Assign
                                                            </button>

                                                            <button
                                                                disabled={actionLoading}
                                                                onClick={() => handleResolve(incident)}
                                                            >
                                                                Resolve
                                                            </button>
                                                        </>

                                                    )}

                                                </div>

                                            </td>

                                        </tr>

                                    ))

                                )}

                            </tbody>

                        </table>

                        <div className="table-footer">

                            <span>
                                Showing {sortedIncidents.length} of {totalIncidents} incidents
                            </span>

                            <span>Live data from ReliabilityIQ API</span>

                        </div>

                    </div>

                    {/* INCIDENT INVESTIGATION DETAILS */}
                    {selectedIncident && (
                        <section className="info-card incident-details-card">
                            <div className="card-heading">
                                <div>
                                    <h3>Incident Investigation</h3>
                                    <p>
                                        Detailed information for INC-
                                        {String(selectedIncident.id).padStart(3, "0")}
                                    </p>
                                </div>
                                <AlertCircle size={20} />
                            </div>

                            <div className="incident-details-grid">
                                <div className="detail-item">
                                    <span>Alert Name</span>
                                    <strong>{selectedIncident.alert_name || "—"}</strong>
                                </div>

                                <div className="detail-item">
                                    <span>Service</span>
                                    <strong>{selectedIncident.service || "—"}</strong>
                                </div>

                                <div className="detail-item">
                                    <span>Severity</span>
                                    <SeverityBadge severity={selectedIncident.severity} />
                                </div>

                                <div className="detail-item">
                                    <span>Status</span>
                                    <StatusBadge status={selectedIncident.status} />
                                </div>

                                <div className="detail-item">
                                    <span>Assigned Engineer</span>
                                    <strong>{selectedIncident.assigned_to || "Unassigned"}</strong>
                                </div>

                                <div className="detail-item">
                                    <span>Created At</span>
                                    <strong>{formatDate(selectedIncident.created_at)}</strong>
                                </div>

                                <div className="detail-item">
                                    <span>Started At</span>
                                    <strong>{formatDate(selectedIncident.starts_at)}</strong>
                                </div>

                                <div className="detail-item">
                                    <span>Resolved At</span>
                                    <strong>{formatDate(selectedIncident.ends_at)}</strong>
                                </div>
                            </div>

                            <div className="incident-description">
                                <span>Summary</span>
                                <p>{selectedIncident.summary || "No summary provided."}</p>

                                <span>Description</span>
                                <p>
                                    {selectedIncident.description || "No description provided."}
                                </p>

                                <span>Resolution Note</span>
                                <p>
                                    {selectedIncident.resolution_note || "Not resolved yet."}
                                </p>
                            </div>
                            {/* AI INCIDENT COPILOT */}

                            <div className="ai-copilot-section">

                                <div className="card-heading">
                                    <div>
                                        <h3>AI Incident Copilot</h3>
                                        <p>AI-powered incident investigation using Ollama Mistral</p>
                                    </div>

                                    <Zap size={20} />
                                </div>

                                <button
                                    className="refresh-button"
                                    onClick={handleAnalyzeIncident}
                                    disabled={aiLoading}
                                >
                                    <Zap size={16} />
                                    {aiLoading ? "Analyzing incident..." : "Analyze with AI"}
                                </button>

                                {aiError && (
                                    <div className="error-message" role="alert">
                                        {aiError}
                                    </div>
                                )}

                                {aiLoading && (
                                    <p>AI Copilot is investigating the incident. This may take a moment...</p>
                                )}

                                {aiAnalysis && (
                                    <div className="ai-analysis-result">

                                        <p>
                                            <strong>Model:</strong> {aiAnalysis.model}
                                        </p>

                                        <div className="ai-analysis-content">
                                            {aiAnalysis.analysis
                                                .split(/(?=\d+\.\s)/)
                                                .filter((section) => section.trim())
                                                .map((section, index) => {
                                                    const firstLine = section.trim().split("\n")[0];
                                                    const heading = firstLine.replace(/^\d+\.\s*/, "").replace(/:$/, "");
                                                    const content = section.trim().slice(firstLine.length).trim();

                                                    return (
                                                        <div className="ai-analysis-section" key={index}>
                                                            <h4>{heading}</h4>
                                                            <div className="ai-analysis-text">
                                                                {content || firstLine}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                        </div>

                                    </div>
                                )}

                            </div>

                            <div className="incident-fingerprint">
                                <span>Fingerprint</span>
                                <code>{selectedIncident.fingerprint || "Unavailable"}</code>
                            </div>
                        </section>
                    )}


                    {/* SELECTED INCIDENT ACTIVITY HISTORY */}

                    <section className="info-card activity-history-card" id="activity">

                        <div className="card-heading">

                            <div>
                                <h3>Incident Activity History</h3>

                                <p>
                                    {selectedIncident
                                        ? `Audit trail for INC-${String(selectedIncident.id).padStart(3, "0")}`
                                        : "Select an incident to view its history"}
                                </p>
                            </div>

                            <History size={20} />

                        </div>

                        {selectedIncident ? (

                            <>

                                <div className="activity-incident-summary">

                                    <div>
                                        <strong>{selectedIncident.alert_name}</strong>

                                        <small>
                                            Incident #{selectedIncident.id}
                                        </small>
                                    </div>

                                    <StatusBadge status={selectedIncident.status} />

                                </div>

                                {eventsLoading ? (

                                    <p className="activity-empty">
                                        Loading activity history...
                                    </p>

                                ) : events.length === 0 ? (

                                    <div className="activity-empty">
                                        <History size={25} />

                                        <strong>No activity recorded yet</strong>

                                        <p>
                                            New acknowledgements, assignments and resolutions
                                            will appear here.
                                        </p>
                                    </div>

                                ) : (

                                    <div className="activity-list">

                                        {events.map((event) => (

                                            <div className="activity-item" key={event.id}>

                                                <div className={`activity-marker ${event.event_type?.toLowerCase()}`}>
                                                    {getEventIcon(event.event_type)}
                                                </div>

                                                <div className="activity-content">

                                                    <div className="activity-event-heading">
                                                        <strong>
                                                            {getEventLabel(event.event_type)}
                                                        </strong>

                                                        <span>
                                                            {formatDate(event.created_at)}
                                                        </span>
                                                    </div>

                                                    <p>{event.description}</p>

                                                    {event.event_type?.toLowerCase() === "status_changed" &&
                                                        getStatusTransition(event.description) && (
                                                            <div className="status-transition">
                                                                <span className="transition-old">
                                                                    {getStatusTransition(event.description).previous}
                                                                </span>

                                                                <RefreshCw size={14} />

                                                                <span className="transition-new">
                                                                    {getStatusTransition(event.description).current}
                                                                </span>
                                                            </div>
                                                        )}

                                                    <small>
                                                        <Users size={12} />
                                                        {event.performed_by || "System"}
                                                    </small>

                                                </div>

                                            </div>

                                        ))}

                                    </div>

                                )}

                                <div className="activity-footer">
                                    <span>
                                        {events.length} recorded event{events.length !== 1 ? "s" : ""}
                                    </span>

                                    <span>Source: PostgreSQL Audit Trail</span>
                                </div>

                            </>

                        ) : (

                            <div className="activity-empty">
                                Select an incident from the table above.
                            </div>

                        )}

                    </section>

                    {/* BOTTOM DASHBOARD CARDS */}

                    <div className="bottom-grid">

                        {/* MONITORED SERVICES */}

                        <div className="info-card" id="services">

                            <div className="card-heading">

                                <div>
                                    <h3>Monitored Services</h3>
                                    <p>Application components</p>
                                </div>

                                <Server size={19} />

                            </div>

                            <ServiceRow
                                name="Django E-commerce"
                                status="Operational"
                            />

                            <ServiceRow
                                name="ReliabilityIQ API"
                                status="Operational"
                            />

                            <ServiceRow
                                name="PostgreSQL"
                                status="Operational"
                            />

                            <ServiceRow
                                name="Prometheus"
                                status="Operational"
                            />

                        </div>

                        {/* MONITORING STACK */}

                        <div className="info-card" id="monitoring">

                            <div className="card-heading">

                                <div>
                                    <h3>Monitoring Stack</h3>
                                    <p>Observability infrastructure</p>
                                </div>

                                <ShieldCheck size={19} />

                            </div>

                            <div className="monitoring-link">

                                <div className="monitoring-icon prometheus-icon">
                                    <Activity size={18} />
                                </div>

                                <div>
                                    <strong>Prometheus</strong>
                                    <small>Metrics collection</small>
                                </div>

                                <a
                                    href="http://localhost:9090"
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    Open
                                </a>

                            </div>

                            <div className="monitoring-link">

                                <div className="monitoring-icon grafana-icon">
                                    <BarChart3 size={18} />
                                </div>

                                <div>
                                    <strong>Grafana</strong>
                                    <small>Dashboards and alerts</small>
                                </div>

                                <a
                                    href="http://localhost:3000"
                                    target="_blank"
                                    rel="noreferrer"
                                >
                                    Open
                                </a>

                            </div>

                        </div>

                    </div>

                    {/* FOOTER */}

                    <footer className="footer">

                        <span>
                            ReliabilityIQ · Incident Management Platform
                        </span>

                        <span>
                            <Zap size={13} />
                            Powered by FastAPI & Prometheus
                        </span>

                    </footer>

                </section>

            </main>

        </div>
    );
}

// ==========================================
// METRIC CARD COMPONENT
// ==========================================

function MetricCard({ title, value, detail, icon, color }) {
    return (

        <div className="metric-card">

            <div className="metric-top">

                <span>{title}</span>

                <div className={`metric-icon ${color}`}>
                    {icon}
                </div>

            </div>

            <strong className="metric-value">
                {String(value).padStart(2, "0")}
            </strong>

            <span className="metric-detail">
                {detail}
            </span>

        </div>

    );
}

// ==========================================
// SEVERITY BADGE
// ==========================================

function SeverityBadge({ severity }) {
    const value = severity || "unspecified";

    return (
        <span className={`severity-badge ${value.toLowerCase()}`}>
            {value}
        </span>
    );
}

// ==========================================
// STATUS BADGE
// ==========================================

function StatusBadge({ status }) {
    const value = status || "unknown";

    return (
        <span className={`status-badge ${value.toLowerCase()}`}>
            {value}
        </span>
    );
}

// ==========================================
// SERVICE ROW
// ==========================================

function ServiceRow({ name, status }) {
    return (

        <div className="service-row">

            <span className="online-dot" />

            <span>{name}</span>

            <strong>{status}</strong>

        </div>

    );
}
// ==========================================
// INCIDENT TREND CHART
// ==========================================

function IncidentTrendChart({ incidents }) {
    const today = new Date();

    const chartData = Array.from({ length: 7 }, (_, index) => {
        const date = new Date(today);

        date.setDate(today.getDate() - (6 - index));

        const count = incidents.filter((incident) => {
            const incidentDate = new Date(incident.created_at);

            return (
                !Number.isNaN(incidentDate.getTime()) &&
                incidentDate.toDateString() === date.toDateString()
            );
        }).length;

        return {
            label: date.toLocaleDateString("en-US", {
                weekday: "short",
            }),
            count,
        };
    });

    const maxCount = Math.max(
        ...chartData.map((item) => item.count),
        1
    );

    return (
        <div style={{ padding: "20px 10px 5px" }}>
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "end",
                    gap: "18px",
                    height: "190px",
                }}
            >
                {chartData.map((item, index) => (
                    <div
                        key={index}
                        style={{
                            flex: 1,
                            height: "100%",
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "end",
                            alignItems: "center",
                            gap: "8px",
                        }}
                    >
                        <strong style={{ fontSize: "12px" }}>
                            {item.count}
                        </strong>

                        <div
                            style={{
                                width: "100%",
                                maxWidth: "55px",
                                height: `${Math.max(
                                    (item.count / maxCount) * 135,
                                    3
                                )}px`,
                                background:
                                    "linear-gradient(180deg, #638cff, #4355d8)",
                                borderRadius: "6px 6px 0 0",
                                transition: "height 0.3s ease",
                            }}
                            title={`${item.count} incidents`}
                        />

                        <span
                            style={{
                                fontSize: "12px",
                                color: "#8b9bb4",
                            }}
                        >
                            {item.label}
                        </span>
                    </div>
                ))}
            </div>
        </div>
    );
}

function SeverityDistributionChart({ incidents }) {
    const severityLevels = [
        { name: "Critical", color: "#ef4444" },
        { name: "High", color: "#f97316" },
        { name: "Warning", color: "#eab308" },
        { name: "Medium", color: "#3b82f6" },
        { name: "Low", color: "#22c55e" },
    ];

    const severityData = severityLevels.map((level) => {
        const count = incidents.filter(
            (incident) =>
                incident.severity?.toLowerCase() ===
                level.name.toLowerCase()
        ).length;

        return {
            ...level,
            count,
        };
    });

    const maxCount = Math.max(
        ...severityData.map((item) => item.count),
        1
    );

    return (
        <div style={{ padding: "20px 10px" }}>
            {severityData.map((item) => (
                <div
                    key={item.name}
                    style={{ marginBottom: "20px" }}
                >
                    <div
                        style={{
                            display: "flex",
                            justifyContent: "space-between",
                            marginBottom: "8px",
                            fontSize: "13px",
                        }}
                    >
                        <strong>{item.name}</strong>
                        <span>{item.count} incidents</span>
                    </div>

                    <div
                        style={{
                            width: "100%",
                            height: "10px",
                            background: "#263244",
                            borderRadius: "10px",
                            overflow: "hidden",
                        }}
                    >
                        <div
                            style={{
                                width: `${(item.count / maxCount) * 100}%`,
                                height: "100%",
                                background: item.color,
                                borderRadius: "10px",
                                transition: "width 0.3s ease",
                            }}
                        />
                    </div>
                </div>
            ))}
        </div>
    );
}

function IncidentStatusChart({ incidents }) {
    const statusLevels = [
        { name: "Firing", color: "#ef4444" },
        { name: "Acknowledged", color: "#eab308" },
        { name: "Resolved", color: "#22c55e" },
    ];

    const statusData = statusLevels.map((level) => {
        const count = incidents.filter(
            (incident) =>
                incident.status?.toLowerCase() ===
                level.name.toLowerCase()
        ).length;

        return {
            ...level,
            count,
        };
    });

    const total = statusData.reduce(
        (sum, item) => sum + item.count,
        0
    );

    return (
        <div style={{ padding: "20px 10px" }}>
            <div
                style={{
                    display: "flex",
                    height: "18px",
                    width: "100%",
                    borderRadius: "10px",
                    overflow: "hidden",
                    background: "#263244",
                    marginBottom: "25px",
                }}
            >
                {statusData.map((item) => (
                    <div
                        key={item.name}
                        title={`${item.name}: ${item.count}`}
                        style={{
                            width: total
                                ? `${(item.count / total) * 100}%`
                                : "0%",
                            background: item.color,
                            transition: "width 0.3s ease",
                        }}
                    />
                ))}
            </div>

            {statusData.map((item) => (
                <div
                    key={item.name}
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: "18px",
                    }}
                >
                    <div
                        style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "10px",
                        }}
                    >
                        <span
                            style={{
                                width: "10px",
                                height: "10px",
                                borderRadius: "50%",
                                background: item.color,
                            }}
                        />

                        <span>{item.name}</span>
                    </div>

                    <strong>{item.count} incidents</strong>
                </div>
            ))}

            <div
                style={{
                    borderTop: "1px solid #263244",
                    paddingTop: "15px",
                    display: "flex",
                    justifyContent: "space-between",
                }}
            >
                <span>Total incidents</span>
                <strong>{total}</strong>
            </div>
        </div>
    );
}


function ResolutionPerformanceChart({ incidents }) {
    const resolvedIncidents = incidents.filter((incident) => {
        if (incident.status?.toLowerCase() !== "resolved") {
            return false;
        }

        const created = new Date(incident.created_at).getTime();
        const ended = new Date(incident.ends_at).getTime();

        return (
            Number.isFinite(created) &&
            Number.isFinite(ended) &&
            ended >= created
        );
    });

    const durations = resolvedIncidents.map((incident) => {
        const created = new Date(incident.created_at).getTime();
        const ended = new Date(incident.ends_at).getTime();

        return ended - created;
    });

    const formatDuration = (milliseconds) => {
        if (milliseconds === null || !Number.isFinite(milliseconds)) {
            return "N/A";
        }

        const totalMinutes = Math.floor(milliseconds / 60000);

        const days = Math.floor(totalMinutes / 1440);
        const hours = Math.floor((totalMinutes % 1440) / 60);
        const minutes = totalMinutes % 60;

        if (days > 0) {
            return `${days}d ${hours}h`;
        }

        if (hours > 0) {
            return `${hours}h ${minutes}m`;
        }

        return `${minutes}m`;
    };

    const average =
        durations.length > 0
            ? durations.reduce((sum, value) => sum + value, 0) /
            durations.length
            : null;

    const fastest =
        durations.length > 0 ? Math.min(...durations) : null;

    const slowest =
        durations.length > 0 ? Math.max(...durations) : null;

    const metrics = [
        {
            label: "Average Resolution",
            value: formatDuration(average),
            color: "#638cff",
        },
        {
            label: "Fastest Resolution",
            value: formatDuration(fastest),
            color: "#22c55e",
        },
        {
            label: "Slowest Resolution",
            value: formatDuration(slowest),
            color: "#f97316",
        },
        {
            label: "Resolved Incidents",
            value: resolvedIncidents.length,
            color: "#22c55e",
        },
    ];

    return (
        <div
            style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: "16px",
                padding: "20px 10px",
            }}
        >
            {metrics.map((metric) => (
                <div
                    key={metric.label}
                    style={{
                        background: "#171f2d",
                        border: "1px solid #263244",
                        borderRadius: "10px",
                        padding: "18px",
                    }}
                >
                    <p
                        style={{
                            color: "#8b9bb4",
                            fontSize: "12px",
                            marginBottom: "12px",
                        }}
                    >
                        {metric.label}
                    </p>

                    <h3
                        style={{
                            color: metric.color,
                            fontSize: "23px",
                            margin: 0,
                        }}
                    >
                        {metric.value}
                    </h3>
                </div>
            ))}
        </div>
    );
}

export default App;
