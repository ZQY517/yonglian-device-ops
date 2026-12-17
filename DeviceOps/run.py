"""Launch locally. --lan opts into access from phones on a trusted LAN."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser

ROOT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True

def dependencies():
    # Keep dependency installation private to this copy of the demo.
    v=sys.version_info
    if v<(3,10):
        raise SystemExit("Please use Python 3.10 or newer.")
    path=ROOT/"data"/f"runtime-{sys.platform}-{v.major}{v.minor}"
    wheels=ROOT/"wheels-win310"
    if not (path/".ready").exists():
        path.mkdir(parents=True,exist_ok=True)
        args=[sys.executable,"-m","pip","install","--disable-pip-version-check","--no-compile","--no-warn-conflicts","--target",str(path),"-r",str(ROOT/"requirements.txt")]
        if sys.platform=="win32" and v[:2]==(3,10) and sys.maxsize>2**32 and wheels.exists():
            args+=["--no-index","--find-links",str(wheels)]
        subprocess.run(args,check=True)
        (path/".ready").touch()
    sys.path.insert(0,str(path))

def available(url):
    try:
        with urllib.request.urlopen(url+"api/health",timeout=.5) as response:
            return json.load(response).get("service")=="xunwei"
    except Exception:
        return False

def launch():
    cli=argparse.ArgumentParser()
    cli.add_argument("--lan",action="store_true",help="allow connections from the local network")
    cli.add_argument("--open",action="store_true",help="open your web browser")
    cli.add_argument("--port",type=int)
    args=cli.parse_args()
    port=args.port or (8766 if args.lan else 8765)
    url=f"http://127.0.0.1:{port}/"
    # If the earlier demo is running, leave its process alone and use the new API.
    while not args.port and available(url):
        with urllib.request.urlopen(url+"openapi.json",timeout=3) as response:
            if "/api/ai/consult" in json.load(response)["paths"]:
                break
        port+=2
        url=f"http://127.0.0.1:{port}/"
    if available(url):
        print("Already running at "+url)
        if args.open:
            webbrowser.open(url)
        return
    dependencies()
    import uvicorn
    from main import app
    os.environ["DEVICE_LAN"]="1" if args.lan else "0"
    def open_when_ready():
        for _ in range(80):
            if available(url):
                webbrowser.open(url)
                return
            time.sleep(.25)
    print("Open "+url+" in your browser. Press Ctrl+C here to stop.")
    if args.lan:
        print("LAN mode enabled. Use only on a trusted network.")
    if args.open:
        threading.Thread(target=open_when_ready,daemon=True).start()
    uvicorn.run(app,host="0.0.0.0" if args.lan else "127.0.0.1",port=port,access_log=False)

if __name__=="__main__":
    launch()
