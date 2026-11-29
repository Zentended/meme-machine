"""Flask host. GIPHY Search is browser-only; this server makes no provider calls."""
import json
import os
import re
from pathlib import Path
from flask import Flask, Response, abort, jsonify, request, send_from_directory
import youtube_search

ROOT = Path(__file__).resolve().parent
app = Flask(__name__, static_folder=str(ROOT / "static"), static_url_path="/static")


@app.get("/")
def home():
    return send_from_directory(ROOT, "index.html")


@app.get("/manifest.webmanifest")
def manifest():
    return send_from_directory(ROOT, "manifest.webmanifest",
                               mimetype="application/manifest+json")


@app.get("/sw.js")
def service_worker():
    return send_from_directory(ROOT, "sw.js", max_age=0)


@app.get("/privacy.html")
def privacy():
    return send_from_directory(ROOT, "privacy.html")


# Distinct pathnames bypass older cache-first workers during rollout and rollback.
@app.get("/assets/0.6.3/<name>")
def release_asset(name):
    if name in {"shell.html", "privacy.html"}:
        return send_from_directory(ROOT, "index.html" if name == "shell.html" else name)
    if name not in {"app.js", "matcher.js", "catalog.js", "youtube.js", "app.css"}:
        abort(404)
    return send_from_directory(ROOT / "static", name)


@app.get("/static/config.js")
def public_browser_config():
    # Intentionally never read GIPHY_API_KEY, which was used by the old relay.
    candidate = os.environ.get("GIPHY_WEB_CLIENT_KEY", "")
    key = candidate if re.fullmatch(r"[A-Za-z0-9_-]{8,128}", candidate) else ""
    payload = json.dumps({"giphyClientKey": key, "youtubeSearchEnabled": bool(youtube_search.key())})
    return Response(
        f"window.MM_CONFIG = Object.freeze({payload});\n",
        mimetype="application/javascript",
        headers={"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
    )


@app.post("/api/youtube-search")
def youtube_results():
    def reply(data, status=200):
        response = jsonify(data)
        response.status_code = status
        response.headers["Cache-Control"] = "no-store"
        return response
    api_key = youtube_search.key()
    if not api_key:
        return reply({"error": "not_configured"}, 503)
    if request.content_length is None or request.content_length > 2048:
        return reply({"error": "invalid_query"}, 400)
    body = request.get_json(silent=True)
    query = body.get("q") if isinstance(body, dict) else None
    if not isinstance(query, str) or not 1 <= len(query.strip()) <= 160:
        return reply({"error": "invalid_query"}, 400)
    if not youtube_search.reserve():
        return reply({"error": "quota"}, 429)
    try:
        return reply({"items": youtube_search.search(query.strip(), api_key)})
    except youtube_search.QuotaExceeded:
        return reply({"error": "quota"}, 429)
    except (OSError, ValueError, TypeError, AttributeError, KeyError):
        return reply({"error": "unavailable"}, 502)


@app.get("/health")
def health():
    return {"ok": True, "version": "0.6.3"}
