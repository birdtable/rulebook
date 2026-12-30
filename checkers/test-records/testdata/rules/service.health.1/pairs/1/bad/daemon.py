"""A stand-in for the project's daemon."""
import http.server
import pathlib
import threading


def answer(method, path, headers, listener):

    if path == "/live" and pathlib.Path("database.up").exists():
        return 200, ""
    return (200 if pathlib.Path("database.up").exists() else 503), ""


def listen(port, listener):
    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            status, body = answer(self.command, self.path, self.headers, listener)
            self.send_response(status)
            self.end_headers()
            self.wfile.write(body.encode())

        do_POST = do_GET

    return http.server.HTTPServer(("127.0.0.1", port), Handler)


listen(18453, "own").serve_forever()
