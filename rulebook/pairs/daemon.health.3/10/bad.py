import subprocess


def up(device: str) -> bool:
    return subprocess.run(["smartctl", "-H", device], check=False).returncode == 0
