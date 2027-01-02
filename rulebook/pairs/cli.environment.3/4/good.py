def report(rows, ui):
    """The render code asks, and paints each row."""
    return [ui.paint(row) for row in rows]
