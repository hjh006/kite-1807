"""Private local verification. Never log raw HTTP bodies, session keys or child diagnostics."""
import http.client
import json
import os
import re
import signal
import socket
import subprocess
import sys
import threading
import time
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

HOST, PORT = "127.0.0.1", 8207
PYTHON = str(Path(os.environ.get("VIRTUAL_ENV") or ".venv") / "bin" / "python")
OUTPUT = Path(os.environ.setdefault("KITE_EVIDENCE", "runs"))


class Failure(Exception):
    """Messages here are safe to display without paths or request payloads."""


def require(condition, message):
    if not condition:
        raise Failure(message)


def check_port():
    with socket.socket() as sock:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind((HOST, PORT))
            sock.listen(1)
        except OSError:
            raise Failure("Port 8207 unavailable. Stop the existing server yourself.") from None


def request(path, status, *, body=None, key=None):
    conn = http.client.HTTPConnection(HOST, PORT, timeout=4)
    headers = {"X-Session-Token": key} if key else {}
    if body is not None:
        headers["Content-Type"] = "application/json"
    try:
        conn.request("POST" if body is not None else "GET", "/api/v1" + path,
                     json.dumps(body) if body is not None else None, headers)
        res = conn.getresponse()
        require(res.status == status, f"{path} expected {status}, got {res.status}")
        return json.loads(res.read()), res.getheader("X-Session-Token")
    finally:
        conn.close()


def ready():
    require(request("/health", 200)[0] == {"status": "ok"}, "Unexpected health response")
    expected = json.loads(Path("docs/openapi.json").read_text(encoding="utf-8"))
    schema = request("/openapi.json", 200)[0]
    require(schema == expected and schema.get("paths"), "OpenAPI snapshot mismatch")
    print("PASS HTTP health 200, docs/openapi.json equals live schema")


def stop(proc):
    # This group belongs to this Popen child. Never look up or kill a port owner.
    if proc.poll() is None:
        for sig in (signal.SIGTERM, signal.SIGKILL):
            try:
                os.killpg(proc.pid, sig)
                proc.wait(timeout=8)
                break
            except ProcessLookupError:
                break
            except subprocess.TimeoutExpired:
                continue
        proc.wait(timeout=1)


@contextmanager
def server(round_number):
    check_port()
    print(f"START {round_number} sh start.sh")
    with subprocess.Popen(["sh", "start.sh"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          start_new_session=True) as proc:
        listening = threading.Event()

        def observe():
            for line in proc.stdout:
                if b"Uvicorn running on http://127.0.0.1:8207 " in line:
                    listening.set()

        try:
            threading.Thread(target=observe, daemon=True).start()
            deadline = time.monotonic() + 240
            while not listening.wait(0.1):
                require(proc.poll() is None, "start.sh exited before listening. Check dependencies and build.")
                require(time.monotonic() < deadline, "start.sh timed out")
            # A pre-existing HTTP service must not satisfy our health probe.
            require(proc.poll() is None, "Server exited")
            ready()
            yield
            require(proc.poll() is None, "Server stopped during verification")
        finally:
            stop(proc)
    check_port()
    print(f"STOP {round_number} owned server stopped, port free")


def run(label, cmd, *, browser=False):
    print("RUN", label)
    with subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                          errors="replace", start_new_session=True) as proc:
        try:
            out, err = proc.communicate(timeout=240)
        finally:
            stop(proc)
    if browser:
        try:
            report = json.loads(out)
        except ValueError:
            raise Failure(label + " did not return a JSON summary") from None
        require(isinstance(report, dict), label + " invalid report")
        if cmd[-1] == "tests/speed.mjs":
            # Only the fixed local measurement report is saved, never raw child logs.
            (OUTPUT / "speed.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
            rows = report.get("runs", [])
            require(len(rows) == 3 and all(row.get("pass") is True for row in rows),
                    "First screen check failed. Inspect speed.json.")
        require(report.get("pass") is True, label + " pass flag missing or false")
    elif "unittest" in cmd:
        for name in re.findall(r"^(test_[a-zA-Z0-9_]+) [^\n]* \.\.\. ok$", err, re.M):
            print("  PASS", name)
        count = re.search(r"^Ran ([1-9][0-9]*) tests? in [0-9.]+s$", err, re.M)
        require(count and err.strip().endswith("OK"), "Contract suite failed, skipped or empty")
        print("  Tests:", count[1])
    require(proc.returncode == 0, label + " failed, exit " + str(proc.returncode))
    print("PASS", label)


def main():
    require(sys.version_info[:2] == (3, 12), "Python 3.12 required")
    for file in ("docs/openapi.json", "tests/e2e.mjs", "tests/speed.mjs"):
        require(Path(file).is_file(), "Missing " + file)
    require(not OUTPUT.resolve().is_relative_to(Path("evidence").resolve()),
            "Use a separate output directory. Archived evidence is read-only.")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    print("Python", sys.version.split()[0], "verification started", datetime.now(UTC).isoformat())
    with server(1):
        run("npm run audit:bundle", ["npm", "run", "audit:bundle"])
        run("python -B -m unittest -v server.test_contract",
            [PYTHON, "-B", "-m", "unittest", "-v", "server.test_contract"])
        for name in ("tests/e2e.mjs", "tests/speed.mjs"):
            run("node " + name, ["node", name], browser=True)
        _, key = request("/agent/sessions", 200, body={
            "source_channel": "poster", "consent": True, "consent_version": "h5-v1",
            "consent_at": datetime.now(UTC).isoformat(),
        })
        require(key, "Missing synthetic session header")
        request("/me", 200, key=key)
        print("PASS fresh synthetic session accepted before restart")
    with server(2):
        result, _ = request("/me", 401, key=key)
        require(result.get("code") == "SESSION_EXPIRED", "Unexpected restart error code")
        require(request("/health", 200)[0] == {"status": "ok"}, "Unhealthy after restart")
        print("PASS old session rejected after restart, HTTP 401. Health 200.")
    print("PASS verification completed", datetime.now(UTC).isoformat())


def interrupt(signum, frame):
    raise KeyboardInterrupt


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, interrupt)
    try:
        main()
    except (KeyboardInterrupt, Exception) as exc:
        message = str(exc) if isinstance(exc, Failure) else type(exc).__name__
        print("FAIL", message, file=sys.stderr)
        sys.exit(1)
