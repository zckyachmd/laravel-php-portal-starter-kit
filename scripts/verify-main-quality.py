"""Require matching completed main-push quality before publishing a derivative tag."""

import json
import os
import re
import subprocess
from urllib.parse import urlencode

WORKFLOW = ".github/workflows/release.yaml"
PAGE_LIMIT = 10


def api(endpoint, **params):
    query = "?" + urlencode(params) if params else ""
    raw = subprocess.check_output(["gh", "api", endpoint + query])
    return json.loads(raw)


def collect(get, endpoint, key, **params):
    items = []
    for page in range(1, PAGE_LIMIT + 1):
        payload = get(endpoint, per_page=100, page=page, **params)
        batch = payload[key]
        if not isinstance(batch, list):
            raise ValueError("unexpected GitHub API response")
        items.extend(batch)
        if len(batch) < 100:
            if payload["total_count"] != len(items):
                raise ValueError("incomplete GitHub API response")
            return items
    raise ValueError("GitHub API result exceeded the verification limit")


def verify(get, repository, sha):
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise ValueError("tag commit is not a full SHA")
    base = f"repos/{repository}/actions"
    workflow = get(f"{base}/workflows/release.yaml")
    workflow_id = workflow["id"]
    if workflow["path"] != WORKFLOW or type(workflow_id) is not int:
        raise ValueError("unexpected workflow identity")
    runs = collect(
        get,
        f"{base}/workflows/{workflow_id}/runs",
        "workflow_runs",
        head_sha=sha,
        branch="main",
        event="push",
    )
    if not runs:
        raise ValueError("no main push quality run for the exact tagged commit")

    def matches(run):
        return (
            run["workflow_id"] == workflow_id
            and run["path"] in (WORKFLOW, WORKFLOW + "@main", WORKFLOW + "@refs/heads/main")
            and run["head_sha"] == sha
            and run["head_branch"] == "main"
            and run["event"] == "push"
            and run["head_repository"]["full_name"].lower() == repository.lower()
        )

    if not all(matches(run) for run in runs):
        raise ValueError("unexpected main quality run identity")
    # A later failed or in-flight rerun cannot be bypassed by an older success.
    run = max(runs, key=lambda item: (item["run_number"], item["run_attempt"]))
    if run["status"] != "completed" or run["conclusion"] != "success":
        raise ValueError("latest exact main quality run is not successful")

    jobs = collect(
        get,
        f"{base}/runs/{run['id']}/attempts/{run['run_attempt']}/jobs",
        "jobs",
    )
    for name in ("Product profile", "Quality (configured)"):
        matching = [job for job in jobs if job["name"] == name]
        if len(matching) != 1:
            raise ValueError(f"missing or ambiguous required job: {name}")
        job = matching[0]
        if (
            job["run_id"] != run["id"]
            or job["head_sha"] != sha
            or job["status"] != "completed"
            or job["conclusion"] != "success"
        ):
            raise ValueError(f"required job did not succeed: {name}")
        if name == "Quality (configured)":
            for step in ("Backend and manifest quality", "Frontend quality"):
                matching_steps = [item for item in job["steps"] if item["name"] == step]
                if len(matching_steps) != 1 or (
                    matching_steps[0]["status"] != "completed"
                    or matching_steps[0]["conclusion"] != "success"
                ):
                    raise ValueError(f"required quality step did not succeed: {step}")
    return run["id"]


if __name__ == "__main__":
    try:
        head = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
        if os.environ["GITHUB_REF_TYPE"] != "tag" or head != os.environ["GITHUB_SHA"]:
            raise ValueError("verification requires the checked-out tag commit")
        run_id = verify(api, os.environ["GITHUB_REPOSITORY"], head)
    except (ValueError, KeyError, TypeError, subprocess.CalledProcessError) as exc:
        raise SystemExit(f"Main quality verification failed: {exc}") from None
    print(f"Verified exact main push quality run {run_id}.")
