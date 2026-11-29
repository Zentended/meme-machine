"""No actual Google credentials or network calls used by tests."""
import unittest
from unittest.mock import patch
from app import app
import youtube_search as yt

key = "test_not_a_real_youtube_credential"
short_id, long_id, missing_id = "1qNeGSJaQ9Q", "xyZ4QQHK02Q", "a123456789b"


class SearchTests(unittest.TestCase):
    def test_metadata_keeps_result_order_and_distinguishes_long_and_unknown(self):
        rated = {"items": [
            {"id": {"videoId": long_id}, "snippet": {"title": "Long &amp; clear", "channelTitle": "A"}},
            {"id": {"videoId": short_id}, "snippet": {"title": "Short clip", "channelTitle": "B"}},
            {"id": {"videoId": missing_id}, "snippet": {"title": "No duration"}},
            {"id": {"videoId": "d123456789e"}, "snippet": {"title": "Live", "liveBroadcastContent": "live"}},
            {"id": {"videoId": "https://nonsense"}, "snippet": {"title": "Malformed"}}
        ]}
        details = {"items": [
            {"id": short_id, "contentDetails": {"duration": "PT13S"}, "status": {"embeddable": True}},
            {"id": long_id, "contentDetails": {"duration": "PT2M15S"}, "status": {"embeddable": True}},
        ]}
        with patch.object(yt, "api", side_effect=[rated, details]) as upstream:
            result = yt.search("an odd phrase", key)
        self.assertEqual([(x["videoId"], x["seconds"]) for x in result], [(long_id, 135), (short_id, 13), (missing_id, None)])
        self.assertEqual(result[0]["title"], "Long & clear")
        method, params, _ = upstream.call_args_list[0].args
        self.assertEqual(method, "search")
        self.assertEqual(params["safeSearch"], "strict")
        self.assertEqual(params["videoEmbeddable"], "true")
        self.assertEqual(params["q"], "an odd phrase")
        self.assertEqual(upstream.call_args_list[1].args[1]["id"], ",".join((long_id,short_id,missing_id)))

    def test_unconfigured_does_not_call_upstream_or_reveal_credential(self):
        with patch.dict("os.environ", {}, clear=True), patch.object(yt, "search") as lookup:
            c = app.test_client()
            self.assertEqual(c.post("/api/youtube-search", json={"q":"hello"}).status_code, 503)
            self.assertIn(b'"youtubeSearchEnabled": false', c.get("/static/config.js").data)
            lookup.assert_not_called()
        with patch.dict("os.environ", {"YOUTUBE_DATA_API_KEY":key},clear=True):
            r = app.test_client().get("/static/config.js")
            self.assertIn(b'"youtubeSearchEnabled": true', r.data)
            self.assertNotIn(key.encode(), r.data)
            self.assertEqual(r.headers["Cache-Control"], "no-store")

    def test_query_limit_quota_and_success(self):
        with patch.dict("os.environ", {"YOUTUBE_DATA_API_KEY":key},clear=True), patch.object(yt, "search",return_value=[]) as lookup:
            c=app.test_client()
            self.assertEqual(c.post("/api/youtube-search",json={"q":"a"*161}).status_code, 400)
            with patch.object(yt,"reserve",return_value=False):
                self.assertEqual(c.post("/api/youtube-search",json={"q":"valid"}).status_code,429)
            lookup.assert_not_called()
            with patch.object(yt,"reserve",return_value=True):
                r=c.post("/api/youtube-search",json={"q":" valid "})
            self.assertEqual(r.json,{"items":[]})
            self.assertEqual(r.headers["Cache-Control"],"no-store")
            lookup.assert_called_once_with("valid",key)

    def test_cap_prunes_and_limits_burst(self):
        with patch.object(yt,"ATTEMPTS",yt.deque()):
            for _ in range(10):
                self.assertTrue(yt.reserve(100))
            self.assertFalse(yt.reserve(101))
            self.assertTrue(yt.reserve(161))
            self.assertTrue(yt.reserve(100+86401))


if __name__ == "__main__":
    unittest.main()
