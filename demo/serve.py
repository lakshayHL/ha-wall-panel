#!/usr/bin/env python3
# HA Wall Panel by @lakshayHL - https://github.com/lakshayHL/ha-wall-panel - MIT licence
"""Try the custom cards in a browser without Home Assistant.

  python3 build.py config.example.json && python3 demo/serve.py      then open http://localhost:8765
"""
import http.server, json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
dashboard = json.load(open(os.path.join(ROOT, "dist", "dashboard.json"), encoding="utf-8"))
line = next(l for l in open(os.path.join(ROOT, "dist", "www", "wall-panel.js"), encoding="utf-8") if l.startswith("window.WALL_PANEL = "))
config = json.loads(line[len("window.WALL_PANEL = "):].rstrip().rstrip(";"))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=os.path.join(ROOT, "dist", "www"), **k)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/":
            self.send_response(302)
            self.send_header("Location", config["base"] + "home")
            self.end_headers()
        elif path == "/demo-data.json":
            self.reply(json.dumps({"config": config, "dashboard": dashboard}).encode(), "application/json")
        elif path.startswith(config["base"]):
            self.reply(open(os.path.join(ROOT, "demo", "index.html"), "rb").read(), "text/html; charset=utf-8")
        elif path.startswith("/local/"):
            self.path = self.path[len("/local"):]
            super().do_GET()
        else:
            self.send_error(404)

    def reply(self, body, kind):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


print(f"http://localhost:{PORT}")
http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
