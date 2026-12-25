"""Opens the WAD preview in its own window. Files and folders on the command line are loaded at once.

wad_preview.pyw [--port N] [--no-window] [file.wad | folder ...]
"""
import http.server, json, os, shutil, subprocess, sys, threading, time, urllib.parse, webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))
TYPES = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".png": "image/png", ".ico": "image/x-icon", ".mp3": "audio/mpeg"}
PORT = 47813  # fixed, because the browser keeps the settings per address
seen = [time.monotonic(), False]  # last sign of life, window closed

def collect(args):
    out = []
    for a in args:
        if os.path.isdir(a):
            for d, _, names in os.walk(a):
                out += [os.path.join(d, n) for n in sorted(names) if n.lower().endswith((".wad", ".bnr"))]
        elif os.path.isfile(a):
            out.append(a)
    return [os.path.abspath(p) for p in out][:480]

class Handler(http.server.BaseHTTPRequestHandler):
    files = []
    def log_message(self, *a): pass
    def send(self, code, kind, body):
        self.send_response(code); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store"); self.end_headers()
        if self.command != "HEAD": self.wfile.write(body)
    def do_GET(self):
        # Other web pages must not reach the files through a rebound host name
        if self.headers.get("Host", "").split(":")[0] not in ("127.0.0.1", "localhost"): return self.send(403, "text/plain", b"")
        seen[0] = time.monotonic(); path = urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
        if path == "/api/files": seen[1] = False; return self.send(200, "application/json", json.dumps([os.path.basename(p) for p in self.files]).encode())
        if path == "/api/ping": seen[1] = False; return self.send(200, "text/plain", b"")
        try:
            if path.startswith("/api/file/"): p, kind = self.files[int(path[10:])], "application/octet-stream"
            else:
                p = os.path.normpath(os.path.join(ROOT, path.lstrip("/") or "index.html")); kind = TYPES.get(os.path.splitext(p)[1])
                if not p.startswith(ROOT + os.sep) or not kind: raise FileNotFoundError
            with open(p, "rb") as f: body = f.read()
        except (OSError, ValueError, IndexError): return self.send(404, "text/plain", b"not found")
        self.send(200, kind, body)
    do_HEAD = do_GET
    def do_POST(self):
        if self.path == "/api/bye": seen[0] = time.monotonic(); seen[1] = True
        self.send(200, "text/plain", b"")

class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False  # on Windows this would let two servers share one port

def serve(port):
    if port: return Server(("127.0.0.1", port), Handler)
    try: return Server(("127.0.0.1", PORT), Handler)
    except OSError: return Server(("127.0.0.1", 0), Handler)  # a second window is open already

def window(url):
    pf = [os.environ.get(k, "") for k in ("ProgramFiles", "ProgramFiles(x86)", "LocalAppData")]
    for exe in ("Google\\Chrome\\Application\\chrome.exe", "Microsoft\\Edge\\Application\\msedge.exe"):
        for base in pf:
            p = os.path.join(base, exe)
            if base and os.path.isfile(p): subprocess.Popen([p, "--app=" + url, "--window-size=1320,800", "--autoplay-policy=no-user-gesture-required"]); return
    webbrowser.open(url)

def main():
    args = sys.argv[1:]; port = 0; show = True
    if "--port" in args: i = args.index("--port"); port = int(args[i + 1]); del args[i:i + 2]
    if "--no-window" in args: args.remove("--no-window"); show = False
    Handler.files = collect(args); srv = serve(port)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    if show: window(f"http://127.0.0.1:{srv.server_port}/")
    while True:
        time.sleep(1); idle = time.monotonic() - seen[0]
        if show and (idle > 180 or seen[1] and idle > 4): return

if __name__ == "__main__": main()
