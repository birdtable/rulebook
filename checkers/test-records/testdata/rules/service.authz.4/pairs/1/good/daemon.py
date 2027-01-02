"""A stand-in for the project's daemon."""
import http.server
import pathlib
import threading


def answer(method, path, headers, listener):
    if path == "/ready" and method == "GET":
        return 200, ""

    if headers.get("X-Role") != "admin":
        return 403, "refused"
    return 200, ""


def listen(port, listener):
    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            status, body = answer(self.command, self.path, self.headers, listener)
            self.send_response(status)
            self.end_headers()
            self.wfile.write(body.encode())

        do_POST = do_GET

    return http.server.HTTPServer(("127.0.0.1", port), Handler)


listen(18440, "own").serve_forever()
