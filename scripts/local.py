"""Cross-platform local development commands. All service writes target local Compose."""
import argparse
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)


def run(*command: str) -> None:
    if shutil.which(command[0]) is None:
        sys.exit(f"{command[0]} is unavailable on PATH. The local stack requires Docker with Compose v2.")
    subprocess.run(command, check=True)


def initialize() -> None:
    target = ROOT / ".env"
    if target.exists():
        return
    lines = []
    for line in (ROOT / ".env.example").read_text().splitlines():
        if line.endswith("=") and not line.startswith(("SUPABASE_", "RAZORPAY_", "PUBLIC_SUPPORT_EMAIL=")):
            line += secrets.token_urlsafe(36)
        lines.append(line)
    with open(os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as stream:
        stream.write("\n".join(lines)+"\n")


def bootstrap() -> None:
    initialize()
    py = ROOT / "apps/api"
    js = ROOT / "apps/web"
    run("docker", "run", "--rm", "-v", f"{py}:/src", "-w", "/src",
        "ghcr.io/astral-sh/uv:0.13.10-python3.12-trixie-slim", "uv","lock",
        *(["--check"] if (py / "uv.lock").exists() else []))
    run("docker","run","--rm","-v",f"{js}:/src","-w","/src","node:22.19.0-bookworm-slim",
        "npx","--yes","pnpm@10.28.2","install","--lockfile-only",
        *(["--frozen-lockfile"] if (js / "pnpm-lock.yaml").exists() else []))
    run("docker","compose","build","api","web")


def compose(*args: str) -> None:
    run("docker","compose",*args)


def local(command: str) -> None:
    initialize()
    if command == "init":
        return
    if command == "bootstrap":
        bootstrap()
        return
    if not all((ROOT / f).exists() for f in ["apps/api/uv.lock","apps/web/pnpm-lock.yaml"]):
        bootstrap()
    if command == "dev":
        compose("up","--build","--wait","--wait-timeout","180","web","worker","storage")
    elif command == "migrate":
        compose("run","--rm","migrate")
    elif command in {"lint","typecheck","contracts"}:
        if command == "lint":
            compose("run","--build","--rm","--no-deps","api","ruff","check","app","tests","scripts")
            compose("run","--rm","--no-deps","api","ruff","format","--check","app","tests","scripts")
            compose("run","--build","--rm","--no-deps","web","pnpm","lint")
            compose("run","--rm","--no-deps","web","pnpm","format:check")
        elif command == "typecheck":
            compose("run","--build","--rm","--no-deps","api","mypy","app")
            compose("run","--build","--rm","--no-deps","web","pnpm","typecheck")
        else:
            compose("build", "api")
            client = subprocess.check_output(
                ["docker", "compose", "run", "--rm", "--no-deps", "-T", "api", "python",
                 "scripts/generate_client.py", "--stdout"],
                encoding="utf-8",
            )
            if not client.startswith("// Generated from FastAPI OpenAPI."):
                sys.exit("API client generation returned unexpected output.")
            (ROOT / "packages/contracts/client.ts").write_text(client, encoding="utf-8", newline="\n")
    elif command == "test":
        compose("up", "--build", "--wait", "--wait-timeout", "180", "api")
        compose("run","--rm","--no-deps","api","python","scripts/generate_client.py","--check")
        compose("run","--build","--rm","--no-deps","integration","pytest","-q","--cov=app.modules.workspaces.service",
                "--cov-fail-under=80")
    elif command == "e2e":
        compose("up", "--build", "--wait", "--wait-timeout", "180", "web")
        compose("run", "--build", "--rm", "--no-deps", "browser")
    elif command == "check":
        for step in ("lint","typecheck","test","e2e"):
            local(step)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("command",choices=["init","bootstrap","dev","lint","typecheck","migrate","contracts","test","e2e","check"])
    try:
        local(parser.parse_args().command)
    except FileNotFoundError as exc:
        sys.exit(f"Required executable or file unavailable: {exc.filename}. Install Docker with Compose v2 for the local stack.")
    except subprocess.CalledProcessError as exc:
        sys.exit(exc.returncode)
