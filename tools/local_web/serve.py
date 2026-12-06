#!/usr/bin/env python3
"""Serve the bundled Huaxia Atlas on a local HTTP address."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys
import webbrowser

SITE = Path(__file__).resolve().parent / "site"


class AtlasServer(ThreadingHTTPServer):
    request_queue_size = 64


def main():
    parser = argparse.ArgumentParser(description="启动九域图志本地地图")
    parser.add_argument("--host", default="127.0.0.1", help="监听地址，默认只允许本机访问")
    parser.add_argument("--port", type=int, default=8765, help="HTTP 端口，默认 8765")
    parser.add_argument("--open", action="store_true", help="启动后打开浏览器")
    options = parser.parse_args()
    if not 0 <= options.port <= 65535:
        parser.error("端口需在 0 到 65535 之间")
    if not (SITE / "index.html").is_file():
        parser.error("找不到 site/index.html，请完整解压部署包")

    handler = partial(SimpleHTTPRequestHandler, directory=str(SITE))
    try:
        server = AtlasServer((options.host, options.port), handler)
    except OSError as error:
        print(f"启动失败（{options.host}:{options.port}） {error}", file=sys.stderr)
        return 1
    with server:
        port = server.server_port
        host = "127.0.0.1" if options.host in ("", "0.0.0.0") else options.host
        url = f"http://{host}:{port}/"
        print(f"九域图志已启动 {url}  按 Ctrl+C 停止", flush=True)
        if options.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("\n本地服务已停止。")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
