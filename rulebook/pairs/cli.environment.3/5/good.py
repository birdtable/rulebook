import select
import sys


def background():
    """Waits a fifth of a second at most."""
    sys.stdout.write("\x1b]11;?\x07")
    sys.stdout.flush()
    ready, _, _ = select.select([sys.stdin], [], [], 0.2)
    return sys.stdin.read(24) if ready else ""
