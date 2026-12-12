"""Tests for the Vision CLI (frontend/public/cli/vision.py).

    python3 -I scripts/tests/test_vision_cli.py

A fake Vision API runs on a local port and a fake adb sits first on PATH, so
nothing needs a device or a server.
"""
import base64
import gzip
import importlib.util
import io
import json
import os
import stat
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CLI = ROOT / "frontend" / "public" / "cli" / "vision.py"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
XML = ('<?xml version="1.0" encoding="UTF-8"?><hierarchy rotation="0"><node class="android.widget.Button" '
       'resource-id="com.bank.app:id/btn_pay" text="Pay" bounds="[42,2200][1038,2326]"/></hierarchy>')


RUN = "11111111-2222-4333-8444-555555555555"
VARIATION = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
VERSION_ID = "99999999-8888-4777-8666-555555555555"
DEBUG_RUN = {
    "id": RUN, "name": "Payment", "status": "unresolved", "diffPercent": 1.5, "variationId": VARIATION,
    "imageName": "image.png", "imageThumbnailName": "image.thumb.png", "baselineName": "baseline.png",
    "diffName": "diff.png", "diffThumbnailName": None,
    "fileSignatures": {"image.png": "s1", "image.thumb.png": "s2", "baseline.png": "s3", "diff.png": "s4"},
}
DEBUG_HISTORY = {"variationId": VARIATION, "entries": [
    {"kind": "undone", "baselineId": "gone", "baselineName": None},
    {"kind": "approved", "current": True, "baselineId": VERSION_ID, "baselineName": "v1.png",
     "fileSignatures": {"v1.png": "s5"}},
]}


def load_cli():
    spec = importlib.util.spec_from_file_location("vision_cli", CLI)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class FakeVision(BaseHTTPRequestHandler):
    requests = []

    def log_message(self, *args):
        pass

    def reply(self, body, code=200):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def handle_any(self, method):
        length = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(length)) if length else None
        FakeVision.requests.append({"method": method, "path": self.path, "body": body,
                                    "apiKey": self.headers.get("apiKey")})
        if self.path.startswith("/images/"):
            # pictures go by their signature, not the key (043)
            name, _, sig = self.path[len("/images/"):].partition("?sig=")
            if DEBUG_RUN["fileSignatures"].get(name, "s5" if name == "v1.png" else None) != sig:
                return self.reply({"message": "not found"}, 404)
            data = PNG + name.encode()
            self.send_response(200)
            self.send_header("Content-Type", "image/png")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            return self.wfile.write(data)
        if self.headers.get("apiKey") != "KEY":
            return self.reply({"message": "Unauthorized"}, 401)
        if method == "POST" and self.path == "/builds":
            return self.reply({"id": "build-1", "projectId": "project-1", "number": 7})
        if method == "PATCH" and self.path.startswith("/builds/"):
            return self.reply({"id": "build-1"})
        if method == "POST" and self.path == "/test-runs":
            return self.reply({
                "id": "run-1", "status": "unresolved", "diffPercent": 6.9,
                "url": "http://vision/project-1?buildId=build-1&testId=run-1",
                "a11y": {"newCount": 1, "totalCount": 2, "url": "x"},
                # a server from before spec 020 still sends these; they are not shown
                "warnings": [{"kind": "loading", "message": "Taken before the screen settled: ProgressBar visible."}],
            })
        if self.path == "/test-runs/run-1/a11y":
            return self.reply({"summary": {"new": 1, "total": 2}, "violations": [
                {"status": "existing", "title": "Touch target too small", "message": "Tab 1 is 38 dp"},
                {"status": "new", "title": "Missing label", "message": "ImageButton has no label",
                 "issue": {"jiraKey": "MOB-12"}},
            ]})
        if self.path == "/test-runs/run-1/structure":
            return self.reply({"hasUiTree": True,
                               "invisible": [{"element": 'Button "Pay"', "before": "default", "after": "disabled"}],
                               "regions": [{"element": "BottomNavigationView (id/bottom_nav)"}]})
        path = self.path.split("?")[0]
        if path == f"/debug/runs/{RUN}":
            return self.reply(DEBUG_RUN)
        if path == f"/debug/runs/{RUN}/tree":
            return self.reply({"present": True, "nodeCount": 12, "changes": []})
        if path == f"/debug/variations/{VARIATION}/history":
            return self.reply(DEBUG_HISTORY)
        if path == f"/debug/variations/{VARIATION}/baseline":
            return self.reply({"variationId": VARIATION, "hasBaseline": True})
        if path == f"/debug/variations/{VARIATION}/baselines/{VERSION_ID}/tree":
            return self.reply({"present": True, "againstId": None})
        if path == "/debug/find":
            return self.reply({"checks": [{"variationId": VARIATION}], "more": False})
        if path == f"/test-runs/{RUN}/trend":
            return self.reply([{"id": RUN, "buildNumber": 3, "status": "unresolved", "diffPercent": 1.5}])
        if path.startswith("/debug/"):
            return self.reply({"message": "No check run " + path.rsplit("/", 1)[-1]}, 404)
        return self.reply({"message": "not found"}, 404)

    def do_GET(self):
        self.handle_any("GET")

    def do_POST(self):
        self.handle_any("POST")

    def do_PATCH(self):
        self.handle_any("PATCH")


FAKE_ADB = r'''#!/usr/bin/env python3
import sys
args = sys.argv[1:]
if args[:1] == ["-s"]:
    args = args[2:]
if args[:1] == ["devices"]:
    print("List of devices attached")
    print("emulator-5554          device product:sdk model:Pixel_7 device:emu")
elif args[:3] == ["exec-out", "screencap", "-p"]:
    sys.stdout.buffer.write(PNG)
elif args[:2] == ["shell", "uiautomator"]:
    print("UI hierchary dumped to: /sdcard/vision_ui.xml")
elif args[:2] == ["exec-out", "cat"]:
    sys.stdout.write(XML)
elif args[:3] == ["shell", "wm", "density"]:
    print("Physical density: 420")
elif args[:2] == ["shell", "getprop"]:
    print({"ro.product.model": "Pixel 7", "ro.build.version.release": "15"}.get(args[2], ""))
elif args[:3] == ["shell", "dumpsys", "activity"]:
    print("  topResumedActivity=ActivityRecord{1a2b u0 com.bank.app/.PaymentActivity t12}")
'''


class VisionCliTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = HTTPServer(("127.0.0.1", 0), FakeVision)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.api = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()

    def setUp(self):
        FakeVision.requests.clear()
        self.tmp = tempfile.TemporaryDirectory()
        tmp = Path(self.tmp.name)
        bin_dir = tmp / "bin"
        bin_dir.mkdir()
        adb = bin_dir / "adb"
        adb.write_text(FAKE_ADB.replace("PNG)", f"{PNG!r})").replace("(XML)", f"({XML!r})"))
        adb.chmod(adb.stat().st_mode | stat.S_IEXEC)
        self.env = {"VISION_CONFIG_DIR": str(tmp / "config"), "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}",
                    "VISION_API": "", "VISION_API_KEY": "", "VISION_PROJECT": "", "VISION_BRANCH": "",
                    "VISION_DEVICE": "", "VISION_OS": ""}
        self.old_env = {key: os.environ.get(key) for key in self.env}
        os.environ.update(self.env)
        self.cli = load_cli()
        self.files = tmp

    def tearDown(self):
        for key, value in self.old_env.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        self.tmp.cleanup()

    def run_cli(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        old = sys.stdout, sys.stderr
        sys.stdout, sys.stderr = out, err
        try:
            code = self.cli.main(list(argv))
        finally:
            sys.stdout, sys.stderr = old
        return code, out.getvalue(), err.getvalue()

    def configure(self):
        code, out, _ = self.run_cli("config", "--api", self.api, "--key", "KEY", "--project", "Mobile app")
        self.assertEqual(code, 0)
        self.assertIn('"key": "•••"', out)  # the key is never printed whole

    def test_warns_when_the_settings_file_cannot_be_made_private(self):
        target = self.files / "config" / "config.json"
        err = io.StringIO()
        old_chmod, old_err = Path.chmod, sys.stderr

        def no_modes(path, mode, **kwargs):
            raise OSError("no file modes here")

        Path.chmod, sys.stderr = no_modes, err
        try:
            self.cli.save_json(target, {"key": "KEY"})
        finally:
            Path.chmod, sys.stderr = old_chmod, old_err
        self.assertEqual(json.loads(target.read_text()), {"key": "KEY"})
        self.assertIn("could not make", err.getvalue())
        self.assertNotIn("KEY", err.getvalue())

    def test_asks_for_settings_first(self):
        code, _, err = self.run_cli("check", "Payment", "--png", "x.png")
        self.assertEqual(code, 1)
        self.assertIn("Missing api, key, project", err)

    def test_checks_the_screen_of_an_adb_device(self):
        self.configure()
        code, out, err = self.run_cli("check", "Payment")
        self.assertEqual(code, 0, err)

        methods = [(r["method"], r["path"]) for r in FakeVision.requests]
        self.assertEqual(methods[:3], [("POST", "/builds"), ("POST", "/test-runs"), ("PATCH", "/builds/build-1")])
        build = FakeVision.requests[0]["body"]
        self.assertEqual(build, {"project": "Mobile app", "branchName": "manual"})
        body = FakeVision.requests[1]["body"]
        self.assertEqual(base64.b64decode(body["imageBase64"]), PNG)
        self.assertEqual(gzip.decompress(base64.b64decode(body["uiTree"])).decode(), XML)
        self.assertEqual(body["device"], "Pixel 7")
        self.assertEqual(body["os"], "Android 15")
        self.assertEqual(body["deviceDensity"], 420)
        self.assertEqual(body["uiActivity"], ".PaymentActivity")
        self.assertEqual(body["uiTreeFormat"], "appium-android")
        self.assertEqual(body["name"], "Payment")

        self.assertIn("Status: differs from the baseline (diff 6.90%)", out)
        self.assertNotIn("Warning:", out)
        self.assertIn('Hidden change: Button "Pay": default → disabled', out)
        self.assertIn("Changed: BottomNavigationView (id/bottom_nav)", out)
        self.assertIn("Accessibility: 1 new, 2 total", out)
        self.assertIn("NEW Missing label: ImageButton has no label [MOB-12]", out)
        self.assertIn("Review: http://vision/project-1?buildId=build-1&testId=run-1", out)

    def test_sends_files_into_one_session_build(self):
        self.configure()
        png = self.files / "screen.png"
        png.write_bytes(PNG)
        xml = self.files / "screen.xml"
        xml.write_text(XML)

        self.assertEqual(self.run_cli("start")[0], 0)
        for name in ("Home", "Cards"):
            code, _, err = self.run_cli("check", name, "--png", str(png), "--xml", str(xml),
                                        "--device", "Galaxy S23", "--tags", "dark")
            self.assertEqual(code, 0, err)
        self.assertEqual(self.run_cli("finish")[0], 0)

        methods = [(r["method"], r["path"]) for r in FakeVision.requests if r["path"] in ("/builds", "/test-runs")
                   or r["path"].startswith("/builds/")]
        self.assertEqual(methods, [("POST", "/builds"), ("POST", "/test-runs"), ("POST", "/test-runs"),
                                   ("PATCH", "/builds/build-1")])
        sent = [r["body"] for r in FakeVision.requests if r["path"] == "/test-runs"]
        self.assertEqual([b["customTags"] for b in sent], ["dark", "dark"])
        self.assertEqual({b["device"] for b in sent}, {"Galaxy S23"})
        self.assertFalse((self.files / "config" / "session.json").exists())

    def test_names_the_device_as_configured(self):
        self.configure()
        self.run_cli("config", "--device", "Pixel 7 emulator", "--os", "Android 15")
        code, _, err = self.run_cli("check", "Payment")
        self.assertEqual(code, 0, err)
        body = next(r["body"] for r in FakeVision.requests if r["path"] == "/test-runs")
        self.assertEqual((body["device"], body["os"]), ("Pixel 7 emulator", "Android 15"))

    def test_reports_a_wrong_api_key(self):
        self.run_cli("config", "--api", self.api, "--key", "WRONG", "--project", "Mobile app")
        png = self.files / "screen.png"
        png.write_bytes(PNG)
        code, _, err = self.run_cli("check", "Payment", "--png", str(png))
        self.assertEqual(code, 1)
        self.assertIn("not allowed (401)", err)

    def test_saves_a_capture_without_sending(self):
        target = self.files / "shot"
        code, out, err = self.run_cli("capture", str(target))
        self.assertEqual(code, 0, err)
        self.assertEqual((self.files / "shot.png").read_bytes(), PNG)
        self.assertEqual((self.files / "shot.xml").read_text(), XML)
        self.assertEqual(FakeVision.requests, [])

    def test_mcp_server_lists_and_calls_tools(self):
        self.configure()
        png = self.files / "screen.png"
        png.write_bytes(PNG)
        messages = [
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}},
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
            {"jsonrpc": "2.0", "id": 3, "method": "tools/call",
             "params": {"name": "vision_check", "arguments": {"name": "Payment", "png": str(png)}}},
            {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "vision_devices", "arguments": {}}},
            {"jsonrpc": "2.0", "id": 5, "method": "tools/call",
             "params": {"name": "vision_check", "arguments": {"name": "Payment", "png": "/missing.png"}}},
            {"jsonrpc": "2.0", "id": 6, "method": "nope"},
        ]
        stdin = io.StringIO("\n".join(json.dumps(m) for m in messages) + "\n")
        stdout = io.StringIO()
        self.cli.mcp_serve(stdin, stdout)
        replies = {r["id"]: r for r in map(json.loads, stdout.getvalue().splitlines())}

        self.assertEqual(sorted(replies), [1, 2, 3, 4, 5, 6])  # no reply to the notification
        self.assertEqual(replies[1]["result"]["protocolVersion"], "2025-06-18")
        self.assertEqual(replies[1]["result"]["serverInfo"]["name"], "vision")
        self.assertEqual([t["name"] for t in replies[2]["result"]["tools"]],
                         ["vision_check", "vision_find", "vision_run", "vision_images", "vision_baseline",
                          "vision_baseline_history", "vision_tree", "vision_trend", "vision_devices", "vision_session"])
        check = replies[3]["result"]
        self.assertFalse(check["isError"])
        self.assertIn("Status: differs from the baseline", check["content"][0]["text"])
        self.assertIn("emulator-5554", replies[4]["result"]["content"][0]["text"])
        self.assertTrue(replies[5]["result"]["isError"])
        self.assertEqual(replies[6]["error"]["code"], -32601)


    def mcp(self, *calls):
        messages = [{"jsonrpc": "2.0", "id": i + 1, "method": "tools/call", "params": {"name": name, "arguments": args}}
                    for i, (name, args) in enumerate(calls)]
        stdin = io.StringIO("\n".join(json.dumps(m) for m in messages) + "\n")
        stdout = io.StringIO()
        self.cli.mcp_serve(stdin, stdout)
        replies = {r["id"]: r["result"] for r in map(json.loads, stdout.getvalue().splitlines())}
        return [replies[i + 1] for i in range(len(calls))]

    def test_parse_ref_understands_interface_links(self):
        link = f"https://vision.bank/{VARIATION}?buildId=b4d1e2f3-0000-4000-8000-000000000000&testId={RUN.upper()}"
        self.assertEqual(self.cli.parse_ref(link), ("run", RUN))
        self.assertEqual(self.cli.parse_ref(f"https://vision.bank/variations/details/{VARIATION}"), ("variation", VARIATION))
        self.assertEqual(self.cli.parse_ref(f"  {RUN} "), (None, RUN))
        with self.assertRaises(self.cli.VisionError):
            self.cli.parse_ref("Payment")

        self.configure()
        # a history link opens that baseline; a comparison link the baseline its run was compared with
        history, through_run, wrong = self.mcp(
            ("vision_baseline_history", {"baseline": f"https://vision.bank/variations/details/{VARIATION}"}),
            ("vision_baseline", {"baseline": link}),
            ("vision_run", {"run": f"https://vision.bank/variations/details/{VARIATION}"}),
        )
        self.assertEqual(json.loads(history["content"][0]["text"])["entries"][0]["kind"], "undone")
        self.assertEqual(json.loads(through_run["content"][0]["text"])["variationId"], VARIATION)
        self.assertTrue(wrong["isError"])

    def test_mcp_reads_runs_baselines_and_trees(self):
        self.configure()
        tools = [t["name"] for t in self.cli.MCP_TOOLS]
        for name in ("vision_find", "vision_run", "vision_images", "vision_baseline",
                     "vision_baseline_history", "vision_tree", "vision_trend"):
            self.assertIn(name, tools)
        found, run, tree, version_tree, missing = self.mcp(
            ("vision_find", {"name": "Pay ment", "os": "iOS"}),
            ("vision_run", {"run": RUN}),
            ("vision_tree", {"run": RUN, "side": "baseline", "nodes": ["text:/a, b/", "id:title"]}),
            ("vision_tree", {"baseline": VARIATION, "baseline_version": VERSION_ID, "full": True}),
            ("vision_run", {"run": "00000000-0000-4000-8000-000000000000"}),
        )
        self.assertEqual(json.loads(found["content"][0]["text"])["checks"][0]["variationId"], VARIATION)
        self.assertEqual(json.loads(run["content"][0]["text"])["diffPercent"], 1.5)
        self.assertEqual(json.loads(tree["content"][0]["text"])["nodeCount"], 12)
        self.assertFalse(version_tree["isError"])
        self.assertTrue(missing["isError"])
        self.assertIn("No check run", missing["content"][0]["text"])  # what was not found (REQ-084-19)
        paths = [r["path"] for r in FakeVision.requests if r["path"].startswith(("/debug/", "/test-runs/"))]
        self.assertIn("/debug/find?name=Pay+ment&os=iOS", paths)
        self.assertIn(f"/debug/runs/{RUN}/tree?side=baseline&nodes=text%3A%2Fa%2C+b%2F%0Aid%3Atitle", paths)
        self.assertIn(f"/debug/variations/{VARIATION}/baselines/{VERSION_ID}/tree?full=1", paths)
        # reading only: no request that writes (REQ-084-17)
        self.assertEqual({r["method"] for r in FakeVision.requests}, {"GET"})

    def test_mcp_images_come_as_image_blocks(self):
        self.configure()
        thumbs, full, version, undone = self.mcp(
            ("vision_images", {"run": RUN}),
            ("vision_images", {"run": RUN, "which": ["current"], "full": True}),
            ("vision_images", {"baseline": VARIATION, "baseline_version": VERSION_ID}),
            ("vision_images", {"baseline": VARIATION, "baseline_version": "gone"}),
        )
        pictures = [b for b in thumbs["content"] if b["type"] == "image"]
        self.assertEqual([b["mimeType"] for b in pictures], ["image/png"] * 3)
        # thumbnails unless the full size is asked; a missing thumbnail falls back to the picture
        self.assertEqual([base64.b64decode(b["data"])[len(PNG):] for b in pictures],
                         [b"image.thumb.png", b"baseline.png", b"diff.png"])
        self.assertEqual(base64.b64decode(full["content"][1]["data"])[len(PNG):], b"image.png")
        self.assertEqual(base64.b64decode(version["content"][1]["data"])[len(PNG):], b"v1.png")
        self.assertIn("no picture", undone["content"][0]["text"])

    def test_mcp_trend_reads_the_run_trend(self):
        self.configure()
        (trend,) = self.mcp(("vision_trend", {"run": f"http://vision/p?testId={RUN}"}))
        self.assertEqual(json.loads(trend["content"][0]["text"])[0]["buildNumber"], 3)

    def test_check_names_the_run_to_start_reading_from(self):
        self.configure()
        png = self.files / "screen.png"
        png.write_bytes(PNG)
        code, out, err = self.run_cli("check", "Payment", "--png", str(png))
        self.assertEqual(code, 0, err)
        self.assertIn("Run id: run-1", out)


if __name__ == "__main__":
    unittest.main(verbosity=2)
