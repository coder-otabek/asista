"""ASISTA boshqaruv paneli (faqat egasi uchun), reklama va doska rasmlari. server.py dan setup() orqali ulanadi."""
import asyncio
import hashlib
import io
import os
import re
import secrets
import shutil
import time

import aiohttp
from aiohttp import web

H = None  # server moduli
SCHEMA = """
CREATE TABLE IF NOT EXISTS ads(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', image TEXT,
  link TEXT NOT NULL, advertiser TEXT NOT NULL DEFAULT '', place TEXT NOT NULL, start REAL, until REAL, max_views INTEGER NOT NULL DEFAULT 0,
  cpm INTEGER NOT NULL DEFAULT 0, cpc INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS ad_stats(ad_id INTEGER NOT NULL, day TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(ad_id, day));
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, action TEXT NOT NULL, info TEXT NOT NULL DEFAULT '', created REAL NOT NULL);
"""
PLACES = ("join", "lesson", "end", "teacher")
IMG_RE = re.compile(r"/asista/api/public/img/[0-9a-f]{32}\.webp")


def owners():
    return {int(x) for x in os.environ.get("OWNER_IDS", "").replace(" ", "").split(",") if x.isdigit()}


def require_owner(request):
    if H.uid(request) not in owners():
        raise H.http_err(web.HTTPForbidden, "Bu boʻlim faqat tizim egasi uchun")


def audit(request, action, info=""):
    with H.db() as con:
        con.execute("INSERT INTO audit(user_id,action,info,created) VALUES(?,?,?,?)", (H.uid(request), action, str(info)[:200], time.time()))


def to_int(v, hi=10**9):
    try:
        return max(0, min(hi, int(v or 0)))
    except (TypeError, ValueError):
        return 0


# ---------------- doska rasmlari (Wikipedia / Wikimedia Commons) ----------------
IMG_DIR = None
# Wikimedia qoidasi: dastur nomi va aloqa manzili koʻrsatilishi shart, aks holda 403
UA = {"User-Agent": "ASISTA/1.0 (https://unevilly-nonparochial-celestina.ngrok-free.dev/asista/) aiohttp/3"}
WIKI = "https://en.wikipedia.org/w/api.php"


def save_webp(data, path, size, quality=82):
    from PIL import Image, ImageOps
    Image.MAX_IMAGE_PIXELS = 40_000_000
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(data)))
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, "white")
        bg.paste(im, mask=im.getchannel("A"))
        im = bg
    im = im.convert("RGB")
    im.thumbnail(size)
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, "WEBP", quality=quality)


async def find_image(app, query):
    """(manzil, manba) yoki None. Natija kv da saqlanadi, ikkinchi marta darhol chiqadi."""
    query = re.sub(r"\s+", " ", str(query)).strip()[:80]
    if not query:
        return None
    h = hashlib.sha256(query.lower().encode()).hexdigest()[:32]
    old, _ = H.kv_get(f"img:{h}")
    if old and (IMG_DIR / f"{h}.webp").exists():
        return f"/asista/api/public/img/{h}.webp", old["source"]
    try:
        t = aiohttp.ClientTimeout(total=7)
        q = {"action": "query", "format": "json", "generator": "search", "gsrsearch": query, "gsrlimit": "4",
             "prop": "pageimages", "piprop": "thumbnail|name", "pithumbsize": "640", "pilicense": "free"}
        async with app["http"].get(WIKI, params=q, headers=UA, timeout=t) as r:
            pages = ((await r.json()).get("query") or {}).get("pages") or {}
        page = next((p for p in sorted(pages.values(), key=lambda p: p.get("index", 99)) if p.get("thumbnail") and p.get("pageimage")), None)
        if not page:
            return None
        src = page["thumbnail"]["source"]
        if not re.match(r"https://[a-z]+\.wikimedia\.org/", src):
            return None

        async def picture():
            async with app["http"].get(src, headers=UA, timeout=t) as r:
                if r.status != 200:
                    raise ValueError(f"rasm HTTP {r.status}")
                data = await r.content.read(6_000_001)
                while len(data) <= 6_000_000:
                    more = await r.content.read(6_000_001)
                    if not more:
                        return data
                    data += more
                raise ValueError("rasm katta")

        async def credit():
            q2 = {"action": "query", "format": "json", "titles": "File:" + page["pageimage"], "prop": "imageinfo", "iiprop": "extmetadata",
                  "iiextmetadatafilter": "Artist|LicenseShortName"}
            async with app["http"].get(WIKI, params=q2, headers=UA, timeout=t) as r:
                ps = ((await r.json()).get("query") or {}).get("pages") or {}
            m = (next(iter(ps.values()), {}).get("imageinfo") or [{}])[0].get("extmetadata") or {}
            who = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", m.get("Artist", {}).get("value", ""))).strip()[:40]
            return ", ".join(x for x in (who, m.get("LicenseShortName", {}).get("value", "")[:20], "Wikimedia") if x)

        data, source = await asyncio.gather(picture(), credit())
        await asyncio.to_thread(save_webp, data, IMG_DIR / f"{h}.webp", (720, 720))
    except (aiohttp.ClientError, asyncio.TimeoutError, OSError, ValueError, KeyError) as e:
        H.log.warning("Rasm topilmadi (%s): %s", query, e)
        return None
    H.kv_set(f"img:{h}", {"q": query, "source": source})
    return f"/asista/api/public/img/{h}.webp", source


IMGGEN = os.environ.get("IMGGEN_URL", "http://127.0.0.1:8130")


async def draw_image(app, prompt, style):
    """Lokal AI (SDXL-Lightning) ustoz gapiga mos rasm chizadi: (manzil, manba) yoki None — unda Wikipedia zaxira."""
    prompt = re.sub(r"\s+", " ", str(prompt)).strip()[:400]
    if len(prompt) < 8:
        return None
    style = style if style in ("photo", "3d", "illustration") else "illustration"
    h = hashlib.sha256(f"gen|{style}|{prompt.lower()}".encode()).hexdigest()[:32]
    if (IMG_DIR / f"{h}.webp").exists():
        return f"/asista/api/public/img/{h}.webp", "ASISTA AI"
    try:
        async with app["http"].post(f"{IMGGEN}/gen", json={"prompt": prompt, "style": style}, timeout=aiohttp.ClientTimeout(total=45)) as r:
            if r.status != 200:
                return None
            data = await r.read()
        await asyncio.to_thread(save_webp, data, IMG_DIR / f"{h}.webp", (1024, 768), 85)
    except (aiohttp.ClientError, asyncio.TimeoutError, OSError, ValueError) as e:
        H.log.warning("Rasm chizilmadi (%s): %s", prompt[:60], e)
        return None
    return f"/asista/api/public/img/{h}.webp", "ASISTA AI"


async def add_images(app, res):
    """AI javobidagi rasm kartochkalariga haqiqiy rasm qoʻyadi; topilmasa taʼrifga aylanadi."""
    cards = [c for c in (res.get("cards") if isinstance(res.get("cards"), list) else []) if isinstance(c, dict)]
    res["cards"] = cards

    async def one(c):
        c.pop("img", None)
        prompt, style, query = c.pop("prompt", ""), c.pop("style", ""), c.pop("query", "")
        got = await draw_image(app, prompt, style) or await find_image(app, query or c.get("title", ""))
        if got:
            c["img"], c["source"] = got
        else:
            c.update(type="definition", label="Taʼrif")
            if not c.get("text"):
                cards.remove(c)
    await asyncio.gather(*(one(c) for c in list(cards) if c.get("type") == "image"))


async def public_img(request):
    p = IMG_DIR / request.match_info["name"]
    if not p.exists():
        raise web.HTTPNotFound()
    return web.FileResponse(p, headers={"Content-Type": "image/webp", "Cache-Control": "public, max-age=2592000"})


# ---------------- reklama ----------------
MEDIA_RE = re.compile(r"[0-9a-f]{32}\.(webp|mp4|webm)")


def ad_media(name):
    if not name:
        return "", ""
    return f"/asista/api/public/{'img' if name.endswith('.webp') else 'media'}/{name}", ("image" if name.endswith(".webp") else "video")


def ad_row(r, stats=None):
    d = {k: r[k] for k in ("id", "title", "text", "link", "advertiser", "start", "until", "max_views", "cpm", "cpc", "active", "closable", "show_secs")}
    d["media"], d["kind"] = ad_media(r["image"])
    if stats is not None:
        v, c, sec = stats.get(r["id"], (0, 0, 0))
        d.update(views=v, clicks=c, secs=sec, avg=round(sec / v, 1) if v else 0, income=round(v * r["cpm"] / 1000 + c * r["cpc"]))
    return d


def ad_totals(con):
    return {r["ad_id"]: (r["v"], r["c"], r["s"]) for r in con.execute("SELECT ad_id, SUM(views) v, SUM(clicks) c, SUM(secs) s FROM ad_stats GROUP BY ad_id")}


async def public_ad(request):
    """Sayt birinchi ochilganda chiqadigan popup reklama (rasm yoki video)."""
    if not H.kv_get("ads_on", True)[0]:
        return web.json_response({"ad": None})
    now = time.time()
    with H.db() as con:
        rows = con.execute("SELECT * FROM ads WHERE active=1 AND image IS NOT NULL AND image!='' AND (start IS NULL OR start<=?) AND (until IS NULL OR until>?)",
                           (now, now)).fetchall()
        tot = ad_totals(con) if rows else {}
    rows = [r for r in rows if not r["max_views"] or tot.get(r["id"], (0, 0, 0))[0] < r["max_views"]]
    if not rows:
        return web.json_response({"ad": None})
    # bitta odamga bitta reklama qayta-qayta chiqmasin: qurilma koʻrganlari (eskisidan yangisiga) keladi —
    # koʻrilmaganlardan tasodifiy; hammasi koʻrilgan boʻlsa — eng uzoq vaqt oldin koʻrilgani
    seen = [int(x) for x in request.query.get("seen", "").split(",") if x.isdigit()][-50:]
    fresh = [r for r in rows if r["id"] not in seen]
    if fresh:
        r = secrets.choice(fresh)
    else:
        order = {a: i for i, a in enumerate(seen)}
        r = min(rows, key=lambda x: order.get(x["id"], -1))
    return web.json_response({"ad": {k: v for k, v in ad_row(r).items() if k in ("id", "title", "link", "media", "kind", "closable", "show_secs")}},
                             headers={"Cache-Control": "no-store"})


async def public_ad_hit(request):
    """Koʻrish va bosish: bitta qurilma bir daqiqada bittadan sanaladi."""
    b = await H.body(request)
    sid = re.sub(r"[^A-Za-z0-9-]", "", str(b.get("sid", "")))[:64]
    ad, kind = int(request.match_info["id"]), request.match_info["kind"]
    if not sid or H.limited(request, 300, "adip") or H.limited(request, 1, f"ad{kind}{ad}:", key=sid):
        return web.json_response({"ok": True})
    col = "views" if kind == "view" else "clicks"
    with H.db() as con:
        if con.execute("SELECT 1 FROM ads WHERE id=? AND active=1", (ad,)).fetchone():
            con.execute(f"INSERT INTO ad_stats(ad_id,day,{col}) VALUES(?,?,1) ON CONFLICT(ad_id,day) DO UPDATE SET {col}={col}+1",
                        (ad, time.strftime("%Y-%m-%d")))
    return web.json_response({"ok": True})


async def public_ad_time(request):
    """Reklama ekranda qancha turgani (soniya): popup yopilganda yoki sahifa yopilganda bir marta yuboriladi."""
    b = await H.body(request)
    sid = re.sub(r"[^A-Za-z0-9-]", "", str(b.get("sid", "")))[:64]
    ad = int(request.match_info["id"])
    try:
        sec = max(0, min(600, round(float(b.get("s") or 0))))
    except (TypeError, ValueError):
        sec = 0
    if not sid or not sec or H.limited(request, 300, "adip") or H.limited(request, 2, f"adt{ad}:", key=sid):
        return web.json_response({"ok": True})
    with H.db() as con:
        if con.execute("SELECT 1 FROM ads WHERE id=?", (ad,)).fetchone():
            con.execute("INSERT INTO ad_stats(ad_id,day,secs) VALUES(?,?,?) ON CONFLICT(ad_id,day) DO UPDATE SET secs=secs+?",
                        (ad, time.strftime("%Y-%m-%d"), sec, sec))
    return web.json_response({"ok": True})


async def ads_list(request):
    require_owner(request)
    with H.db() as con:
        tot = ad_totals(con)
        rows = con.execute("SELECT * FROM ads ORDER BY id DESC").fetchall()
        days = [dict(r) for r in con.execute("SELECT day, SUM(views) views, SUM(clicks) clicks, SUM(secs) secs FROM ad_stats GROUP BY day ORDER BY day DESC LIMIT 30")]
    return web.json_response({"ads": [ad_row(r, tot) for r in rows], "days": days, "on": H.kv_get("ads_on", True)[0]})


async def ads_save(request):
    require_owner(request)
    b = await H.body(request)
    link, title = str(b.get("link", "")).strip()[:500], str(b.get("title", "")).strip()[:80] or "Reklama"
    if not re.match(r"https?://[^\s\"'<>]+$", link):
        return H.err("https:// bilan boshlanadigan havola kiriting")

    def ts(v):
        return float(v) if isinstance(v, (int, float)) and v > 0 else None
    vals = {"title": title, "text": str(b.get("text", "")).strip()[:200], "link": link, "advertiser": str(b.get("advertiser", "")).strip()[:80],
            "place": "popup", "closable": 1 if b.get("closable", True) else 0, "show_secs": max(3, min(120, to_int(b.get("show_secs")) or 15)), "start": ts(b.get("start")), "until": ts(b.get("until")), "max_views": to_int(b.get("max_views")),
            "cpm": to_int(b.get("cpm")), "cpc": to_int(b.get("cpc")), "active": 1 if b.get("active", True) else 0}
    ad = request.match_info.get("id")
    with H.db() as con:
        if ad:
            con.execute(f"UPDATE ads SET {','.join(k + '=?' for k in vals)} WHERE id=?", (*vals.values(), int(ad)))
        else:
            ad = con.execute(f"INSERT INTO ads({','.join(vals)},created) VALUES({','.join('?' * len(vals))},?)", (*vals.values(), time.time())).lastrowid
    audit(request, "reklama saqlandi", f"{ad}: {title}")
    return web.json_response({"id": int(ad)})


VIDEO_MAX = 60 * 1024 * 1024


async def ads_image(request):
    """Reklama fayli kompyuterdan: rasm (JPG/PNG/WEBP/GIF → webp) yoki video (MP4/WEBM, 60 MB gacha)."""
    require_owner(request)
    part = await (await request.multipart()).next()
    if not part or part.name != "file":
        return H.err("Fayl tanlanmagan")
    data = bytearray()
    while chunk := await part.read_chunk(1 << 20):
        data += chunk
        if len(data) > VIDEO_MAX:
            return H.err("Fayl 60 MB dan katta boʻlmasin")
    data = bytes(data)
    if data[4:8] == b"ftyp" or data[:4] == b"\x1a\x45\xdf\xa3":
        name = secrets.token_hex(16) + (".mp4" if data[4:8] == b"ftyp" else ".webm")
        await asyncio.to_thread((IMG_DIR / name).write_bytes, data)
    else:
        if len(data) > 8 * 1024 * 1024:
            return H.err("Rasm 8 MB dan katta boʻlmasin")
        name = secrets.token_hex(16) + ".webp"
        try:
            await asyncio.to_thread(save_webp, data, IMG_DIR / name, (1600, 1200), 85)
        except Exception:
            return H.err("Fayl oʻqilmadi. Rasm (JPG, PNG, WEBP) yoki video (MP4, WEBM) yuklang")
    with H.db() as con:
        old = con.execute("SELECT image FROM ads WHERE id=?", (int(request.match_info["id"]),)).fetchone()
        con.execute("UPDATE ads SET image=? WHERE id=?", (name, int(request.match_info["id"])))
    if old and old["image"] and MEDIA_RE.fullmatch(old["image"]):
        (IMG_DIR / old["image"]).unlink(missing_ok=True)
    return web.json_response({"ok": True})


async def public_media(request):
    p = IMG_DIR / request.match_info["name"]
    if not p.exists():
        raise web.HTTPNotFound()
    return web.FileResponse(p, headers={"Content-Type": "video/mp4" if p.suffix == ".mp4" else "video/webm", "Cache-Control": "public, max-age=2592000"})


async def ads_delete(request):
    require_owner(request)
    ad = int(request.match_info["id"])
    with H.db() as con:
        old = con.execute("SELECT image FROM ads WHERE id=?", (ad,)).fetchone()
        con.execute("DELETE FROM ads WHERE id=?", (ad,))
    if old and old["image"] and MEDIA_RE.fullmatch(old["image"]):
        (IMG_DIR / old["image"]).unlink(missing_ok=True)
    with H.db() as con:
        con.execute("DELETE FROM ad_stats WHERE ad_id=?", (ad,))
    audit(request, "reklama oʻchirildi", ad)
    return web.json_response({"ok": True})


async def ads_switch(request):
    require_owner(request)
    on = bool((await H.body(request)).get("on"))
    H.kv_set("ads_on", on)
    audit(request, "reklama " + ("yoqildi" if on else "oʻchirildi (hammasi)"))
    return web.json_response({"on": on})


# ---------------- tizim ----------------
async def overview(request):
    require_owner(request)
    now = time.time()
    with H.db() as con:
        def one(q, *a):
            return con.execute(q, a).fetchone()[0]
        tot = ad_totals(con)
        income = sum(x["income"] for x in (ad_row(r, tot) for r in con.execute("SELECT * FROM ads").fetchall()))
        out = {"teachers": one("SELECT COUNT(*) FROM users WHERE role!='student'"), "students": one("SELECT COUNT(*) FROM users WHERE role='student'"),
               "new_week": one("SELECT COUNT(*) FROM users WHERE created>?", now - 7 * 86400), "lessons": one("SELECT COUNT(*) FROM lessons"),
               "lessons_week": one("SELECT COUNT(*) FROM lessons WHERE created>?", now - 7 * 86400), "groups": one("SELECT COUNT(*) FROM groups"),
               "attempts": one("SELECT COUNT(*) FROM attempts"), "ad_views": sum(t[0] for t in tot.values()), "ad_clicks": sum(t[1] for t in tot.values()), "ad_secs": sum(t[2] for t in tot.values()),
               "income": income}
        log_rows = [dict(r) for r in con.execute("SELECT a.action, a.info, a.created, u.login FROM audit a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 40")]
    bk = sorted((H.BASE / "data" / "backups").glob("*"), key=lambda p: p.stat().st_mtime)
    du = shutil.disk_usage(H.BASE)
    out["system"] = {"up": round(now - START), "ai": H.LLM_PROVIDER == "ollama" or bool(H.GROQ_KEY), "model": H.LLM_MODEL, "db_mb": round(H.DB_PATH.stat().st_size / 1e6, 1),
                     "disk_free_gb": round(du.free / 1e9), "fds": len(os.listdir("/proc/self/fd")), "backup": bk[-1].stat().st_mtime if bk else None}
    out["live"] = [{"code": c, "teacher": r["teacher"], "viewers": len(r["subs"]), "topic": r["state"].get("board", {}).get("topic", ""),
                    "updated": r["updated"]} for c, r in H.LIVE.items()]
    out["log"] = log_rows
    return web.json_response(out)


async def users_list(request):
    require_owner(request)
    q = request.query.get("q", "").strip().lower()
    with H.db() as con:
        rows = con.execute("SELECT u.id, u.login, u.role, u.created, u.email, u.phone, u.blocked, (SELECT COUNT(*) FROM lessons l WHERE l.user_id=u.id) lessons,"
                           " (SELECT MAX(created) FROM sessions s WHERE s.user_id=u.id) last FROM users u ORDER BY u.id DESC").fetchall()
    out = []
    for r in rows:
        d = {**dict(r), "name": H.profile_of(r["id"])["name"], "owner": r["id"] in owners()}
        if not q or q in " ".join(str(d[k] or "") for k in ("name", "login", "email", "phone")).lower():
            out.append(d)
    return web.json_response({"users": out[:300], "total": len(out)})


async def user_edit(request):
    require_owner(request)
    u, b = int(request.match_info["id"]), await H.body(request)
    if u in owners():
        return H.err("Tizim egasini oʻzgartirib boʻlmaydi", 403)
    with H.db() as con:
        r = con.execute("SELECT login, role FROM users WHERE id=?", (u,)).fetchone()
    if not r:
        return H.err("Foydalanuvchi topilmadi", 404)
    out = {"ok": True}
    if "blocked" in b:
        bl = 1 if b["blocked"] else 0
        with H.db() as con:
            con.execute("UPDATE users SET blocked=? WHERE id=?", (bl, u))
            if bl:
                con.execute("DELETE FROM sessions WHERE user_id=?", (u,))
        if bl:
            for code in [c for c, room in H.LIVE.items() if room["uid"] == u]:
                H.live_close(code)
        audit(request, "bloklandi" if bl else "blokdan chiqarildi", r["login"])
    if b.get("role") in ("teacher", "admin") and r["role"] != "student":
        with H.db() as con:
            con.execute("UPDATE users SET role=? WHERE id=?", (b["role"], u))
        audit(request, "rol: " + b["role"], r["login"])
    if b.get("reset"):
        pw = secrets.token_urlsafe(8)
        hashed = await asyncio.to_thread(H.hash_pw, pw)
        with H.db() as con:
            con.execute("UPDATE users SET pw=? WHERE id=?", (hashed, u))
            con.execute("DELETE FROM sessions WHERE user_id=?", (u,))
        audit(request, "parol yangilandi", r["login"])
        out["password"] = pw
    return web.json_response(out)


async def lessons_list(request):
    require_owner(request)
    with H.db() as con:
        rows = con.execute("SELECT l.id, l.topic, l.subject, l.created, l.share, l.user_id FROM lessons l ORDER BY l.created DESC LIMIT 200").fetchall()
    return web.json_response({"lessons": [{**dict(r), "teacher": H.profile_of(r["user_id"])["name"]} for r in rows]})


async def lesson_delete(request):
    require_owner(request)
    i = int(request.match_info["id"])
    with H.db() as con:
        r = con.execute("SELECT topic FROM lessons WHERE id=?", (i,)).fetchone()
        con.execute("DELETE FROM lessons WHERE id=?", (i,))
        con.execute("DELETE FROM attempts WHERE lesson_id=?", (i,))
    audit(request, "dars oʻchirildi", r["topic"] if r else i)
    return web.json_response({"ok": True})


async def live_kill(request):
    require_owner(request)
    code = request.match_info["code"].upper()
    if code not in H.LIVE:
        return H.err("Efir topilmadi", 404)
    H.live_close(code)
    audit(request, "efir yopildi", code)
    return web.json_response({"ok": True})


async def broadcast_all(request):
    require_owner(request)
    b = await H.body(request)
    title, text, who = str(b.get("title", "")).strip()[:80], str(b.get("text", "")).strip()[:300], b.get("who")
    if not title or who not in ("all", "teacher", "student"):
        return H.err("Sarlavha va kimga ekanini kiriting")
    with H.db() as con:
        rows = con.execute("SELECT id, role FROM users WHERE blocked=0").fetchall()
    ids = [r["id"] for r in rows if who == "all" or (r["role"] == "student") == (who == "student")]
    await H.notify(ids, "info", title, text, "/asista/")
    audit(request, "xabar yuborildi", f"{len(ids)} kishi: {title}")
    return web.json_response({"sent": len(ids)})


START = time.time()


def init(server):
    global H, IMG_DIR
    H, IMG_DIR = server, server.BASE / "data" / "img"
    with H.db() as con:
        con.executescript(SCHEMA)
        if "closable" not in {r[1] for r in con.execute("PRAGMA table_info(ads)")}:
            con.execute("ALTER TABLE ads ADD COLUMN closable INTEGER NOT NULL DEFAULT 1")
        if "show_secs" not in {r[1] for r in con.execute("PRAGMA table_info(ads)")}:
            con.execute("ALTER TABLE ads ADD COLUMN show_secs INTEGER NOT NULL DEFAULT 15")
        if "secs" not in {r[1] for r in con.execute("PRAGMA table_info(ad_stats)")}:
            con.execute("ALTER TABLE ad_stats ADD COLUMN secs INTEGER NOT NULL DEFAULT 0")


def setup(r):
    a = "/asista/api"
    r.add_get("/asista/admin", H.page("admin.html"))
    r.add_get(f"{a}/public/img/{{name:[0-9a-f]{{32}}\\.webp}}", public_img)
    r.add_get(f"{a}/public/ad", public_ad)
    r.add_get(f"{a}/public/media/{{name:[0-9a-f]{{32}}\\.(?:mp4|webm)}}", public_media)
    r.add_post(f"{a}/public/ad/{{id:\\d+}}/{{kind:view|click}}", public_ad_hit)
    r.add_post(f"{a}/public/ad/{{id:\\d+}}/time", public_ad_time)
    r.add_get(f"{a}/owner/overview", overview)
    r.add_get(f"{a}/owner/users", users_list)
    r.add_patch(f"{a}/owner/users/{{id:\\d+}}", user_edit)
    r.add_get(f"{a}/owner/lessons", lessons_list)
    r.add_delete(f"{a}/owner/lessons/{{id:\\d+}}", lesson_delete)
    r.add_delete(f"{a}/owner/live/{{code}}", live_kill)
    r.add_post(f"{a}/owner/broadcast", broadcast_all)
    r.add_get(f"{a}/owner/ads", ads_list)
    r.add_post(f"{a}/owner/ads", ads_save)
    r.add_put(f"{a}/owner/ads/{{id:\\d+}}", ads_save)
    r.add_post(f"{a}/owner/ads/{{id:\\d+}}/image", ads_image)
    r.add_delete(f"{a}/owner/ads/{{id:\\d+}}", ads_delete)
    r.add_post(f"{a}/owner/ads/switch", ads_switch)
