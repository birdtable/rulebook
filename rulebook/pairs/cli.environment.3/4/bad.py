import blessed


def report(rows):
    """The report asks the terminal itself."""
    dark = blessed.Terminal().get_bgcolor(timeout=0.2) == (0, 0, 0)
    return [("white " if dark else "black ") + row for row in rows]
