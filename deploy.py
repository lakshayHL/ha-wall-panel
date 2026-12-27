#!/usr/bin/env python3
# HA Wall Panel by @lakshayHL - https://github.com/lakshayHL/ha-wall-panel - MIT licence
"""Optional: creates/updates the dashboard and its resource in Home Assistant over the WebSocket API.

  export HA_URL=http://homeassistant.local:8123
  export HA_TOKEN_FILE=~/.config/homeassistant/token     (a long-lived access token, or set HA_TOKEN)
  python3 deploy.py

It does NOT copy files: put dist/www, dist/themes and dist/packages in place first (see README).
It replaces the dashboard at your configured url_path, after saving the old one to backup/. Standard library only.
"""
import base64, hashlib, json, os, socket, ssl, struct, sys, time, urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))


class HomeAssistant:
    """Just enough WebSocket client to talk to Home Assistant."""

    def __init__(self, url, token):
        u = urllib.parse.urlparse(url)
        port = u.port or (443 if u.scheme == "https" else 80)
        self.sock = socket.create_connection((u.hostname, port), timeout=30)
        if u.scheme == "https":
            self.sock = ssl.create_default_context().wrap_socket(self.sock, server_hostname=u.hostname)
        key = base64.b64encode(os.urandom(16)).decode()
        self.sock.sendall((f"GET /api/websocket HTTP/1.1\r\nHost: {u.hostname}:{port}\r\nUpgrade: websocket\r\n"
                           f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n").encode())
        self.buf = b""
        while b"\r\n\r\n" not in self.buf:
            self.buf += self._chunk()
        head, self.buf = self.buf.split(b"\r\n\r\n", 1)
        if b" 101 " not in head.split(b"\r\n")[0]:
            sys.exit("Home Assistant refused the connection: " + head.split(b"\r\n")[0].decode())
        self.n = 0
        self._recv()                                        # auth_required
        self._send({"type": "auth", "access_token": token})
        if self._recv()["type"] != "auth_ok":
            sys.exit("Home Assistant did not accept the token")

    def _chunk(self):
        data = self.sock.recv(65536)
        if not data:
            raise EOFError("connection closed")
        return data

    def _read(self, n):
        while len(self.buf) < n:
            self.buf += self._chunk()
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def _recv(self):
        msg = b""
        while True:
            b1, b2 = self._read(2)
            n = b2 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._read(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._read(8))[0]
            data, op = self._read(n), b1 & 0x0F
            if op == 8:
                raise EOFError("Home Assistant closed the connection")
            if op in (9, 10):                               # ping / pong
                if op == 9:
                    self._frame(0x8A, data)
                continue
            msg += data
            if b1 & 0x80:
                return json.loads(msg)

    def _frame(self, first, data):
        mask, n = os.urandom(4), len(data)
        size = bytes([0x80 | n]) if n < 126 else bytes([0xFE]) + struct.pack(">H", n) if n < 65536 else bytes([0xFF]) + struct.pack(">Q", n)
        self.sock.sendall(bytes([first]) + size + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def _send(self, obj):
        self._frame(0x81, json.dumps(obj).encode())

    def call(self, type_, optional=False, **data):
        self.n += 1
        self._send({"id": self.n, "type": type_, **data})
        while True:
            r = self._recv()
            if r.get("id") == self.n and r.get("type") == "result":
                if r["success"]:
                    return r["result"]
                if optional:
                    return None
                sys.exit(f"{type_} failed: {r['error']}")


def main():
    url = os.environ.get("HA_URL")
    token = os.environ.get("HA_TOKEN")
    if not token and os.environ.get("HA_TOKEN_FILE"):
        token = open(os.path.expanduser(os.environ["HA_TOKEN_FILE"])).read().strip()
    if not url or not token:
        sys.exit(__doc__)
    try:
        dashboard = json.load(open(os.path.join(HERE, "dist", "dashboard.json"), encoding="utf-8"))
        js = open(os.path.join(HERE, "dist", "www", "wall-panel.js"), "rb").read()
    except FileNotFoundError:
        sys.exit("Run build.py first")
    path = json.load(open(os.path.join(HERE, "config.json"), encoding="utf-8")).get("url_path", "wall-panel")

    ha = HomeAssistant(url, token)
    if not any(d["url_path"] == path for d in ha.call("lovelace/dashboards/list")):
        ha.call("lovelace/dashboards/create", url_path=path, title=dashboard["title"], icon="mdi:tablet-dashboard",
                mode="storage", show_in_sidebar=True, require_admin=False)
        print("Created dashboard /" + path)
    else:
        old = ha.call("lovelace/config", optional=True, url_path=path)
        if old:
            os.makedirs(os.path.join(HERE, "backup"), exist_ok=True)
            keep = os.path.join(HERE, "backup", time.strftime(f"{path}-%Y%m%d-%H%M%S.json"))
            json.dump(old, open(keep, "w", encoding="utf-8"), ensure_ascii=False)
            print("Saved the current dashboard to", os.path.relpath(keep, HERE))
    ha.call("lovelace/config/save", url_path=path, config=dashboard)
    print("Saved dashboard", f"/{path}/home")

    # ?v= changes with the file, so browsers do not keep an old copy
    res = "/local/wall-panel.js?v=" + hashlib.sha256(js).hexdigest()[:8]
    old = next((r for r in ha.call("lovelace/resources") if r["url"].split("?")[0] == "/local/wall-panel.js"), None)
    if not old:
        ha.call("lovelace/resources/create", res_type="module", url=res)
    elif old["url"] != res:
        ha.call("lovelace/resources/update", resource_id=old["id"], res_type="module", url=res)
    print("Resource", res)


if __name__ == "__main__":
    main()
