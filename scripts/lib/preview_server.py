"""Replace a local preview process owned by this repository."""

from __future__ import annotations

import errno
import os
from pathlib import Path
import re
import signal
import socket
import subprocess
import time

from scripts.lib.genealogy_data import ROOT


def port_available(port: int) -> bool:
    with socket.socket() as probe:
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            probe.bind(("127.0.0.1", port))
        except OSError as error:
            if error.errno != errno.EADDRINUSE:
                raise
            return False
    return True


def is_repository_preview(pid: int, port: int) -> bool:
    process = subprocess.run(
        ["ps", "-p", str(pid), "-o", "uid=", "-o", "command="],
        capture_output=True, text=True,
    )
    owner, _, command = process.stdout.strip().partition(" ")
    executable, _, arguments = command.lstrip().partition(" -m ")
    if owner != str(os.getuid()) or not re.fullmatch(r"python(?:\d+(?:\.\d+)?)?", Path(executable).name):
        return False

    site = "scripts.website preview"
    website_preview = arguments in {
        f"{site} --port {port}", f"{site} --port={port}",
    } or (port == 4176 and arguments == site)
    static_preview = any(
        arguments == f"http.server {port} --bind 127.0.0.1 --directory {directory}"
        for directory in ("artifacts/website/dist", "apps/analytics-dashboard/dist")
    )
    if not (website_preview or static_preview):
        return False

    cwd = subprocess.run(
        ["lsof", "-a", "-p", str(pid), "-d", "cwd", "-Fn"],
        capture_output=True, text=True,
    )
    return any(line.startswith("n") and Path(line[1:]).resolve() == ROOT.resolve()
               for line in cwd.stdout.splitlines())


def stop_preview(port: int) -> None:
    if port_available(port):
        return
    listeners = subprocess.run(
        ["lsof", "-nP", "-t", f"-iTCP:{port}", "-sTCP:LISTEN"],
        capture_output=True, text=True,
    )
    pids = {int(line) for line in listeners.stdout.splitlines() if line.isdecimal()}
    if port_available(port):
        return
    if len(pids) != 1 or not is_repository_preview(next(iter(pids)), port):
        raise RuntimeError(f"Port {port} is already in use and its listener is not a preview from this checkout.")

    pid = pids.pop()
    try:
        os.kill(pid, signal.SIGTERM)
    except ProcessLookupError:
        pass
    deadline = time.monotonic() + 3
    while not port_available(port):
        if time.monotonic() >= deadline:
            raise RuntimeError(f"The previous preview did not release port {port}.")
        time.sleep(0.05)
    print(f"Stopped the previous preview on port {port}.", flush=True)
