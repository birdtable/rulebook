import subprocess


def up(host: str) -> bool:
    return subprocess.run(["ssh", host, "true"], check=False).returncode == 0
