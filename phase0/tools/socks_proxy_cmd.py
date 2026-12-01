#!/usr/bin/env python3
"""Full-duplex SOCKS5 ProxyCommand helper for Windows OpenSSH.

Usage in ssh config (or -o ProxyCommand=...):
  python socks_proxy_cmd.py %h %p

Proxy from env SOCKS_HOST/SOCKS_PORT (default 127.0.0.1:1080). No logging of payload
or credentials. Intended for read-only production inspection in this session.
"""
import os
import select
import socket
import struct
import sys
import threading


def connect_socks(host: str, port: int) -> socket.socket:
    proxy_host = os.environ.get("SOCKS_HOST", "127.0.0.1")
    proxy_port = int(os.environ.get("SOCKS_PORT", "1080"))
    s = socket.create_connection((proxy_host, proxy_port), timeout=15)
    s.sendall(b"\x05\x01\x00")
    rep = s.recv(2)
    if len(rep) < 2 or rep[1] != 0:
        raise RuntimeError(f"SOCKS5 greeting failed: {rep!r}")
    req = b"\x05\x01\x00\x03" + bytes([len(host)]) + host.encode() + struct.pack("!H", port)
    s.sendall(req)
    head = s.recv(4)
    if len(head) < 4 or head[1] != 0:
        raise RuntimeError(f"SOCKS5 CONNECT failed: {head!r}")
    atyp = head[3]
    if atyp == 1:
        s.recv(4)
    elif atyp == 3:
        ln = s.recv(1)[0]
        s.recv(ln)
    elif atyp == 4:
        s.recv(16)
    s.recv(2)
    s.settimeout(None)
    return s


def pump(src, dst):
    try:
        while True:
            data = src.recv(8192)
            if not data:
                break
            dst.sendall(data)
    except OSError:
        pass
    finally:
        if isinstance(dst, socket.socket):
            try:
                dst.shutdown(socket.SHUT_WR)
            except OSError:
                pass


def main() -> int:
    if len(sys.argv) != 3:
        print("usage: socks_proxy_cmd.py <host> <port>", file=sys.stderr)
        return 2
    try:
        s = connect_socks(sys.argv[1], int(sys.argv[2]))
    except Exception as exc:  # noqa: BLE001
        print(f"SOCKS5 relay error: {exc}", file=sys.stderr)
        return 5
    t = threading.Thread(target=pump, args=(s, sys.stdout.buffer), daemon=True)
    t.start()
    try:
        while True:
            chunk = sys.stdin.buffer.read(8192)
            if not chunk:
                break
            s.sendall(chunk)
    except OSError:
        pass
    finally:
        try:
            s.shutdown(socket.SHUT_WR)
        except OSError:
            pass
        t.join(timeout=5)
        s.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
