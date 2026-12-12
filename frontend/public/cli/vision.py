#!/usr/bin/env python3
"""Vision CLI: send the screen you are looking at to Vision for a check.

For manual testing. Takes a screenshot and the UI tree from a connected
Android device (adb), an Appium session (Android or iOS), an iOS simulator
(screenshot only) or files, sends them as one check and prints what Vision
found: status against the baseline, changed elements, hidden changes,
accessibility issues, and a link to the review page.

    python3 vision.py config --api https://vision-api.example --key API_KEY --project "Mobile app"
    python3 vision.py check "Payment"                  # from the only adb device
    python3 vision.py check "Payment" --serial emulator-5554
    python3 vision.py check "Payment" --appium http://127.0.0.1:4723
    python3 vision.py check "Payment" --png screen.png --xml screen.xml
    python3 vision.py start && ... check ... && python3 vision.py finish   # many checks, one build

    python3 vision.py mcp                              # MCP server (stdio) for AI assistants:
                                                       # checks, and reading runs, baselines and their history

Needs Python 3.8+ and nothing else; adb or Xcode only for those sources.
The API key is on your profile page in Vision (editor role or higher).
"""
import argparse
import base64
import gzip
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

VERSION = "1.0.0"
CONFIG_DIR = Path(os.environ.get("VISION_CONFIG_DIR") or Path.home() / ".config" / "vision")
CONFIG_FILE = CONFIG_DIR / "config.json"
SESSION_FILE = CONFIG_DIR / "session.json"
DEFAULT_BRANCH = "manual"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


class VisionError(Exception):
    pass


# ---------------------------------------------------------------- settings


def load_json(path):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return {}


def save_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2))
    try:
        path.chmod(0o600)  # holds the API key
    except OSError as error:
        # a file system without modes (a Windows share): the key is saved, the person should know it is readable
        print(f"warning: could not make {path} private: {error}", file=sys.stderr)


def settings(overrides=None):
    """Config file, then environment, then command line options."""
    result = {"branch": DEFAULT_BRANCH}
    result.update({k: v for k, v in load_json(CONFIG_FILE).items() if v})
    env = {
        "api": os.environ.get("VISION_API"),
        "key": os.environ.get("VISION_API_KEY"),
        "project": os.environ.get("VISION_PROJECT"),
        "branch": os.environ.get("VISION_BRANCH"),
        "device": os.environ.get("VISION_DEVICE"),
        "os": os.environ.get("VISION_OS"),
    }
    result.update({k: v for k, v in env.items() if v})
    result.update({k: v for k, v in (overrides or {}).items() if v})
    missing = [name for name in ("api", "key", "project") if not result.get(name)]
    if missing:
        raise VisionError(
            "Missing " + ", ".join(missing) + ". Run: vision.py config --api URL --key API_KEY --project NAME"
        )
    result["api"] = result["api"].rstrip("/")
    return result


# ---------------------------------------------------------------- HTTP


def call(conf, method, path, body=None, quiet=False):
    request = urllib.request.Request(
        conf["api"] + path,
        method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Content-Type": "application/json", "apiKey": conf["key"], "User-Agent": f"vision-cli/{VERSION}"},
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            data = response.read()
            return json.loads(data) if data else None
    except urllib.error.HTTPError as error:
        if quiet:
            return None
        detail = error.read().decode(errors="replace")[:300]
        if error.code in (401, 403):
            raise VisionError(f"{method} {path}: not allowed ({error.code}). Check the API key and that your role is editor or admin.")
        raise VisionError(f"{method} {path} failed ({error.code}): {detail}")
    except urllib.error.URLError as error:
        if quiet:
            return None
        raise VisionError(f"Cannot reach {conf['api']}: {error.reason}")


# ---------------------------------------------------------------- capture


def run(command, binary=False, timeout=60):
    try:
        result = subprocess.run(command, capture_output=True, timeout=timeout)
    except FileNotFoundError:
        raise VisionError(f"{command[0]} not found")
    except subprocess.TimeoutExpired:
        raise VisionError(f"{' '.join(command)} timed out")
    if result.returncode != 0:
        raise VisionError(f"{' '.join(command)}: {result.stderr.decode(errors='replace').strip() or 'failed'}")
    return result.stdout if binary else result.stdout.decode(errors="replace")


def adb_devices():
    if not shutil.which("adb"):
        return []
    lines = run(["adb", "devices", "-l"]).splitlines()[1:]
    devices = []
    for line in lines:
        parts = line.split()
        if len(parts) >= 2 and parts[1] == "device":
            model = next((p.split(":", 1)[1] for p in parts if p.startswith("model:")), "")
            devices.append({"serial": parts[0], "model": model.replace("_", " ")})
    return devices


def capture_adb(serial=None):
    devices = adb_devices()
    if not devices:
        raise VisionError("No Android device: connect one (adb devices) or use --appium / --png")
    if serial is None:
        if len(devices) > 1:
            raise VisionError("Several devices are connected, pick one with --serial: " + ", ".join(d["serial"] for d in devices))
        serial = devices[0]["serial"]
    adb = ["adb", "-s", serial]

    png = run(adb + ["exec-out", "screencap", "-p"], binary=True)
    if not png.startswith(PNG_MAGIC):
        raise VisionError("adb screencap did not return a PNG")

    xml = None
    remote = "/sdcard/vision_ui.xml"
    for attempt in range(3):
        try:
            run(adb + ["shell", "uiautomator", "dump", remote], timeout=30)
            xml = run(adb + ["exec-out", "cat", remote], timeout=30)
            run(adb + ["shell", "rm", "-f", remote], timeout=10)
            break
        except VisionError:
            # "could not get idle state" while something animates
            time.sleep(1 + attempt)
    if not xml or "<hierarchy" not in xml:
        print("warning: no UI tree from uiautomator; sending the screenshot only", file=sys.stderr)
        xml = None

    def prop(name):
        try:
            return run(adb + ["shell", "getprop", name], timeout=10).strip()
        except VisionError:
            return ""

    density = None
    try:
        text = run(adb + ["shell", "wm", "density"], timeout=10)
        match = re.search(r"Override density:\s*(\d+)", text) or re.search(r"Physical density:\s*(\d+)", text)
        density = int(match.group(1)) if match else None
    except VisionError:
        density = None  # optional: the server compares without it

    activity = None
    try:
        text = run(adb + ["shell", "dumpsys", "activity", "activities"], timeout=15)
        match = re.search(r"(?:topResumedActivity|mResumedActivity)[^{]*\{[^}]*?\s([\w.]+/[\w.$]+)", text)
        if match:
            activity = match.group(1).split("/", 1)[1]
    except VisionError:
        activity = None  # optional: only names the screen

    release = prop("ro.build.version.release")
    return {
        "png": png,
        "xml": xml,
        "format": "appium-android" if xml else None,
        "density": density,
        "activity": activity,
        "device": prop("ro.product.model") or serial,
        "os": f"Android {release}" if release else "Android",
    }


def appium_get(base, path):
    try:
        with urllib.request.urlopen(base.rstrip("/") + path, timeout=60) as response:
            return json.loads(response.read()).get("value")
    except urllib.error.HTTPError as error:
        raise VisionError(f"Appium {path} failed ({error.code}): {error.read().decode(errors='replace')[:200]}")
    except urllib.error.URLError as error:
        raise VisionError(f"Cannot reach Appium at {base}: {error.reason}")


def capture_appium(base, session=None):
    if not session:
        sessions = None
        for path in ("/appium/sessions", "/sessions"):  # Appium 2, then 1
            try:
                sessions = appium_get(base, path)
                break
            except VisionError:
                continue
        if not sessions:
            raise VisionError("No Appium session found; start one or pass --session")
        session = sessions[0]["id"]
    caps = appium_get(base, f"/session/{session}") or {}
    png = base64.b64decode(appium_get(base, f"/session/{session}/screenshot"))
    xml = appium_get(base, f"/session/{session}/source")
    platform = str(caps.get("platformName") or caps.get("appium:platformName") or "").lower()
    ios = platform == "ios" or "XCUIElementType" in (xml or "")[:5000]
    version = caps.get("platformVersion") or caps.get("appium:platformVersion") or ""
    density = caps.get("deviceScreenDensity") or caps.get("appium:deviceScreenDensity")
    return {
        "png": png,
        "xml": xml,
        "format": "appium-ios" if ios else "appium-android",
        "density": int(density) if density and not ios else None,
        "activity": None,
        "device": caps.get("deviceName") or caps.get("appium:deviceName") or caps.get("deviceModel") or "",
        "os": f"{'iOS' if ios else 'Android'} {version}".strip(),
    }


def capture_simulator():
    if not shutil.which("xcrun"):
        raise VisionError("xcrun not found (Xcode is needed for the iOS simulator)")
    with tempfile.TemporaryDirectory() as folder:
        target = Path(folder) / "screen.png"
        run(["xcrun", "simctl", "io", "booted", "screenshot", "--type=png", str(target)])
        png = target.read_bytes()
    device = ""
    try:
        listing = json.loads(run(["xcrun", "simctl", "list", "devices", "booted", "-j"]))
        for runtime, items in listing.get("devices", {}).items():
            for item in items:
                if item.get("state") == "Booted":
                    version = re.sub(r".*iOS-(\d+)-(\d+).*", r"iOS \1.\2", runtime)
                    return {"png": png, "xml": None, "format": None, "density": None, "activity": None,
                            "device": item.get("name", ""), "os": version}
    except (VisionError, ValueError):
        listing = None  # no simulator to name: the screenshot alone below
    print("warning: screenshot only; for the UI tree use --appium", file=sys.stderr)
    return {"png": png, "xml": None, "format": None, "density": None, "activity": None, "device": device, "os": "iOS"}


def capture_files(png_path, xml_path=None):
    png = Path(png_path).read_bytes()
    if not png.startswith(PNG_MAGIC):
        raise VisionError(f"{png_path} is not a PNG")
    xml = Path(xml_path).read_text(encoding="utf-8") if xml_path else None
    return {"png": png, "xml": xml, "format": None, "density": None, "activity": None, "device": "", "os": ""}


def capture(options):
    if options.get("png"):
        return capture_files(options["png"], options.get("xml"))
    if options.get("appium"):
        return capture_appium(options["appium"], options.get("session"))
    if options.get("simulator"):
        return capture_simulator()
    return capture_adb(options.get("serial"))


# ---------------------------------------------------------------- check


def start_session(conf):
    build = call(conf, "POST", "/builds", {"project": conf["project"], "branchName": conf["branch"]})
    session = {"buildId": build["id"], "projectId": build["projectId"], "api": conf["api"],
               "project": conf["project"], "branch": conf["branch"], "number": build.get("number")}
    save_json(SESSION_FILE, session)
    return session


def finish_session(conf):
    session = load_json(SESSION_FILE)
    if not session:
        return None
    try:
        call(conf, "PATCH", f"/builds/{session['buildId']}", {})
    finally:
        SESSION_FILE.unlink(missing_ok=True)
    return session


def open_session(conf):
    session = load_json(SESSION_FILE)
    if session and session.get("api") == conf["api"] and session.get("project") == conf["project"] \
            and session.get("branch") == conf["branch"]:
        return session
    return None


def own_build_for(conf):
    build = call(conf, "POST", "/builds", {"project": conf["project"], "branchName": conf["branch"]})
    return {"buildId": build["id"], "projectId": build["projectId"]}


def check(conf, name, shot, tags=None, device=None, os_name=None, details=True):
    session = open_session(conf)
    own_build = session is None
    build = own_build_for(conf) if own_build else session
    body = {
        "name": name,
        "imageBase64": base64.b64encode(shot["png"]).decode(),
        "buildId": build["buildId"],
        "projectId": build["projectId"],
        "branchName": conf["branch"],
        # the baseline is per device: naming it as the autotests do compares with their baselines
        "device": device or conf.get("device") or shot.get("device") or "",
        "os": os_name or conf.get("os") or shot.get("os") or "",
    }
    if tags:
        body["customTags"] = tags
    if shot.get("xml"):
        body["uiTree"] = base64.b64encode(gzip.compress(shot["xml"].encode("utf-8"))).decode()
        if shot.get("format"):
            body["uiTreeFormat"] = shot["format"]
        if shot.get("density"):
            body["deviceDensity"] = shot["density"]
        if shot.get("activity"):
            body["uiActivity"] = shot["activity"]
    try:
        result = call(conf, "POST", "/test-runs", body)
    finally:
        if own_build:
            call(conf, "PATCH", f"/builds/{build['buildId']}", {}, quiet=True)
    report = {"name": name, "device": body["device"], "os": body["os"], "result": result}
    if details and result.get("id"):
        report["a11y"] = call(conf, "GET", f"/test-runs/{result['id']}/a11y", quiet=True)
        report["structure"] = call(conf, "GET", f"/test-runs/{result['id']}/structure", quiet=True)
    return report


STATUS_TEXT = {
    "new": "new: no baseline yet; approve it in Vision to make it the baseline",
    "ok": "matches the baseline",
    "unresolved": "differs from the baseline",
    "autoApproved": "matches an approved baseline",
    "failed": "failed",
}


def describe(report):
    result = report["result"] or {}
    lines = []
    title = " · ".join(part for part in (report["name"], report["device"], report["os"]) if part)
    lines.append(title)
    status = result.get("status", "?")
    diff = result.get("diffPercent")
    lines.append(f"Status: {STATUS_TEXT.get(status, status)}" + (f" (diff {diff:.2f}%)" if diff else ""))

    structure = report.get("structure") or {}
    for change in structure.get("invisible") or []:
        lines.append(f"Hidden change: {change.get('element')}: {change.get('before')} → {change.get('after')}")
    changed = [area.get("element") for area in structure.get("regions") or [] if area.get("element")]
    if changed:
        lines.append("Changed: " + ", ".join(dict.fromkeys(changed)))

    a11y = report.get("a11y")
    if a11y:
        summary = a11y.get("summary", {})
        lines.append(f"Accessibility: {summary.get('new', 0)} new, {summary.get('total', 0)} total")
        for violation in sorted(a11y.get("violations") or [], key=lambda v: v.get("status") != "new")[:10]:
            mark = "NEW " if violation.get("status") == "new" else "    "
            tracked = f" [{violation['issue'].get('jiraKey')}]" if violation.get("issue", {}).get("jiraKey") else ""
            lines.append(f"  {mark}{violation.get('title')}: {violation.get('message')}{tracked}")
    elif result.get("a11y"):
        lines.append(f"Accessibility: {result['a11y']['newCount']} new, {result['a11y']['totalCount']} total")
    elif not (report.get("structure") or {}).get("hasUiTree"):
        lines.append("Accessibility: not checked (no UI tree)")

    if result.get("url"):
        lines.append(f"Review: {result['url']}")
    if result.get("id"):
        # where an assistant starts reading the run (084)
        lines.append(f"Run id: {result['id']}")
    return "\n".join(lines)


# ---------------------------------------------------------------- reading (084)


UUID = r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"


def parse_ref(value):
    """A run or a baseline from what the person pasted: an id, or a link from the interface.

    Returns (kind, id): kind is "run" for a comparison link (…?testId=…), "variation" for a
    baseline history link (/variations/details/…), None for a bare id.
    """
    text = (value or "").strip()
    found = re.search(r"[?&]testId=(" + UUID + ")", text)
    if found:
        return "run", found.group(1).lower()
    found = re.search(r"/variations/details/(" + UUID + ")", text)
    if found:
        return "variation", found.group(1).lower()
    if re.fullmatch(UUID, text):
        return None, text.lower()
    raise VisionError(f"Not an id or a Vision link: {text[:100]!r}")


def run_id(value):
    kind, ref = parse_ref(value)
    if kind == "variation":
        raise VisionError("That is a baseline history link; give a comparison link or a run id")
    return ref


def variation_id(conf, value):
    """A baseline: from its history link or id, or the one a run was compared with."""
    kind, ref = parse_ref(value)
    if kind == "run":
        variation = call(conf, "GET", f"/debug/runs/{ref}").get("variationId")
        if not variation:
            raise VisionError("That run has no baseline of its own (it was never approved)")
        return variation
    return ref


def query(**params):
    clean = {k: v for k, v in params.items() if v not in (None, "", False)}
    return ("?" + urllib.parse.urlencode(clean)) if clean else ""


def tree_query(arguments):
    nodes = arguments.get("nodes")
    if isinstance(nodes, list):
        # one per line: a selector or a text may hold commas
        nodes = "\n".join(str(node) for node in nodes)
    return {"nodes": nodes, "full": "1" if arguments.get("full") else None}


def fetch_image(conf, name, signatures):
    """A stored picture by the signature the answer carried (043)."""
    sig = (signatures or {}).get(name)
    if not sig:
        raise VisionError(f"No signature for {name}")
    url = conf["api"] + "/images/" + urllib.parse.quote(name) + query(sig=sig)
    request = urllib.request.Request(url, headers={"User-Agent": f"vision-cli/{VERSION}"})
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        raise VisionError(f"Image {name} failed ({error.code})")
    except urllib.error.URLError as error:
        raise VisionError(f"Cannot reach {conf['api']}: {error.reason}")


def run_pictures(run, which, full):
    """File names of a run's pictures; thumbnails unless the full size is asked."""
    names = {
        "current": run.get("imageName") if full else (run.get("imageThumbnailName") or run.get("imageName")),
        "baseline": run.get("baselineName"),
        "diff": run.get("diffName") if full else (run.get("diffThumbnailName") or run.get("diffName")),
    }
    return [(side, names.get(side)) for side in which]


def images(conf, arguments):
    which = arguments.get("which") or ["current", "baseline", "diff"]
    full = bool(arguments.get("full"))
    blocks = []
    if arguments.get("baseline_version"):
        variation = variation_id(conf, arguments.get("baseline") or arguments.get("run") or "")
        history = call(conf, "GET", f"/debug/variations/{variation}/history")
        entry = next((e for e in history.get("entries") or [] if e.get("baselineId") == arguments["baseline_version"]), None)
        if not entry:
            raise VisionError(f"No version {arguments['baseline_version']} in that baseline's history")
        if not entry.get("baselineName"):
            return [{"type": "text", "text": "This version has no picture: Undo deleted it with the approval."}]
        pictures, signatures = [("version", entry["baselineName"])], entry.get("fileSignatures")
    else:
        run = call(conf, "GET", f"/debug/runs/{run_id(arguments.get('run') or '')}")
        pictures, signatures = run_pictures(run, which, full), run.get("fileSignatures")
    for label, name in pictures:
        if not name:
            blocks.append({"type": "text", "text": f"{label}: none"})
            continue
        blocks.append({"type": "text", "text": f"{label}: {name}"})
        data = fetch_image(conf, name, signatures)
        blocks.append({"type": "image", "data": base64.b64encode(data).decode(), "mimeType": "image/png"})
    return blocks


def as_text(data):
    return json.dumps(data, indent=1, ensure_ascii=False)


# ---------------------------------------------------------------- MCP


MCP_TOOLS = [
    {
        "name": "vision_check",
        "description": "Take the screen currently shown on the test device (adb, Appium or iOS simulator) or given files, "
                       "send it to Vision as a named check and return what Vision found: status against the baseline, "
                       "changed elements, hidden changes, accessibility issues and a review link.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "Check name, e.g. 'Payment' or 'Payment – error state'"},
                "serial": {"type": "string", "description": "adb device serial when several are connected"},
                "appium": {"type": "string", "description": "Appium server URL, to take the screen from its session"},
                "simulator": {"type": "boolean", "description": "Take a screenshot of the booted iOS simulator"},
                "png": {"type": "string", "description": "Path to a screenshot instead of a device"},
                "xml": {"type": "string", "description": "Path to the UI tree XML going with png"},
                "tags": {"type": "string", "description": "Custom tags, e.g. 'dark'"},
                "branch": {"type": "string", "description": "Branch to check against (default: manual)"},
            },
            "required": ["name"],
        },
    },
    {
        "name": "vision_find",
        "description": "Find checks (a check on one device, OS and branch has one baseline) by part of the name, "
                       "in the projects you can open. Returns each one's baseline id (variationId), whether it has a "
                       "baseline and its last run. At most 50.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "name": {"type": "string", "description": "Part of the check name"},
                "device": {"type": "string"},
                "os": {"type": "string"},
                "branch": {"type": "string", "description": "Exact branch name"},
                "tags": {"type": "string"},
                "project": {"type": "string", "description": "Project name or id"},
            },
            "required": ["name"],
        },
    },
    {
        "name": "vision_run",
        "description": "Everything about one run of a check in a build: device, branch, build, status, difference "
                       "and threshold, which baseline version it was compared with, what was compared, element "
                       "changes, hidden changes, rules and what each found, ignored areas.",
        "inputSchema": {
            "type": "object",
            "properties": {"run": {"type": "string", "description": "Run id or the comparison link from Vision"}},
            "required": ["run"],
        },
    },
    {
        "name": "vision_images",
        "description": "Pictures to look at: a run's screenshot, the baseline it was compared with and the "
                       "difference (thumbnails unless full), or the picture of one version of a baseline.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "run": {"type": "string", "description": "Run id or comparison link"},
                "which": {"type": "array", "items": {"type": "string", "enum": ["current", "baseline", "diff"]}},
                "full": {"type": "boolean", "description": "Full size instead of thumbnails"},
                "baseline": {"type": "string", "description": "Baseline id or history link, with baseline_version"},
                "baseline_version": {"type": "string", "description": "A version id from vision_baseline_history"},
            },
        },
    },
    {
        "name": "vision_baseline",
        "description": "What a baseline holds now: picture, whether it has a UI tree, rules of the screen and the "
                       "project, ignored areas, comment, feature, who approved it, when and from which run.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "baseline": {"type": "string",
                             "description": "Baseline id (variationId), its history link, or a run id or comparison link"},
            },
            "required": ["baseline"],
        },
    },
    {
        "name": "vision_baseline_history",
        "description": "How a baseline became what it is: every version newest first, with who approved it, when, "
                       "how (approved from a run or transferred from a branch), the build and run, and the run's "
                       "difference; approvals someone undid are listed too, marked undone.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "baseline": {"type": "string",
                             "description": "Baseline id (variationId), its history link, or a run id or comparison link"},
            },
            "required": ["baseline"],
        },
    },
    {
        "name": "vision_tree",
        "description": "A UI tree. By default only the node count and the element changes (from the baseline to the "
                       "run, or from the version before), not the whole tree; name nodes to get just them; full for "
                       "every node. For a run give run and side; for a baseline version give baseline and baseline_version.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "run": {"type": "string", "description": "Run id or comparison link"},
                "side": {"type": "string", "enum": ["current", "baseline"], "description": "Default: current"},
                "baseline": {"type": "string", "description": "Baseline id or history link"},
                "baseline_version": {"type": "string", "description": "A version id from vision_baseline_history"},
                "against": {"type": "string", "description": "Another version id to compare with (default: the one before)"},
                "nodes": {"type": "array", "items": {"type": "string"},
                          "description": "Element keys, selectors (id:, class:, text:, xpath:) or texts"},
                "full": {"type": "boolean", "description": "Every node of the tree"},
            },
        },
    },
    {
        "name": "vision_trend",
        "description": "The last runs (up to 20) of the same check on the same device and branch, up to this one, "
                       "oldest first: build, time, status, difference.",
        "inputSchema": {
            "type": "object",
            "properties": {"run": {"type": "string", "description": "Run id or comparison link"}},
            "required": ["run"],
        },
    },
    {
        "name": "vision_devices",
        "description": "List Android devices connected over adb.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "vision_session",
        "description": "Start or finish a session: checks sent while it is open go to one build.",
        "inputSchema": {
            "type": "object",
            "properties": {"action": {"type": "string", "enum": ["start", "finish"]}},
            "required": ["action"],
        },
    },
]


def mcp_call(name, arguments):
    if name == "vision_devices":
        devices = adb_devices()
        return "\n".join(f"{d['serial']} {d['model']}" for d in devices) or "No adb devices."
    if name == "vision_session":
        conf = settings()
        if arguments.get("action") == "start":
            session = start_session(conf)
            return f"Session started: build #{session.get('number')} on branch {conf['branch']}."
        session = finish_session(conf)
        return "Session finished." if session else "No open session."
    if name == "vision_check":
        conf = settings({"branch": arguments.get("branch")})
        shot = capture(arguments)
        return describe(check(conf, arguments["name"], shot, tags=arguments.get("tags")))
    if name in READERS:
        return READERS[name](settings(), arguments)
    raise VisionError(f"Unknown tool {name}")


def read_tree(conf, arguments):
    if arguments.get("baseline_version"):
        variation = variation_id(conf, arguments.get("baseline") or arguments.get("run") or "")
        path = f"/debug/variations/{variation}/baselines/{arguments['baseline_version']}/tree"
        return as_text(call(conf, "GET", path + query(against=arguments.get("against"), **tree_query(arguments))))
    if not arguments.get("run"):
        raise VisionError("Give run (with side) or baseline with baseline_version")
    path = f"/debug/runs/{run_id(arguments['run'])}/tree"
    return as_text(call(conf, "GET", path + query(side=arguments.get("side"), **tree_query(arguments))))


# read-only tools: nothing here approves, rejects or changes anything (REQ-084-17)
READERS = {
    "vision_find": lambda conf, a: as_text(call(conf, "GET", "/debug/find" + query(
        name=a.get("name"), device=a.get("device"), os=a.get("os"), branch=a.get("branch"),
        tags=a.get("tags"), project=a.get("project")))),
    "vision_run": lambda conf, a: as_text(call(conf, "GET", f"/debug/runs/{run_id(a.get('run'))}")),
    "vision_images": images,
    "vision_baseline": lambda conf, a: as_text(
        call(conf, "GET", f"/debug/variations/{variation_id(conf, a.get('baseline'))}/baseline")),
    "vision_baseline_history": lambda conf, a: as_text(
        call(conf, "GET", f"/debug/variations/{variation_id(conf, a.get('baseline'))}/history")),
    "vision_tree": read_tree,
    "vision_trend": lambda conf, a: as_text(call(conf, "GET", f"/test-runs/{run_id(a.get('run'))}/trend")),
}


def mcp_serve(stdin=sys.stdin, stdout=sys.stdout):
    """Minimal MCP server over stdio (newline-delimited JSON-RPC)."""

    def send(message):
        stdout.write(json.dumps(message) + "\n")
        stdout.flush()

    for line in stdin:
        line = line.strip()
        if not line:
            continue
        try:
            message = json.loads(line)
        except ValueError:
            send({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}})
            continue
        method, request_id = message.get("method"), message.get("id")
        if request_id is None:
            continue  # notifications need no answer
        if method == "initialize":
            requested = (message.get("params") or {}).get("protocolVersion") or "2024-11-05"
            result = {"protocolVersion": requested, "capabilities": {"tools": {}},
                      "serverInfo": {"name": "vision", "version": VERSION}}
        elif method == "ping":
            result = {}
        elif method == "tools/list":
            result = {"tools": MCP_TOOLS}
        elif method == "tools/call":
            params = message.get("params") or {}
            try:
                answer = mcp_call(params.get("name"), params.get("arguments") or {})
                # a text, or ready content blocks (pictures come as image blocks)
                content = answer if isinstance(answer, list) else [{"type": "text", "text": answer}]
                result = {"content": content, "isError": False}
            except (VisionError, OSError, KeyError) as error:
                result = {"content": [{"type": "text", "text": f"Error: {error}"}], "isError": True}
        else:
            send({"jsonrpc": "2.0", "id": request_id, "error": {"code": -32601, "message": f"Unknown method {method}"}})
            continue
        send({"jsonrpc": "2.0", "id": request_id, "result": result})


# ---------------------------------------------------------------- CLI


def main(argv=None):
    parser = argparse.ArgumentParser(prog="vision.py", description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--version", action="version", version=VERSION)
    commands = parser.add_subparsers(dest="command")

    config = commands.add_parser("config", help="save the API URL, key and project")
    config.add_argument("--api", help="Vision API URL, e.g. http://vision:4200")
    config.add_argument("--key", help="your API key (profile page in Vision)")
    config.add_argument("--project", help="project name or id")
    config.add_argument("--branch", help=f"branch to check against (default {DEFAULT_BRANCH})")
    config.add_argument("--device", help="device name to send instead of the model, as the autotests name it")
    config.add_argument("--os", dest="os_name", help="OS to send instead of the detected one, as the autotests name it")

    def source_options(sub):
        sub.add_argument("--serial", help="adb device serial when several are connected")
        sub.add_argument("--appium", help="Appium server URL: take the screen from its session (Android or iOS)")
        sub.add_argument("--session", help="Appium session id (default: the first one)")
        sub.add_argument("--simulator", action="store_true", help="booted iOS simulator, screenshot only")
        sub.add_argument("--png", help="screenshot file instead of a device")
        sub.add_argument("--xml", help="UI tree file going with --png")

    check_cmd = commands.add_parser("check", help="send the current screen as a check")
    check_cmd.add_argument("name", help="check name, e.g. 'Payment' or 'Payment – error state'")
    source_options(check_cmd)
    check_cmd.add_argument("--tags", help="custom tags, e.g. dark")
    check_cmd.add_argument("--device", help="device name to show (default: from the device)")
    check_cmd.add_argument("--os", dest="os_name", help="OS to show (default: from the device)")
    check_cmd.add_argument("--branch", help="branch to check against")
    check_cmd.add_argument("--project", help="project name or id")
    check_cmd.add_argument("--json", action="store_true", help="print the raw result as JSON")

    capture_cmd = commands.add_parser("capture", help="save the current screen to files without sending it")
    capture_cmd.add_argument("output", help="file name without extension; writes .png and .xml")
    source_options(capture_cmd)

    commands.add_parser("devices", help="list adb devices")
    commands.add_parser("start", help="open a session: following checks go to one build")
    commands.add_parser("finish", help="close the session")
    commands.add_parser("mcp", help="run as an MCP server over stdio")

    args = parser.parse_args(argv)
    try:
        if args.command == "config":
            current = load_json(CONFIG_FILE)
            current.update({k: v for k, v in {"api": args.api, "key": args.key, "project": args.project,
                                              "branch": args.branch, "device": args.device,
                                              "os": args.os_name}.items() if v})
            save_json(CONFIG_FILE, current)
            # the key is shown by its last characters only, and not at all when it is short
            shown = {k: (("•••" + v[-4:]) if len(v) > 12 else "•••") if k == "key" and v else v
                     for k, v in current.items()}
            print(f"Saved to {CONFIG_FILE}: {json.dumps(shown, ensure_ascii=False)}")
        elif args.command == "check":
            conf = settings({"branch": args.branch, "project": args.project})
            shot = capture(vars(args))
            report = check(conf, args.name, shot, tags=args.tags, device=args.device, os_name=args.os_name)
            print(json.dumps(report, indent=2, ensure_ascii=False) if args.json else describe(report))
        elif args.command == "capture":
            shot = capture(vars(args))
            Path(args.output + ".png").write_bytes(shot["png"])
            if shot.get("xml"):
                Path(args.output + ".xml").write_text(shot["xml"], encoding="utf-8")
            print(f"Saved {args.output}.png" + (f" and {args.output}.xml" if shot.get("xml") else ""))
        elif args.command == "devices":
            devices = adb_devices()
            print("\n".join(f"{d['serial']}\t{d['model']}" for d in devices) or "No adb devices.")
        elif args.command == "start":
            session = start_session(settings())
            print(f"Session started: build #{session.get('number')}. Checks go to it until 'vision.py finish'.")
        elif args.command == "finish":
            session = finish_session(settings())
            print("Session finished." if session else "No open session.")
        elif args.command == "mcp":
            mcp_serve()
        else:
            parser.print_help()
        return 0
    except VisionError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
