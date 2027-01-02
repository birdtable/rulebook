import sys


def background():
    """Waits for ever where the terminal never answers."""
    sys.stdout.write("\x1b]11;?\x07")
    sys.stdout.flush()
    return sys.stdin.read(24)
