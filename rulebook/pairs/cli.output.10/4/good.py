from units import Quantity, format_quantity


def power_text(watts: Quantity) -> str:
    return format_quantity(watts)
