
import os
import json
import urllib.request
import urllib.error


OLLAMA_URL = os.getenv(
    "OLLAMA_URL",
    "http://host.docker.internal:11434/api/generate",
)

OLLAMA_MODEL = os.getenv(
    "OLLAMA_MODEL",
    "mistral:latest",
)


def analyze_incident(incident: dict) -> dict:
    """
    Analyze an incident using a locally hosted Ollama model.
    """

    prompt = f"""
You are ReliabilityIQ AI Incident Copilot,
an experienced Site Reliability Engineer (SRE).

Analyze the following monitoring incident.

INCIDENT DETAILS:
{json.dumps(incident, indent=2, default=str)}

Provide your analysis using these sections:

1. Incident Summary
2. Possible Root Causes
3. Technical Investigation Steps
4. Recommended Remediation
5. Prevention Recommendations

Important instructions:
- Use only information supplied in the incident details.
- Interpret the alert name and labels carefully.
- Do not confuse missing monitoring data with application errors.
- For DatasourceNoData alerts, prioritize datasource,
  query, metric availability, and Prometheus scrape investigation.
- Clearly distinguish confirmed facts from possible causes.
- Never invent an environment, error rate, service condition,
  or root cause that is not supported by the supplied data.
- If summary or description is missing, explicitly state that.
- Make investigation steps specific to the alert type.
- Do not execute commands or make infrastructure changes.
- Keep the response professional and concise.
- Use exactly five numbered sections.
- Use plain text headings and simple bullet points.
- Do not generate empty numbered sections or unrelated content.
"""

    payload = {
        "model": OLLAMA_MODEL,
        "prompt": prompt,
        "stream": False,
        "options": {
            "temperature": 0.2,
        },
    }

    request_data = json.dumps(payload).encode("utf-8")

    request = urllib.request.Request(
        OLLAMA_URL,
        data=request_data,
        headers={
            "Content-Type": "application/json",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(
            request,
            timeout=180,
        ) as response:

            result = json.loads(response.read().decode("utf-8"))

        return {
            "status": "success",
            "model": OLLAMA_MODEL,
            "analysis": result.get("response", ""),
        }

    except urllib.error.URLError as exc:
        raise RuntimeError(
            f"Unable to communicate with Ollama: {exc}"
        ) from exc

    except (json.JSONDecodeError, KeyError) as exc:
        raise RuntimeError(
            f"Invalid response received from Ollama: {exc}"
        ) from exc
