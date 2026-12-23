#!/usr/bin/env python3
"""Bakes the static map data in assets/ from public sources. Only needed to add or move a location.

  pip install numpy pillow requests scipy h3
  python tools/build_assets.py --cache /some/dir global
  python tools/build_assets.py --cache /some/dir imagery [location ...]
  python tools/build_assets.py --cache /some/dir water [location ...]
  python tools/build_assets.py --cache /some/dir buildings [location ...]
  python tools/build_assets.py --cache /some/dir population
  python tools/build_assets.py --cache /some/dir people        (world grid, for clicking anywhere)
  python tools/build_assets.py --cache /some/dir cities        (search index)

Every patch is resampled to an azimuthal equidistant projection centred on the
target, so the app can look textures up directly by (distance, bearing).
"""
import argparse, gzip, hashlib, io, json, math, pathlib, sqlite3, shutil, struct, sys, time
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import requests
from PIL import Image
from scipy import ndimage

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "assets"
R = 6371.0
HEADERS = {"User-Agent": "asset-build-script/1.0"}
Image.MAX_IMAGE_PIXELS = None

LOCATIONS = {
    "new-york":   (40.7549, -73.9840),
    "tokyo":      (35.6812, 139.7671),
    "bratislava": (48.1435, 17.1080),
    "rio":        (-22.9490, -43.1840),
    "cairo":      (30.0444, 31.2357),
    "tunguska":   (60.8860, 101.8940),
    "chicxulub":  (21.3000, -89.6000),
    "atlantic":   (38.0000, -45.0000),
    "chelyabinsk": (54.8500, 61.4100),
    "meteor-crater": (35.0275, -111.0228),
}
# A crater that is there today, smoothed over so it can be dug again: radius to heal, km
HEAL = {"meteor-crater": 1.25}
CITIES = ["new-york", "tokyo", "bratislava", "rio", "cairo"]
# half-extent km, image px, image zoom, height px, height zoom
LEVELS = [(16, 2048, 13, 512, 11), (160, 2048, 10, 512, 8), (1600, 1536, None, 512, 5)]

CACHE = None
S = requests.Session(); S.headers.update(HEADERS)


def fetch(url, tries=5, timeout=40, **kw):
    key = CACHE / hashlib.sha1((url + json.dumps(kw, sort_keys=True)).encode()).hexdigest()
    if key.exists():
        return key.read_bytes()
    for i in range(tries):
        try:
            r = S.post(url, timeout=timeout, **kw) if kw else S.get(url, timeout=timeout)
            if r.status_code == 200 and r.content:
                tmp = key.with_suffix(".part%d" % (id(r) % 9999)); tmp.write_bytes(r.content); tmp.replace(key)
                return r.content
            err = r.status_code
        except requests.RequestException as e:
            err = type(e).__name__
        time.sleep(1.5 * 2 ** i)
    raise RuntimeError(f"{url} failed: {err}")


def img(data):
    return np.asarray(Image.open(io.BytesIO(data)).convert("RGB"))


def aeqd_grid(lat0, lon0, half, n):
    """lat/lon of pixel centres; row 0 is north."""
    c = (np.arange(n) + 0.5) / n * 2 - 1
    x, y = np.meshgrid(c * half, -c * half)
    d = np.hypot(x, y) / R
    b = np.arctan2(x, y)
    la0 = math.radians(lat0)
    la = np.arcsin(np.clip(math.sin(la0) * np.cos(d) + math.cos(la0) * np.sin(d) * np.cos(b), -1, 1))
    lo = np.arctan2(np.sin(b) * np.sin(d) * math.cos(la0), np.cos(d) - math.sin(la0) * np.sin(la))
    return np.degrees(la), (np.degrees(lo) + lon0 + 540) % 360 - 180


def sample(src, px, py, order=1):
    out = [ndimage.map_coordinates(src[..., k], [py, px], order=order, mode="nearest") for k in range(src.shape[-1])]
    return np.stack(out, -1)


def mercator_sample(url, z, lat, lon, decode):
    n = 2 ** z
    lat = np.clip(lat, -85, 85)
    ref = lon[lon.shape[0] // 2, lon.shape[1] // 2]
    lon = ref + (lon - ref + 540) % 360 - 180
    fx = (lon + 180) / 360 * n
    s = np.radians(lat)
    fy = (1 - np.log(np.tan(s) + 1 / np.cos(s)) / math.pi) / 2 * n
    x0, x1 = int(math.floor(fx.min())), int(math.floor(fx.max()))
    y0, y1 = max(0, int(math.floor(fy.min()))), min(n - 1, int(math.floor(fy.max())))
    jobs = [(x, y) for y in range(y0, y1 + 1) for x in range(x0, x1 + 1)]
    mosaic = None
    with ThreadPoolExecutor(6) as ex:
        for (x, y), t in zip(jobs, ex.map(lambda j: decode(fetch(url.format(z=z, x=j[0] % n, y=j[1]))), jobs)):
            if mosaic is None:
                mosaic = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256, t.shape[-1]), np.float32)
            mosaic[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = t
    return sample(mosaic, (fx - x0) * 256 - 0.5, (fy - y0) * 256 - 0.5)


EOX = "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg"
TERR = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"


def terrarium(data):
    a = img(data).astype(np.float32)
    return (a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768)[..., None]


def despike(h):
    """The source tiles hold a few false needles and pits, up to kilometres tall. Real cliffs survive this."""
    for _ in range(3):
        med = ndimage.median_filter(h, 9)
        off = np.abs(h - med)
        bad = ndimage.binary_dilation(off > 300, iterations=3) & (off > 60)
        if not bad.any():
            break
        h = np.where(bad, med, h)
    return h


def write_heights(path, h):
    """int16 metres, delta coded along rows, gzipped."""
    h = np.clip(np.round(h), -32000, 32000).astype(np.int16)
    d = h.copy(); d[:, 1:] = h[:, 1:] - h[:, :-1]; d[1:, 0] = h[1:, 0] - h[:-1, 0]
    b = d.astype("<i2").view(np.uint8).reshape(-1, 2)
    path.write_bytes(gzip.compress(b[:, 0].tobytes() + b[:, 1].tobytes(), 9, mtime=0))


def save(path, a, q):
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path, "WEBP", quality=q, method=6)
    print(path.relative_to(ROOT), path.stat().st_size // 1024, "KB", flush=True)


def gibs(layer, w, step, extra=""):
    """Whole-world equirectangular mosaic."""
    h = w // 2; deg = 360 / w
    def one(j):
        x, y = j
        bbox = f"{-180 + x * deg},{90 - (y + step) * deg},{-180 + (x + step) * deg},{90 - y * deg}"
        return img(fetch("https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1"
                         f"&LAYERS={layer}&SRS=EPSG:4326&BBOX={bbox}&WIDTH={step}&HEIGHT={step}&FORMAT=image/jpeg&STYLES={extra}"))
    jobs = [(x, y) for y in range(0, h, step) for x in range(0, w, step)]
    out = np.zeros((h, w, 3), np.uint8)
    with ThreadPoolExecutor(6) as ex:
        for (x, y), t in zip(jobs, ex.map(one, jobs)):
            out[y:y + step, x:x + step] = t
    return out


def world():
    p = CACHE / "world16k.npy"
    if not p.exists():
        a = gibs("BlueMarble_NextGeneration", 16384, 2048, "&TIME=2004-08-01")
        np.save(CACHE / "w.tmp.npy", a); (CACHE / "w.tmp.npy").replace(p)
    return np.load(p, mmap_mode="r")


def do_global():
    w = Image.fromarray(np.asarray(world()))
    for n in (8192, 4096):
        save(OUT / f"earth-{n // 1024}k.webp", np.asarray(w.resize((n, n // 2), Image.LANCZOS)), 80)
    night = Image.fromarray(gibs("VIIRS_Black_Marble", 8192, 2048, "&TIME=2016-01-01")).resize((4096, 2048), Image.LANCZOS)
    save(OUT / "night.webp", np.asarray(night), 72)
    cl = Image.open(io.BytesIO(fetch("https://www.solarsystemscope.com/textures/download/8k_earth_clouds.jpg", timeout=90))).convert("L")
    save(OUT / "clouds.webp", np.asarray(cl.resize((4096, 2048), Image.LANCZOS)), 72)
    n = 1440
    lon, lat = np.meshgrid((np.arange(n) + .5) / n * 360 - 180, 90 - (np.arange(n // 2) + .5) / n * 360)
    z = 4; nt = 2 ** z
    h = mercator_sample(TERR, z, lat, np.clip(lon, -179.99, 179.99), terrarium)[..., 0]
    write_heights(OUT / "earth.hgt", h)
    print("earth.hgt", (OUT / "earth.hgt").stat().st_size // 1024, "KB", h.min(), h.max())


def match(a, ref, sigma):
    """Give `a` the low-frequency colour of `ref` so nested levels blend without a seam."""
    def f(m):                       # a blur this wide loses nothing at 1/8 size
        n = m.shape[0] // 8
        s = m[:n * 8, :n * 8].astype(np.float32).reshape(n, 8, n, 8, 3).mean((1, 3))
        s = np.stack([ndimage.gaussian_filter(s[..., k], sigma / 8, mode="nearest") for k in range(3)], -1)
        c = (np.arange(m.shape[0]) + .5) / 8 - .5
        return sample(s, *np.meshgrid(c, c))
    k = (f(ref) + 6) / (f(a) + 6)
    lum = k.mean(-1, keepdims=True)
    return a * np.clip(lum * (k / lum) ** 0.35, 0.6, 1.7)      # mostly brightness, a little hue


WATER = "https://tiles.maps.eox.at/wmts/1.0.0/terrain-light_3857/default/g/{z}/{y}/{x}.jpg"


def do_water(names):
    """Rivers, lakes and sea in the closest patch, keyed out of a label-free OpenStreetMap rendering."""
    for name in names:
        if name == "atlantic":
            continue
        half, _, z, _, _ = LEVELS[0]
        lat, lon = aeqd_grid(*LOCATIONS[name], half, 1536)
        a = mercator_sample(WATER, z, lat, lon, img)
        m = np.abs(a - np.array([148, 166, 180])).max(-1) < 14
        m = ndimage.binary_closing(np.pad(m, 8, mode="edge"), iterations=3)[8:-8, 8:-8]      # bridges
        lab, n = ndimage.label(m)
        size = ndimage.sum(m, lab, range(n + 1))
        m = (size[lab] > 60) & m
        path = OUT / "loc" / f"{name}-water.webp"
        Image.fromarray((ndimage.gaussian_filter(m.astype(np.float32), .7) * 255).astype(np.uint8)).save(path, "WEBP", quality=70, method=6)
        print(name, "water", round(float(m.mean()), 3), path.stat().st_size // 1024, "KB", flush=True)


def heal(a, half, radius):
    """Cover the middle of a patch with ground from just outside it."""
    n = a.shape[0]
    c = (np.arange(n) + .5) / n * 2 * half - half
    x, y = np.meshgrid(c, c)
    d = np.hypot(x, y)
    w = 1 - np.clip((d / radius - .85) / .5, 0, 1)
    w = (w * w * (3 - 2 * w))[..., None] if a.ndim == 3 else w * w * (3 - 2 * w)
    shift = int(round(2.7 * radius / (2 * half) * n))
    donor = np.roll(a, shift, axis=1)
    if a.ndim == 2:                          # heights: keep the donor's texture, match its level to the rim's surroundings
        ring = (d > 1.4 * radius) & (d < 1.9 * radius)
        donor = donor - donor[d < radius].mean() + np.median(a[ring])
    return a * (1 - w) + donor * w


def do_imagery(names):
    w = world()
    for name in names:
        lat0, lon0 = LOCATIONS[name]
        ocean = name == "atlantic"
        meta = []
        prev = None
        for i in (2, 1, 0):
            half, n, z, hn, hz = LEVELS[i]
            if ocean and i < 2:
                continue
            lat, lon = aeqd_grid(lat0, lon0, half, n)
            if z is None:
                H, W = w.shape[:2]
                a = sample(w, (lon + 180) / 360 * W - .5, (90 - lat) / 180 * H - .5)
            else:
                a = mercator_sample(EOX, z, lat, lon, img)
                c = np.linspace(0, 1, n) * prev.shape[0] / 10 + prev.shape[0] * .45 - .5
                gx, gy = np.meshgrid(c, c)
                ref = sample(prev.astype(np.float32), gx, gy)
                a = match(a, ref, n / 9)
            a = np.clip(a, 0, 255)
            if name in HEAL and i < 2:
                a = heal(a, half, HEAL[name])
            save(OUT / "loc" / f"{name}-{i}.webp", a, 80 if i else 82)
            la, lo = aeqd_grid(lat0, lon0, half, hn)
            h = mercator_sample(TERR, hz, la, lo, terrarium)[..., 0]
            if i == 0:
                h = despike(h)
            if name in HEAL and i < 2:
                h = heal(h, half, HEAL[name])
            write_heights(OUT / "loc" / f"{name}-{i}.hgt", h)
            prev = a
            print(name, i, "height", round(float(h.min())), round(float(h.max())), "centre", round(float(h[hn // 2, hn // 2])), flush=True)


OVERPASS = ["https://maps.mail.ru/osm/tools/overpass/api/interpreter", "https://overpass-api.de/api/interpreter",
            "https://overpass.kumi.systems/api/interpreter"]


def overpass(q):
    for k in range(9):
        try:
            return json.loads(fetch(OVERPASS[k % 3], tries=1, timeout=70, data={"data": q}))["elements"]
        except (RuntimeError, ValueError):
            time.sleep(2 + 2 * k)
    raise RuntimeError("overpass unavailable")


def min_rect(p):
    """Smallest-area oriented box around footprint p (km): cx, cy, w, d, angle."""
    best = None
    e = np.diff(p, axis=0)
    for a in np.unique(np.round(np.arctan2(e[:, 1], e[:, 0]) % (math.pi / 2), 2)):
        c, s = math.cos(a), math.sin(a)
        u, v = p[:, 0] * c + p[:, 1] * s, -p[:, 0] * s + p[:, 1] * c
        w, d = u.max() - u.min(), v.max() - v.min()
        if best is None or w * d < best[0]:
            uu, vv = (u.max() + u.min()) / 2, (v.max() + v.min()) / 2
            best = (w * d, uu * c - vv * s, uu * s + vv * c, w, d, a)
    return best[1:]


def num(v):
    try:
        return float(str(v).split(";")[0].replace("m", "").replace(",", ".").strip())
    except ValueError:
        return None


def do_buildings(names, reach=4.5, cap=60000):
    for name in names:
        lat0, lon0 = LOCATIONS[name]
        dla = math.degrees(reach / R); dlo = dla / math.cos(math.radians(lat0)); k = 6
        boxes = [(lat0 - dla + 2 * dla * i / k, lon0 - dlo + 2 * dlo * j / k, lat0 - dla + 2 * dla * (i + 1) / k, lon0 - dlo + 2 * dlo * (j + 1) / k)
                 for i in range(k) for j in range(k)]
        qs = [f"[out:json][timeout:60];way[building]({a:.5f},{b:.5f},{c:.5f},{d:.5f});out tags geom;" for a, b, c, d in boxes]
        seen = {}
        with ThreadPoolExecutor(3) as ex:
            for els in ex.map(overpass, qs):
                for e in els:
                    seen[e["id"]] = e
        rows = []
        rng = np.random.default_rng(1)
        for e in seen.values():
            g = e.get("geometry")
            if not g or len(g) < 4:
                continue
            p = np.array([[(q["lon"] - lon0) * math.cos(math.radians(lat0)), q["lat"] - lat0] for q in g]) * math.pi / 180 * R
            x, y, w, d, a = min_rect(p)
            r = math.hypot(x, y)
            if r > reach or w * d < 4e-5:
                continue
            area = abs(np.dot(p[:-1, 0], p[1:, 1]) - np.dot(p[1:, 0], p[:-1, 1])) / 2
            f = math.sqrt(max(.35, min(1, area / (w * d)))); w *= f; d *= f
            t = e.get("tags", {})
            h = num(t.get("height"))
            if h is None:
                l = num(t.get("building:levels"))
                h = l * 3.2 + 1 if l else (7 + 9 * rng.random()) * (1.0 + min(1.2, area * 1e6 / 2500))
            rows.append((x, y, w, d, a, min(h, 830), area * h))
        rows.sort(key=lambda q: -q[6])
        rows = rows[:cap]
        # int16 x,y (0.2 m) | uint8 w,d (1 m) capped | uint8 angle | uint16 height (dm) -> struct of arrays
        a = np.array(rows)
        out = b"".join([
            struct.pack("<I", len(a)),
            np.round(a[:, 0] * 5000).astype("<i2").tobytes(), np.round(a[:, 1] * 5000).astype("<i2").tobytes(),
            np.round(np.clip(a[:, 5] * 10, 25, 65000)).astype("<u2").tobytes(),
            np.round(np.clip(a[:, 2] * 1000, 3, 255)).astype("u1").tobytes(), np.round(np.clip(a[:, 3] * 1000, 3, 255)).astype("u1").tobytes(),
            np.round(a[:, 4] / (math.pi / 2) * 255).astype("u1").tobytes()])
        path = OUT / "loc" / f"{name}.bld"
        path.write_bytes(gzip.compress(out, 9, mtime=0))
        print(name, "buildings", len(seen), "->", len(a), "tallest", a[:, 5].max(), path.stat().st_size // 1024, "KB", flush=True)


def do_population():
    """People living within each of a ladder of distances from every target."""
    import h3
    gz = CACHE / "kontur_r6.gpkg.gz"; db = CACHE / "kontur_r6.gpkg"
    if not db.exists():
        if not gz.exists():
            with S.get("https://geodata-eu-central-1-kontur-public.s3.amazonaws.com/kontur_datasets/kontur_population_20231101_r6.gpkg.gz", stream=True, timeout=60) as r, open(gz.with_suffix(".part"), "wb") as f:
                r.raise_for_status(); shutil.copyfileobj(r.raw, f, 1 << 20)
            gz.with_suffix(".part").replace(gz)
        with gzip.open(gz) as a, open(db.with_suffix(".tmp"), "wb") as b:
            shutil.copyfileobj(a, b, 1 << 22)
        db.with_suffix(".tmp").replace(db)
    con = sqlite3.connect(db)
    table = con.execute("select table_name from gpkg_contents").fetchone()[0]
    rows = con.execute(f'select h3, population from "{table}"').fetchall()
    ll = np.radians(np.array([h3.cell_to_latlng(r[0]) for r in rows])); pop = np.array([r[1] for r in rows], float)
    print("cells", len(rows), "people", pop.sum())
    # spread each ~3 km hexagon over 19 sub-points so small radii do not jump
    off = [(0, 0)] + [(1.3, a) for a in np.arange(6) * math.pi / 3] + [(2.6, a) for a in np.arange(12) * math.pi / 6]
    edges = np.concatenate([[0], np.geomspace(1, math.pi * R + 1, 96)])
    out = {"km": [round(float(e), 3) for e in edges]}
    for name, (lat0, lon0) in LOCATIONS.items():
        la0, lo0 = math.radians(lat0), math.radians(lon0)
        total = np.zeros(len(edges))
        for r, a in off:
            la = ll[:, 0] + r * math.cos(a) / R; lo = ll[:, 1] + r * math.sin(a) / R / np.maximum(.05, np.cos(ll[:, 0]))
            s = np.sin((la - la0) / 2) ** 2 + np.cos(la) * math.cos(la0) * np.sin((lo - lo0) / 2) ** 2
            d = 2 * R * np.arcsin(np.sqrt(np.clip(s, 0, 1)))
            h, _ = np.histogram(d, bins=edges, weights=pop / len(off))
            total[1:] += np.cumsum(h)
        out[name] = [int(round(v)) for v in total]
        print(name, {k: int(np.interp(k, edges, total)) for k in (2, 5, 10, 50, 500)})
    (OUT / "population.json").write_text(json.dumps(out, separators=(",", ":")))


def kontur():
    import h3
    con = sqlite3.connect(CACHE / "kontur_r6.gpkg")
    table = con.execute("select table_name from gpkg_contents").fetchone()[0]
    rows = con.execute(f'select h3, population from "{table}"').fetchall()
    return np.array([h3.cell_to_latlng(q[0]) for q in rows]), np.array([q[1] for q in rows], float)


def do_people(step=0.05):
    """People per 0.05 degree cell, one byte each on a log scale: n = exp(v / 16) - 1."""
    ll, pop = kontur()
    w, h = round(360 / step), round(180 / step)
    grid = np.zeros((h, w))
    for dy, dx in ((-.3, -.3), (-.3, .3), (.3, -.3), (.3, .3), (0, 0)):      # soften hexagon-to-square aliasing
        y = np.clip(((90 - ll[:, 0]) / step + dy).astype(int), 0, h - 1); x = ((ll[:, 1] + 180) / step + dx).astype(int) % w
        np.add.at(grid, (y, x), pop / 5)
    v = np.clip(np.round(np.log1p(grid) * 16), 0, 255).astype(np.uint8)
    (OUT / "people.bin").write_bytes(gzip.compress(v.tobytes(), 9, mtime=0))
    print("people", round(pop.sum()), "decoded", round(np.expm1(v / 16).sum()), "cells", (v > 0).sum(), (OUT / "people.bin").stat().st_size // 1024, "KB")


def do_cities():
    """name, country, lat, lon, thousands of people; biggest first."""
    import zipfile
    z = zipfile.ZipFile(io.BytesIO(fetch("https://download.geonames.org/export/dump/cities15000.zip", timeout=90)))
    rows = [q.split("\t") for q in z.read("cities15000.txt").decode("utf8").splitlines()]
    rows = [q for q in rows if q[7] not in ("PPLX", "PPLH", "PPLQ", "PPLW")]
    rows.sort(key=lambda q: -int(q[14]))
    lines = [f"{q[1]}\t{q[8]}\t{float(q[4]):.3f}\t{float(q[5]):.3f}\t{max(1, round(int(q[14]) / 1000))}" + (f"\t{q[2]}" if q[2] != q[1] else "") for q in rows]
    (OUT / "cities.txt").write_text("\n".join(lines), encoding="utf8")
    print("cities", len(lines), (OUT / "cities.txt").stat().st_size // 1024, "KB raw,", len(gzip.compress((OUT / "cities.txt").read_bytes())) // 1024, "KB on the wire")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--cache", required=True); ap.add_argument("stage"); ap.add_argument("names", nargs="*")
    a = ap.parse_args()
    CACHE = pathlib.Path(a.cache); CACHE.mkdir(parents=True, exist_ok=True); (OUT / "loc").mkdir(parents=True, exist_ok=True)
    if a.stage == "global": do_global()
    elif a.stage == "imagery": do_imagery(a.names or list(LOCATIONS))
    elif a.stage == "water": do_water(a.names or list(LOCATIONS))
    elif a.stage == "buildings": do_buildings(a.names or CITIES)
    elif a.stage == "population": do_population()
    elif a.stage == "people": do_people()
    elif a.stage == "cities": do_cities()
    else: sys.exit("unknown stage")
