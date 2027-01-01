import subprocess


def up(device: str) -> bool:
    cmd = subprocess.run(["smartctl", "-n", "standby", "-H", device], check=False)
    return cmd.returncode == 0
