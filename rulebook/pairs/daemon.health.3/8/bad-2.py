import urllib.request


def up(url: str) -> bool:
    req = urllib.request.Request(url, method="POST")
    with urllib.request.urlopen(req, timeout=1) as res:
        return res.status == 200
