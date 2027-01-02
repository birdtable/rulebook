import requests


def up(url: str) -> bool:
    return requests.request("DELETE", url, timeout=1).ok
