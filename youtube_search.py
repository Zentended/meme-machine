"""Bounded metadata lookup through Google's documented YouTube Data API only."""
from collections import deque
from html import unescape
from json import loads
from os import environ
import re
from threading import Lock
from time import monotonic
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

VIDEO_ID = re.compile(r"[A-Za-z0-9_-]{11}\Z")
DURATION = re.compile(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?\Z")
GUARD = Lock()
ATTEMPTS = deque()


def key():
    value = environ.get("YOUTUBE_DATA_API_KEY", "")
    return value if re.fullmatch(r"[A-Za-z0-9_-]{20,128}", value) else ""


def reserve(now=None):
    """Best-effort single-instance preview cap; Google quotas are authoritative."""
    now = monotonic() if now is None else now
    with GUARD:
        while ATTEMPTS and now - ATTEMPTS[0] >= 86400:
            ATTEMPTS.popleft()
        if len(ATTEMPTS) >= 75 or sum(now - t < 60 for t in ATTEMPTS) >= 10:
            return False
        ATTEMPTS.append(now)
        return True


def duration(value):
    m = DURATION.fullmatch(value) if isinstance(value, str) else None
    if not m or not any(m.groups()):
        return None
    total = sum(int(p or 0) * unit for p, unit in zip(m.groups(), (3600, 60, 1)))
    return total or None


class QuotaExceeded(Exception):
    pass


def api(method, params, api_key):
    # Endpoint names are internal, never taken from the browser. No credentials
    # are logged or returned. The documented key parameter is server-to-server only.
    url = "https://www.googleapis.com/youtube/v3/" + method + "?" + urlencode(dict(params, key=api_key))
    req = Request(url, headers={"Accept": "application/json"})
    try:
        with urlopen(req, timeout=3) as r:
            return loads(r.read(256_000))
    except HTTPError as e:
        try:
            reasons = {v.get("reason", "") for v in loads(e.read(16_000)).get("error", {}).get("errors", [])}
        except (ValueError, AttributeError):
            reasons = set()
        if e.code == 429 or reasons & {"quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded"}:
            raise QuotaExceeded from None
        raise OSError("YouTube metadata unavailable") from None


def search(query, api_key):
    raw = api("search", {
        "part": "snippet", "type": "video", "q": query,
        "maxResults": 12, "order": "relevance", "safeSearch": "strict",
        "videoDuration": "short", "videoEmbeddable": "true", "videoSyndicated": "true",
        "fields": "items(id/videoId,snippet(title,channelTitle,liveBroadcastContent))"
    }, api_key)
    matches = {}
    for x in raw.get("items", []):
        video_id = x.get("id", {}).get("videoId", "")
        snippet = x.get("snippet", {})
        if not isinstance(video_id, str) or not VIDEO_ID.fullmatch(video_id):
            continue
        if snippet.get("liveBroadcastContent", "none") != "none" or not snippet.get("title"):
            continue
        matches.setdefault(video_id, {"videoId": video_id, "title": unescape(snippet["title"]),
                                     "channel": unescape(snippet.get("channelTitle", ""))})
    if not matches:
        return []
    raw = api("videos", {
        "part": "contentDetails,status", "id": ",".join(matches),
        "fields": "items(id,contentDetails/duration,status/embeddable)"
    }, api_key)
    info = {x["id"]: x for x in raw.get("items", []) if "id" in x}
    # Keep YouTube ranking; unverified durations can be explored on the source,
    # not inserted automatically as though they met the reaction-length target.
    return [dict(item, seconds=(duration(info[video_id].get("contentDetails", {}).get("duration"))
                               if video_id in info and info[video_id].get("status", {}).get("embeddable")
                               else None))
            for video_id, item in matches.items()]
