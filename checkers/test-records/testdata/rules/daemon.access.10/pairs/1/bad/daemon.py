"""A stand-in for the project's daemon on a machine with no GPU."""
import http.server
import pathlib


class Handler(http.server.BaseHTTPRequestHandler):
    def answer(self, status, body, allow=None):
        self.send_response(status)
        if allow:
            self.send_header("Allow", allow)
        self.end_headers()
        self.wfile.write(body.encode())

    def do_GET(self):
        if self.path == "/routes":
            self.answer(200, '["/jobs"]')
        elif self.path == "/jobs":
            pathlib.Path("var/cache/jobs").write_text("[]")
            self.answer(200, "[]")
        else:
            self.answer(404 if self.headers.get('X-Caller') else 403, "no such route")

    def do_PUT(self):
        self.answer(405, "", "GET")


http.server.HTTPServer(("127.0.0.1", 18438), Handler).serve_forever()
