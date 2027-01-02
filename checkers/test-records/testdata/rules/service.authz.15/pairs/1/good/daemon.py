"""A stand-in for the project's daemon."""
import http.server
import pathlib
import threading


def answer(method, path, headers, listener):
    if path == "/ready" and method == "GET":
        return 200, ""

    person = headers.get("X-Person")
    if listener != "own":
        return 403, "not this listener"
    if person is None:
        return 401, "no identity"
    if "," in person:
        return 400, "two identities"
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


threading.Thread(target=listen(18445, "tcp").serve_forever, daemon=True).start()
listen(18444, "own").serve_forever()
