import requests


def up(url: str) -> bool:
    return requests.head(url, timeout=1).ok
