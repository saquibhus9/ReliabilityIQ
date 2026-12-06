
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

export async function getIncidents() {
  const response = await fetch(`${API_BASE_URL}/incidents`);

  if (!response.ok) {
    throw new Error(`API request failed: ${response.status}`);
  }

  const data = await response.json();

  // Support either a direct array or a paginated API response.
  if (Array.isArray(data)) {
    return data;
  }

  if (Array.isArray(data.incidents)) {
    return data.incidents;
  }

  if (Array.isArray(data.items)) {
    return data.items;
  }

  throw new Error("Unexpected incident API response format.");
}

export async function acknowledgeIncident(id) {
  const response = await fetch(
    `${API_BASE_URL}/incidents/${id}/acknowledge`,
    { method: "POST" }
  );

  if (!response.ok) {
    throw new Error(`Could not acknowledge incident ${id}`);
  }

  return response.json();
}

export async function assignIncident(id, assignedTo) {
  const response = await fetch(
    `${API_BASE_URL}/incidents/${id}/assign?assigned_to=${encodeURIComponent(assignedTo)}`,
    { method: "POST" }
  );

  if (!response.ok) {
    throw new Error(`Could not assign incident ${id}`);
  }

  return response.json();
}

export async function resolveIncident(id, resolutionNote) {
  const response = await fetch(
    `${API_BASE_URL}/incidents/${id}/resolve?resolution_note=${encodeURIComponent(resolutionNote)}`,
    { method: "POST" }
  );

  if (!response.ok) {
    throw new Error(`Could not resolve incident ${id}`);
  }

  return response.json();
}
export async function getIncidentEvents(id) {
  const response = await fetch(
    `${API_BASE_URL}/incidents/${id}/events`
  );

  if (!response.ok) {
    throw new Error(`Could not fetch activity history for incident ${id}`);
  }

  return response.json();
}

export async function analyzeIncident(id) {
  const response = await fetch(
    `${API_BASE_URL}/incidents/${id}/analyze`,
    {
      method: "POST",
    }
  );

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));

    throw new Error(
      errorData.detail || `Could not analyze incident ${id}`
    );
  }

  return response.json();
}
