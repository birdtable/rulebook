import socket


def up(host: str) -> bool:
    try:
        with socket.create_connection((host, 22), timeout=1):
            return True
    except OSError:
        return False
