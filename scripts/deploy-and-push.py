#!/usr/bin/env python3
"""
اسکریپت خودکار بیلد، دیپلوی روی سرور اصلی (masalname.ir) و کامیت/پوش فارسی در گیت‌هاب.
اجرا از طریق: deploy-and-push.bat
گزینه‌ها:
  --auto               بدون پرسش پیام کامیت (تولید خودکار پیام فارسی)
  -m "متن کامیت"       تعیین مستقیم پیام کامیت فارسی
  --full               ارسال همه فایل‌های پروژه به جای دیپلوی تفاضلی
"""

from __future__ import annotations

import argparse
import io
import os
import subprocess
import sys
import tarfile
import tempfile
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LAST_COMMIT_FILE = ROOT / ".deploy.last_commit"
EXCLUDE_PREFIXES = (
    "node_modules/",
    "data/",
    ".git/",
    "TSMS/",
    ".env",
    ".deploy.",
)


def load_env_file(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    if not path.exists():
        return values
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        values[key.strip()] = val.strip().strip('"').strip("'")
    return values


def get_deploy_config() -> dict[str, str]:
    merged: dict[str, str] = {}
    merged.update(load_env_file(ROOT / ".env"))
    merged.update(load_env_file(ROOT / ".env.deploy"))
    for key in (
        "DEPLOY_HOST",
        "DEPLOY_PORT",
        "DEPLOY_USER",
        "DEPLOY_PASSWORD",
        "DEPLOY_REMOTE_DIR",
        "DEPLOY_SERVICE",
        "DEPLOY_SITE_URL",
    ):
        if os.environ.get(key):
            merged[key] = os.environ[key]

    required = ("DEPLOY_HOST", "DEPLOY_USER", "DEPLOY_PASSWORD", "DEPLOY_REMOTE_DIR", "DEPLOY_SERVICE")
    missing = [k for k in required if not merged.get(k)]
    if missing:
        raise RuntimeError(
            "Missing deploy config keys in .env.deploy: " + ", ".join(missing)
        )
    merged.setdefault("DEPLOY_PORT", "22")
    merged.setdefault("DEPLOY_SITE_URL", "https://masalname.ir")
    return merged


def run_cmd(cmd: list[str], title: str, extra_env: dict[str, str] | None = None) -> None:
    print(f"\n>>> {title} ...", flush=True)
    env = os.environ.copy()
    if extra_env:
        env.update(extra_env)
    result = subprocess.run(cmd, cwd=ROOT, env=env)
    if result.returncode != 0:
        raise RuntimeError(f"Step '{title}' failed with exit code {result.returncode}.")


def git_output(args: list[str]) -> str:
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True, encoding="utf-8", errors="replace").strip()


def is_excluded(rel_path: str) -> bool:
    norm = rel_path.replace("\\", "/").lstrip("./")
    if not norm:
        return True
    if any(norm == p.rstrip("/") or norm.startswith(p) for p in EXCLUDE_PREFIXES):
        return True
    if norm.endswith((".sqlite", ".sqlite-wal", ".sqlite-shm")):
        return True
    return False


def collect_deploy_files(full: bool) -> list[str]:
    base_commit = ""
    if not full and LAST_COMMIT_FILE.exists():
        candidate = LAST_COMMIT_FILE.read_text(encoding="utf-8-sig").strip()
        if candidate:
            check = subprocess.run(
                ["git", "cat-file", "-e", f"{candidate}^{{commit}}"],
                cwd=ROOT,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            if check.returncode == 0:
                base_commit = candidate

    if base_commit:
        changed = git_output(["diff", "--name-only", base_commit]).splitlines()
        untracked = git_output(["ls-files", "--others", "--exclude-standard"]).splitlines()
        raw_files = changed + untracked
    else:
        tracked = git_output(["ls-files"]).splitlines()
        untracked = git_output(["ls-files", "--others", "--exclude-standard"]).splitlines()
        raw_files = tracked + untracked

    files: list[str] = []
    for rel in sorted(set(p.strip().replace("\\", "/") for p in raw_files if p.strip())):
        if is_excluded(rel):
            continue
        if (ROOT / rel).is_file():
            files.append(rel)
    return files


def build_auto_persian_commit_message(changed_files: list[str]) -> str:
    areas: list[str] = []
    joined = "\n".join(changed_files)
    rules = [
        ("src/features/admin/", "داشبورد مدیریت"),
        ("src/features/authentication/", "احراز هویت و ورود"),
        ("src/features/my-page/", "صفحه من"),
        ("src/features/explore/", "اکسپلور"),
        ("src/features/dashboard/", "داشبورد کاربری"),
        ("server/bale/", "ربات بله"),
        ("server/sms/", "پیامک TSMS"),
        ("server/database/", "دیتابیس سامانه"),
        ("server/announcements/", "اطلاعیه‌های سامانه"),
        ("server/direct-messages/", "پیام‌رسانی دایرکت"),
        ("public/", "تنظیمات و فایل‌های PWA"),
        ("scripts/", "اسکریپت دیپلوی"),
        ("deploy-and-push.bat", "اسکریپت دیپلوی"),
    ]
    for prefix, label in rules:
        if prefix in joined and label not in areas:
            areas.append(label)

    app_ver_file = ROOT / "APP_VERSION"
    ver_suffix = ""
    if app_ver_file.exists():
        ver = app_ver_file.read_text(encoding="utf-8").strip()
        if ver:
            ver_suffix = f" (نسخه {ver})"

    if areas:
        summary = "، ".join(areas[:3])
        return f"به‌روزرسانی {summary}{ver_suffix}"
    return f"به‌روزرسانی پروژه و همگام‌سازی آخرین تغییرات{ver_suffix}"


def deploy_to_server(cfg: dict[str, str], files: list[str]) -> None:
    try:
        import paramiko
    except ImportError as exc:
        raise RuntimeError(
            "Python package 'paramiko' is not installed. Run: pip install paramiko"
        ) from exc

    dist_dir = ROOT / "dist"
    if not dist_dir.is_dir():
        raise RuntimeError("dist/ directory not found; build must run first.")

    print(f"\n>>> Packaging deploy archive ({len(files)} files + dist/) ...", flush=True)
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for rel in files:
            tar.add(ROOT / rel, arcname=rel)
        tar.add(dist_dir, arcname="dist")
    payload = buf.getvalue()
    print(f"    Archive size: {len(payload) / 1024:.1f} KB", flush=True)

    remote_dir = cfg["DEPLOY_REMOTE_DIR"].rstrip("/")
    service = cfg["DEPLOY_SERVICE"]
    password = cfg["DEPLOY_PASSWORD"]

    print(f">>> Uploading to {cfg['DEPLOY_HOST']}:{cfg['DEPLOY_PORT']} ...", flush=True)
    import time
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    last_ssh_err = None
    for attempt in range(1, 4):
        try:
            client.connect(
                cfg["DEPLOY_HOST"],
                int(cfg["DEPLOY_PORT"]),
                cfg["DEPLOY_USER"],
                password,
                timeout=25,
                banner_timeout=25,
            )
            last_ssh_err = None
            break
        except Exception as exc:
            last_ssh_err = exc
            if attempt < 3:
                print(f"    SSH connect attempt {attempt} failed ({exc}); retrying in 2s...", flush=True)
                time.sleep(2)
    if last_ssh_err is not None:
        raise last_ssh_err
    client.get_transport().set_keepalive(10)

    try:
        stdin, stdout, stderr = client.exec_command(
            f"rm -rf {remote_dir}/dist && tar xzf - -C {remote_dir}"
        )
        stdin.channel.settimeout(90)
        for i in range(0, len(payload), 32768):
            stdin.write(payload[i : i + 32768])
        stdin.flush()
        stdin.channel.shutdown_write()
        rc = stdout.channel.recv_exit_status()
        err_text = stderr.read().decode("utf-8", errors="replace").strip()
        if rc != 0:
            raise RuntimeError(f"Remote extract failed (rc={rc}): {err_text}")

        if "package.json" in files or "pnpm-lock.yaml" in files:
            print(">>> Updating server dependencies (pnpm install) ...", flush=True)
            _, out_i, err_i = client.exec_command(
                f"export PATH=\"$HOME/.local/share/pnpm:/usr/local/bin:$PATH\" && cd {remote_dir} && (command -v pnpm >/dev/null && pnpm install --frozen-lockfile || true)"
            )
            out_i.channel.recv_exit_status()

        print(f">>> Restarting service {service} ...", flush=True)
        escaped_pw = password.replace("'", "'\"'\"'")
        _, out_r, err_r = client.exec_command(
            f"echo '{escaped_pw}' | sudo -S systemctl restart {service} && sleep 2 && systemctl is-active {service}"
        )
        status = out_r.read().decode("utf-8", errors="replace").strip().splitlines()
        active_state = status[-1] if status else ""
        if active_state != "active":
            raise RuntimeError(
                f"Service {service} is not active (state: {active_state}): "
                + err_r.read().decode("utf-8", errors="replace")
            )
        print(f"    Service status: {active_state} [OK]", flush=True)
    finally:
        client.close()

    site_url = cfg["DEPLOY_SITE_URL"].rstrip("/")
    print(f">>> Verifying live site ({site_url}) ...", flush=True)
    import time
    for path in ("/auth", "/build-info.json"):
        url = f"{site_url}{path}"
        last_err: Exception | None = None
        for attempt in range(8):
            try:
                with urllib.request.urlopen(url, timeout=15) as resp:
                    body = resp.read()
                    extra = f" | {body.decode('utf-8', errors='replace')}" if path.endswith(".json") else ""
                    print(f"    HTTP {resp.status} {url}{extra}", flush=True)
                    last_err = None
                    break
            except Exception as exc:
                last_err = exc
                time.sleep(2)
        if last_err is not None:
            raise last_err


def commit_local(auto: bool, custom_message: str | None) -> None:
    status_lines = [line for line in git_output(["status", "--porcelain"]).splitlines() if line.strip()]
    if status_lines:
        changed_files = [line[3:].strip().strip('"') for line in status_lines]
        commit_msg = custom_message.strip() if custom_message else build_auto_persian_commit_message(changed_files)
        print(f"\n>>> Changed files ({len(changed_files)}): " + ", ".join(changed_files[:6]) + (" ..." if len(changed_files) > 6 else ""), flush=True)
        print("    Auto Persian UTF-8 commit message generated.", flush=True)

        run_cmd(["git", "add", "-A"], "Staging changes (git add -A)")
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".txt", delete=False) as tmp:
            tmp.write(commit_msg)
            tmp_path = tmp.name
        try:
            run_cmd(["git", "commit", "-F", tmp_path], "Creating Persian UTF-8 commit")
        finally:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
    else:
        print("\n>>> Working tree is clean (nothing new to commit).", flush=True)

    head_hash = git_output(["rev-parse", "HEAD"])
    LAST_COMMIT_FILE.write_text(head_hash + "\n", encoding="utf-8")
    short_hash = git_output(["rev-parse", "--short", "HEAD"])
    print(f">>> Latest local commit hash: {short_hash} (not pushed yet)", flush=True)


def push_main() -> None:
    counts = git_output(["rev-list", "--left-right", "--count", "HEAD...origin/main"]).split()
    ahead = int(counts[0]) if len(counts) == 2 else 0
    if ahead > 0:
        run_cmd(["git", "push", "origin", "main"], f"Pushing {ahead} validated commit(s) to origin/main")
    else:
        print(">>> Local branch is already synced with origin/main.", flush=True)

    short_hash = git_output(["rev-parse", "--short", "HEAD"])
    print(f">>> Latest commit hash: {short_hash} (pushed to origin/main)", flush=True)


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    print("============================================================")
    print("  ESHRAGH - Build, Deploy to Server & Persian Git Push")
    print("============================================================", flush=True)

    parser = argparse.ArgumentParser(description="Build, deploy to production, and push Persian commit")
    parser.add_argument("--auto", action="store_true", help="Auto-generate Persian commit message")
    parser.add_argument("-m", "--message", default=None, help="Custom Persian commit message")
    parser.add_argument("--full", action="store_true", help="Upload all tracked project files")
    args = parser.parse_args()

    cfg = get_deploy_config()
    tsc_bin = str(ROOT / "node_modules" / ".bin" / "tsc.cmd")
    vite_bin = str(ROOT / "node_modules" / ".bin" / "vite.cmd")

    run_cmd([tsc_bin, "--noEmit"], "TypeScript check (tsc --noEmit)")

    # Create a local commit first so buildId ALWAYS matches the exact 40-char commit SHA.
    # Push is deliberately deferred until after the build artifact is fully validated.
    commit_local(auto=args.auto, custom_message=args.message)
    commit_sha = git_output(["rev-parse", "HEAD"]).lower()
    if len(commit_sha) != 40 or any(ch not in "0123456789abcdef" for ch in commit_sha):
        raise RuntimeError(f"Invalid 40-char git commit SHA for production build: {commit_sha}")

    run_cmd(
        [vite_bin, "build"],
        f"Production build (vite build, GITHUB_SHA={commit_sha[:10]}...)",
        extra_env={"GITHUB_SHA": commit_sha},
    )

    import json
    build_info_path = ROOT / "dist" / "build-info.json"
    if not build_info_path.is_file():
        raise RuntimeError("dist/build-info.json was not generated by production build.")
    build_info = json.loads(build_info_path.read_text(encoding="utf-8"))
    if build_info.get("buildId") != commit_sha:
        raise RuntimeError(
            f"dist/build-info.json buildId mismatch: got {build_info.get('buildId')!r}, expected {commit_sha!r}"
        )

    # Never push an unvalidated production build.
    push_main()

    files = collect_deploy_files(full=args.full)
    deploy_to_server(cfg, files)
    print("\n[OK] All steps completed successfully (Commit + Push + Verified Build + Deploy).", flush=True)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"\n[ERROR] {exc}", file=sys.stderr, flush=True)
        raise SystemExit(1)
