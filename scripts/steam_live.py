"""Live Steam player counts for the Marsad page.

Reads the current player count of each game from Steam's official API
(ISteamUserStats/GetNumberOfCurrentPlayers, the same source as Steam's own
stats page) once a minute, keeps the last 24 hours of readings, and writes
steam.json into the steam-data checkout given as the first argument. The
workflow force-pushes that one-commit branch after every reading.
"""
import json, os, subprocess, sys, time, urllib.request

APPS = {"oh": 2139460, "a2": 3393110}
OUT = sys.argv[1]
RUN_SECONDS = int(os.environ.get("RUN_SECONDS", "3300"))
API = "https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid={}"
path = os.path.join(OUT, "steam.json")


def read_count(app):
    with urllib.request.urlopen(API.format(app), timeout=20) as r:
        data = json.load(r).get("response", {})
    return data.get("player_count") if data.get("result") == 1 else None


def tick():
    try:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
    except (OSError, ValueError):
        d = {}
    now = int(time.time() * 1000)
    changed = False
    for g, app in APPS.items():
        try:
            c = read_count(app)
        except Exception as ex:  # keep the last good value on any network error
            print(g, "error:", ex, flush=True)
            continue
        if not c:
            continue
        e = d.get(g, {})
        hist = [x for x in e.get("hist", []) if now - x[0] <= 86_400_000]
        hist.append([now, c])
        e.update(app=app, now=c, at=now, hist=hist,
                 peak24=max(v for _, v in hist), all=max(e.get("all", 0), c))
        d[g] = e
        changed = True
        print(g, c, flush=True)
    if not changed:
        return
    d["updated"] = now
    with open(path, "w", encoding="utf-8") as f:
        json.dump(d, f, separators=(",", ":"))
    git = ["git", "-C", OUT]
    subprocess.run(git + ["add", "steam.json"], check=True)
    subprocess.run(git + ["commit", "--amend", "-q", "--no-edit"], check=True)
    subprocess.run(git + ["push", "-q", "-f", "origin", "HEAD:steam-data"], check=False)


def dispatch_next():
    """Start the next run before this one ends, so readings never stop
    (GitHub's own cron for this workflow is only a backup)."""
    token, repo = os.environ.get("GITHUB_TOKEN"), os.environ.get("GITHUB_REPOSITORY")
    if not token or not repo:
        return True
    req = urllib.request.Request(
        f"https://api.github.com/repos/{repo}/actions/workflows/steam.yml/dispatches",
        data=json.dumps({"ref": "main"}).encode(), method="POST",
        headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"})
    for attempt in range(5):
        try:
            urllib.request.urlopen(req, timeout=20)
            print("next run dispatched", flush=True)
            return True
        except Exception as ex:
            print("dispatch error:", ex, "attempt", attempt + 1, flush=True)
            time.sleep(5 * (attempt + 1))
    return False


end = time.time() + RUN_SECONDS
dispatched = False
while True:
    started = time.time()
    tick()
    if not dispatched and time.time() + 180 > end:
        # queues behind this run (same concurrency group); retried every
        # minute until it succeeds so a GitHub hiccup never breaks the chain
        dispatched = dispatch_next()
    if time.time() + 60 > end:
        break
    time.sleep(max(1, 60 - (time.time() - started)))
