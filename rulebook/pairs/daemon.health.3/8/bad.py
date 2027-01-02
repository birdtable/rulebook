import requests


def up(url: str) -> bool:
    return requests.post(url, timeout=1).ok
