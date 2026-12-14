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
            "فایل تنظیمات دیپلوی (.env.deploy) ناقص است. کلیدهای مفقود: " + ", ".join(missing)
        )
    merged.setdefault("DEPLOY_PORT", "22")
    merged.setdefault("DEPLOY_SITE_URL", "https://masalname.ir")
    return merged


def run_cmd(cmd: list[str], title: str) -> None:
    print(f"\n▶ {title} ...", flush=True)
    result = subprocess.run(cmd, cwd=ROOT)
    if result.returncode != 0:
        raise RuntimeError(f"مرحله «{title}» با خطا مواجه شد (کد {result.returncode}).")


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
        candidate = LAST_COMMIT_FILE.read_text(encoding="utf-8").strip()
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
            "کتابخانه paramiko نصب نیست. لطفاً یک‌بار دستور `pip install paramiko` را اجرا کنید."
        ) from exc

    dist_dir = ROOT / "dist"
    if not dist_dir.is_dir():
        raise RuntimeError("پوشه dist یافت نشد؛ ابتدا بیلد باید انجام شود.")

    print(f"\n▶ آماده‌سازی بسته دیپلوی ({len(files)} فایل + dist/) ...", flush=True)
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tar:
        for rel in files:
            tar.add(ROOT / rel, arcname=rel)
        tar.add(dist_dir, arcname="dist")
    payload = buf.getvalue()
    print(f"  حجم بسته فشرده: {len(payload) / 1024:.1f} KB", flush=True)

    remote_dir = cfg["DEPLOY_REMOTE_DIR"].rstrip("/")
    service = cfg["DEPLOY_SERVICE"]
    password = cfg["DEPLOY_PASSWORD"]

    print(f"▶ اتصال به سرور {cfg['DEPLOY_HOST']}:{cfg['DEPLOY_PORT']} و ارسال فایل‌ها ...", flush=True)
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(
        cfg["DEPLOY_HOST"],
        int(cfg["DEPLOY_PORT"]),
        cfg["DEPLOY_USER"],
        password,
        timeout=25,
    )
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
            raise RuntimeError(f"استخراج فایل‌ها روی سرور ناموفق بود (rc={rc}): {err_text}")

        if "package.json" in files or "pnpm-lock.yaml" in files:
            print("▶ بروزرسانی وابستگی‌های سرور (pnpm install) ...", flush=True)
            _, out_i, err_i = client.exec_command(
                f"cd {remote_dir} && pnpm install --frozen-lockfile"
            )
            rc_i = out_i.channel.recv_exit_status()
            if rc_i != 0:
                raise RuntimeError(
                    "نصب وابستگی‌ها روی سرور ناموفق بود: "
                    + err_i.read().decode("utf-8", errors="replace")
                )

        print(f"▶ ری‌استارت سرویس {service} ...", flush=True)
        escaped_pw = password.replace("'", "'\"'\"'")
        _, out_r, err_r = client.exec_command(
            f"echo '{escaped_pw}' | sudo -S systemctl restart {service} && sleep 2 && systemctl is-active {service}"
        )
        status = out_r.read().decode("utf-8", errors="replace").strip().splitlines()
        active_state = status[-1] if status else ""
        if active_state != "active":
            raise RuntimeError(
                f"سرویس {service} فعال نشد (وضعیت: {active_state}): "
                + err_r.read().decode("utf-8", errors="replace")
            )
        print(f"  وضعیت سرویس: {active_state} ✅", flush=True)
    finally:
        client.close()

    site_url = cfg["DEPLOY_SITE_URL"].rstrip("/")
    print(f"▶ بررسی پاسخ زنده سایت ({site_url}) ...", flush=True)
    for path in ("/auth", "/build-info.json"):
        url = f"{site_url}{path}"
        with urllib.request.urlopen(url, timeout=15) as resp:
            body = resp.read()
            extra = f" | {body.decode('utf-8', errors='replace')}" if path.endswith(".json") else ""
            print(f"  HTTP {resp.status} {url}{extra}", flush=True)


def commit_and_push(auto: bool, custom_message: str | None) -> None:
    status_lines = [line for line in git_output(["status", "--porcelain"]).splitlines() if line.strip()]
    if status_lines:
        changed_files = [line[3:].strip().strip('"') for line in status_lines]
        suggested = custom_message.strip() if custom_message else build_auto_persian_commit_message(changed_files)

        if auto or custom_message:
            commit_msg = suggested
        else:
            print(f"\nپیام کامیت پیشنهادی:\n  {suggested}")
            try:
                typed = input("پیام کامیت فارسی دلخواه (برای استفاده از پیشنهاد بالا Enter بزنید): ").strip()
            except EOFError:
                typed = ""
            commit_msg = typed or suggested

        run_cmd(["git", "add", "-A"], "افزودن تغییرات به git")
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", suffix=".txt", delete=False) as tmp:
            tmp.write(commit_msg)
            tmp_path = tmp.name
        try:
            run_cmd(["git", "commit", "-F", tmp_path], f"ثبت کامیت فارسی: {commit_msg}")
        finally:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass
    else:
        print("\n▶ هیچ تغییر ثبت‌نشده‌ای برای کامیت وجود ندارد.", flush=True)

    counts = git_output(["rev-list", "--left-right", "--count", "HEAD...origin/main"]).split()
    ahead = int(counts[0]) if len(counts) == 2 else 0
    if ahead > 0:
        run_cmd(["git", "push", "origin", "main"], f"ارسال {ahead} کامیت به گیت‌هاب (origin/main)")
    else:
        print("▶ مخزن محلی با origin/main کاملاً همگام است.", flush=True)

    head_hash = git_output(["rev-parse", "HEAD"])
    LAST_COMMIT_FILE.write_text(head_hash + "\n", encoding="utf-8")
    print(f"▶ آخرین کامیت ثبت‌شده: {git_output(['log', '-1', '--oneline'])}", flush=True)


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    print("============================================================")
    print("  سامانه اشراق - بیلد، دیپلوی روی سرور و پوش فارسی در گیت")
    print("============================================================", flush=True)

    parser = argparse.ArgumentParser(description="بیلد، دیپلوی روی سرور و کامیت/پوش فارسی")
    parser.add_argument("--auto", action="store_true", help="تولید خودکار پیام کامیت بدون پرسش")
    parser.add_argument("-m", "--message", default=None, help="پیام کامیت فارسی دلخواه")
    parser.add_argument("--full", action="store_true", help="ارسال کامل فایل‌های پروژه")
    args = parser.parse_args()

    cfg = get_deploy_config()
    tsc_bin = str(ROOT / "node_modules" / ".bin" / "tsc.cmd")
    vite_bin = str(ROOT / "node_modules" / ".bin" / "vite.cmd")

    run_cmd([tsc_bin, "--noEmit"], "بررسی خطاهای TypeScript")
    run_cmd([vite_bin, "build"], "بیلد نسخه تولید (Vite)")

    files = collect_deploy_files(full=args.full)
    deploy_to_server(cfg, files)
    commit_and_push(auto=args.auto, custom_message=args.message)
    print("\n✅ تمام مراحل (بیلد، دیپلوی روی سرور و پوش در گیت‌هاب) با موفقیت انجام شد.", flush=True)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"\n❌ خطا: {exc}", file=sys.stderr, flush=True)
        raise SystemExit(1)
