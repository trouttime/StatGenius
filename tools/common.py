"""Helpers shared by the build scripts."""
import json, math, os, time, urllib.request
import pandas as pd

REL = "https://github.com/nflverse/nflverse-data/releases/download"
# Franchises that moved keep one code.
TEAM = {"OAK": "LV", "SD": "LAC", "STL": "LA", "JAC": "JAX", "WSH": "WAS", "LAR": "LA"}


def fetch(url, cache, name=None):
    path = os.path.join(cache, name or url.rsplit("/", 1)[-1])
    if not os.path.exists(path):
        print("download", url, flush=True)
        for attempt in range(5):  # a rate limit (429) or a hiccup waits and tries again instead of failing the deploy
            try:
                urllib.request.urlretrieve(url, path + ".part")
                break
            except Exception as e:
                if attempt == 4:
                    raise
                print("retry", url, e, flush=True)
                time.sleep(20 * (attempt + 1))
        os.replace(path + ".part", path)
    return path


def clean(v, digits=None):
    if v is None or (isinstance(v, float) and math.isnan(v)) or v is pd.NA or (isinstance(v, str) and v == ""):
        return None
    if digits is not None:
        v = round(float(v), digits)
    if isinstance(v, float) and v.is_integer():
        return int(v)
    return v.item() if hasattr(v, "item") else v


def write(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
