#!/bin/zsh
cd -- "$(dirname -- "$0")" || exit 1
if ! command -v python3 >/dev/null 2>&1; then
    print -u2 "本地启动需要 Python 3。也可将 site 目录放到已有的静态网站服务器。"
    exit 1
fi
exec python3 ./serve.py --open "$@"
