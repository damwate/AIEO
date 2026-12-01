# -*- coding: utf-8 -*-
"""在内存中加载本机测试账号并执行ACL Maven测试；不打印或落盘凭证。"""
import os
import subprocess
from pathlib import Path

ENV_PATH = Path(r"D:/javacode/yotin/ai-test-runner/.env")
TASK = Path(r"D:/AIEO/basic/tasks/b-20261127-bms-production-triage")
ACL_POM = r"D:/YotinGarden/.worktrees/bms-multi-device-login-acl/pom.xml"
SETTINGS = str(TASK / "runtime/maven-acl-test-settings.xml")


def main():
    values = {}
    for raw in ENV_PATH.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        values[key.strip()] = value.strip()
    env = dict(os.environ)
    for key in ("ACL_ADMIN_USERNAME", "ACL_ADMIN_PASSWORD"):
        if not values.get(key):
            raise SystemExit("Missing local test credential key: " + key)
        env[key] = values[key]
    command = [
        "cmd.exe", "/c", "mvn",
        "-s", SETTINGS,
        "-f", ACL_POM,
        "-pl", "acl-server", "-am",
        "-DskipTests=false",
        "-Dtest=UserTokenTest,MultiDeviceLoginIntegrationTest",
        "-DfailIfNoTests=false",
        "-Dsurefire.failIfNoSpecifiedTests=false",
        "test",
    ]
    completed = subprocess.run(command, env=env)
    raise SystemExit(completed.returncode)


if __name__ == "__main__":
    main()
