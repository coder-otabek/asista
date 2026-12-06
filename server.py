"""ASISTA backend: jonli dars nutqini AI orqali doska vizuallariga aylantiradi.

Groq (OpenAI-mos API): LLM — tahlil, xulosa, qidiruv, reja; Whisper — nutqni matnga.
Akkauntlar (cookie sessiya), har oʻqituvchining darslari alohida.
Talabalar uchun ochiq yoʻllar: /asista/s/<token> (saqlangan dars) va /asista/l/<kod> (jonli efir, SSE).
Barcha yoʻllar /asista/ ostida (ngrok shu yoʻlni shu serverga yoʻnaltiradi).
"""
import asyncio
import contextlib
import contextvars
import hashlib
import hmac
import json
import logging
import re
import os
import secrets
import sqlite3
import sys
import time
from collections import defaultdict, deque
from pathlib import Path

import aiohttp
from aiohttp import web
import mimetypes
mimetypes.add_type("application/vnd.android.package-archive", ".apk")

import control
import materials as mats
from prompts import ANALYZE_SYS, FINISH_SYS, PLAN_SYS, POLL_SYS, PREP_SYS, REPLY_SYS, SEARCH_SYS

BASE = Path(__file__).resolve().parent
WWW = BASE / "www" / "asista"
DB_PATH = BASE / "data" / "asista.db"


def _load_env():
    env = BASE / ".env"
    if env.exists():
        for line in env.read_text().splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                k, v = line.split("=", 1)
                os.environ.setdefault(k.strip(), v.strip())


_load_env()
GROQ_KEY = os.environ.get("GROQ_API_KEY", "")
LLM_MODEL = os.environ.get("LLM_MODEL", "openai/gpt-oss-120b")
STT_MODEL = os.environ.get("STT_MODEL", "whisper-large-v3")
# nutqni tanish: "local" — /opt/asr xizmati (oʻzbekchaga oʻqitilgan Whisper, serverning oʻzida); "groq" — eski yoʻl
STT_PROVIDER = os.environ.get("STT_PROVIDER", "local")
STT_URL = os.environ.get("STT_URL", "http://127.0.0.1:8131/stt")
PORT = int(os.environ.get("PORT", "8096"))
GROQ_URL = "https://api.groq.com/openai/v1"
# matn AI: "groq" (hozirgi) yoki "ollama" (serverning oʻzida, masalan LLM_MODEL=qwen3:8b) — faqat .env da almashtiriladi
LLM_PROVIDER = os.environ.get("LLM_PROVIDER", "groq")
OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434")
COOKIE = "asista_sid"
SESSION_DAYS = 30

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("asista")

# ---------------- DB ----------------
SCHEMA = """
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  login TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pw TEXT NOT NULL,
  created REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  created REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS lessons(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  topic TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  created REAL NOT NULL,
  dur_sec INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL DEFAULT '',
  keywords TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT '[]',
  quiz TEXT NOT NULL DEFAULT '[]',
  feedback TEXT NOT NULL DEFAULT '[]',
  transcript TEXT NOT NULL DEFAULT '',
  visuals INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS kv(
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL,
  updated REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS plans(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, topic TEXT NOT NULL, subject TEXT NOT NULL DEFAULT '',
  created REAL NOT NULL, updated REAL NOT NULL, used REAL, data TEXT NOT NULL DEFAULT '{}');
CREATE INDEX IF NOT EXISTS plans_user ON plans(user_id, updated);
CREATE TABLE IF NOT EXISTS materials(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  chars INTEGER NOT NULL,
  created REAL NOT NULL,
  chunks TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS notes(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sid TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  teacher_id INTEGER NOT NULL,
  code TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT '',
  board TEXT NOT NULL DEFAULT '{}',
  lines TEXT NOT NULL DEFAULT '[]',
  audio TEXT,
  audio_mime TEXT,
  dur INTEGER NOT NULL DEFAULT 0,
  created REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS messages(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  note_id INTEGER NOT NULL,
  teacher_id INTEGER NOT NULL,
  sid TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL,
  created REAL NOT NULL,
  reply TEXT,
  replied REAL,
  seen INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS groups(
  id INTEGER PRIMARY KEY AUTOINCREMENT, owner INTEGER NOT NULL, name TEXT NOT NULL, subject TEXT NOT NULL DEFAULT '',
  code TEXT NOT NULL UNIQUE, members_only INTEGER NOT NULL DEFAULT 1, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS group_members(group_id INTEGER NOT NULL, user_id INTEGER NOT NULL, joined REAL NOT NULL, PRIMARY KEY(group_id, user_id));
CREATE TABLE IF NOT EXISTS schedule(id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, title TEXT NOT NULL, start REAL NOT NULL,
  dur_min INTEGER NOT NULL DEFAULT 80, notified INTEGER NOT NULL DEFAULT 0, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '', link TEXT NOT NULL DEFAULT '', created REAL NOT NULL, read INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS push_subs(endpoint TEXT PRIMARY KEY, user_id INTEGER NOT NULL, data TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS verify_codes(user_id INTEGER NOT NULL, kind TEXT NOT NULL, target TEXT NOT NULL, code_hash TEXT NOT NULL,
  expires REAL NOT NULL, tries INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, kind));
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY AUTOINCREMENT, teacher_id INTEGER NOT NULL, sid TEXT NOT NULL, sender TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, note_id INTEGER, created REAL NOT NULL, seen INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS chat_pair ON chat(teacher_id, sid, id);
CREATE TABLE IF NOT EXISTS attempts(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lesson_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  score INTEGER NOT NULL,
  total INTEGER NOT NULL,
  answers TEXT NOT NULL,
  created REAL NOT NULL
);
"""
# eski bazaga qoʻshiladigan ustunlar
MIGRATE = [("users", "role", "TEXT NOT NULL DEFAULT 'teacher'"), ("users", "email", "TEXT"), ("users", "blocked", "INTEGER NOT NULL DEFAULT 0"), ("users", "email_verified", "INTEGER NOT NULL DEFAULT 0"),
           ("users", "phone", "TEXT"), ("notifications", "ref", "TEXT"), ("users", "phone_verified", "INTEGER NOT NULL DEFAULT 0"), ("users", "avatar", "TEXT"), ("lessons", "user_id", "INTEGER"), ("lessons", "board", "TEXT NOT NULL DEFAULT '{}'"),
           ("lessons", "share", "TEXT"), ("lessons", "homework", "TEXT NOT NULL DEFAULT '[]'"),
           ("lessons", "attendance", "TEXT NOT NULL DEFAULT '[]'"), ("attempts", "sid", "TEXT"), ("materials", "temp", "INTEGER NOT NULL DEFAULT 0")]

DEFAULT_PROFILE = {
    "name": "", "title": "", "department": "", "university": "", "group": "",
    "subjects": [], "lesson_min": 80, "bio": "",
}
DEMO_PROFILE = {**DEFAULT_PROFILE, "name": "Dilshod Karimov", "title": "Dotsent", "department": "Iqtisodiyot kafedrasi",
                "group": "2-kurs", "subjects": ["Mikroiqtisodiyot", "Makroiqtisodiyot"]}
PROFILE_LIMITS = {"name": 60, "title": 60, "department": 80, "university": 100, "group": 40, "bio": 2000}


@contextlib.contextmanager
def db():
    """Ulanish blok tugashi bilan yopiladi: sqlite3 ning oʻz `with` i faqat commit/rollback qiladi, fayl esa ochiq qolib ketardi."""
    con = sqlite3.connect(DB_PATH, timeout=10)
    con.row_factory = sqlite3.Row
    try:
        with con:
            yield con
    finally:
        con.close()


def hash_pw(pw: str, salt: bytes | None = None) -> str:
    salt = salt or secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt, 200_000)
    return f"pbkdf2${salt.hex()}${dk.hex()}"


def check_pw(pw: str, stored: str) -> bool:
    try:
        _, salt, dk = stored.split("$")
        return hmac.compare_digest(hash_pw(pw, bytes.fromhex(salt)).split("$")[2], dk)
    except ValueError:
        return False


DUMMY_HASH = hash_pw("dummy-password")  # login yoʻq boʻlsa ham bir xil vaqt sarflash uchun


def init_db():
    """Jadval yaratadi; eski (akkauntsiz) maʼlumotlarni demo akkauntga oʻtkazadi."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with db() as con:
        con.executescript(SCHEMA)
        for table, col, typ in MIGRATE:
            cols = {r[1] for r in con.execute(f"PRAGMA table_info({table})")}
            if col not in cols:
                con.execute(f"ALTER TABLE {table} ADD COLUMN {col} {typ}")
        con.execute("CREATE UNIQUE INDEX IF NOT EXISTS lessons_share ON lessons(share)")
        for (lid,) in con.execute("SELECT id FROM lessons WHERE share IS NULL").fetchall():
            con.execute("UPDATE lessons SET share=? WHERE id=?", (secrets.token_urlsafe(9), lid))
        orphans = con.execute("SELECT COUNT(*) FROM lessons WHERE user_id IS NULL").fetchone()[0]
        if orphans and not con.execute("SELECT 1 FROM users WHERE login='demo'").fetchone():
            pw = secrets.token_urlsafe(6)
            new_uid = con.execute("INSERT INTO users(login,pw,created) VALUES('demo',?,?)", (hash_pw(pw), time.time())).lastrowid
            con.execute("UPDATE lessons SET user_id=? WHERE user_id IS NULL", (new_uid,))
            for key in ("profile", "prep"):
                con.execute("UPDATE kv SET k=? WHERE k=?", (f"{key}:{new_uid}", key))
            if not con.execute("SELECT 1 FROM kv WHERE k=?", (f"profile:{new_uid}",)).fetchone():
                con.execute("INSERT INTO kv(k,v,updated) VALUES(?,?,?)", (f"profile:{new_uid}", json.dumps(DEMO_PROFILE, ensure_ascii=False), time.time()))
            pfile = BASE / "data" / "demo_password.txt"
            pfile.write_text(f"login: demo\nparol: {pw}\n")
            os.chmod(pfile, 0o600)
            log.info("Demo akkaunt yaratildi (parol data/demo_password.txt da)")
        con.execute("DELETE FROM sessions WHERE created < ?", (time.time() - SESSION_DAYS * 86400,))
        for uid_, lg in con.execute("SELECT id, login FROM users WHERE email IS NULL AND login LIKE '%@%.%'").fetchall():
            con.execute("UPDATE users SET email=? WHERE id=?", (lg, uid_))


def kv_get(key, default=None):
    with db() as con:
        r = con.execute("SELECT v, updated FROM kv WHERE k=?", (key,)).fetchone()
    return (json.loads(r["v"]), r["updated"]) if r else (default, None)


def kv_set(key, value):
    with db() as con:
        con.execute("INSERT INTO kv(k,v,updated) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated=excluded.updated",
                    (key, json.dumps(value, ensure_ascii=False), time.time()))


def profile_of(user_id):
    prof, _ = kv_get(f"profile:{user_id}", {})
    return {**DEFAULT_PROFILE, **(prof or {})}


def row_to_lesson(r, full=False):
    d = {
        "id": r["id"], "topic": r["topic"], "subject": r["subject"], "created": r["created"],
        "dur_sec": r["dur_sec"], "summary": r["summary"], "keywords": json.loads(r["keywords"]),
        "visuals": r["visuals"], "share": r["share"], "present": len(json.loads(r["attendance"])),
    }
    if full:
        d.update(notes=json.loads(r["notes"]), quiz=json.loads(r["quiz"]), feedback=json.loads(r["feedback"]),
                 transcript=r["transcript"], board=json.loads(r["board"] or "{}"),
                 homework=json.loads(r["homework"]), attendance=json.loads(r["attendance"]))
    return d


# ---------------- helpers ----------------
_hits: dict[str, deque] = defaultdict(deque)


def client_ip(request):
    # X-Asista-Client-IP ni faqat ngrok oʻzi qoʻyadi (mijoz yuborganini traffic policy oʻchiradi).
    # X-Forwarded-For ga ishonmaymiz: ngrok uni mijozdan oʻzgartirmasdan uzatadi.
    return request.headers.get("X-Asista-Client-IP") or request.remote or "?"


_hits_gc = [0.0]


def limited(request, per_min=40, bucket="", key=None):
    """Daqiqalik cheklov. key berilsa (talaba sid, oʻqituvchi id) shu boʻyicha, aks holda IP boʻyicha."""
    now = time.time()
    if now - _hits_gc[0] > 300:
        _hits_gc[0] = now
        for k in [k for k, q in _hits.items() if not q or now - q[-1] > 120]:
            del _hits[k]
    key = bucket + (str(key) if key is not None else client_ip(request))
    q = _hits[key]
    while q and now - q[0] > 60:
        q.popleft()
    if len(q) >= per_min:
        return True
    q.append(now)
    return False


def err(msg, status=400):
    return web.json_response({"error": msg}, status=status)


def http_err(cls, msg):
    return cls(text=json.dumps({"error": msg}), content_type="application/json")


async def body(request):
    try:
        b = await request.json()
    except Exception:
        raise http_err(web.HTTPBadRequest, "JSON notoʻgʻri")
    return b if isinstance(b, dict) else {}


def uid(request) -> int:
    return request["user_id"]


# ---------------- Groq ----------------
class AIError(Exception):
    pass


LANG = contextvars.ContextVar("lang", default="uz")
LANGS = ("uz", "ru", "en")
LANG_RULE = {"ru": "\nВАЖНО: весь текст в значениях JSON пиши на русском языке (ключи не меняй).",
             "en": "\nIMPORTANT: write all text values of the JSON in English (do not change keys)."}
_TR = {"t": 0, "d": {}}


def tr_text(lang, s):
    """Server matnini (bildirishnoma) foydalanuvchi tiliga: i18n/tr.json lugʻati boʻyicha, toʻliq yoki boʻlaklab."""
    if lang not in ("ru", "en") or not s:
        return s
    path = BASE / "i18n" / "tr.json"
    try:
        mt = path.stat().st_mtime
        if mt != _TR["t"]:
            raw = json.loads(path.read_text())
            _TR["d"] = {l: {k: v[l] for k, v in raw.items() if v.get(l)} for l in ("ru", "en")}
            _TR["t"] = mt
    except (OSError, ValueError):
        return s
    d = _TR["d"].get(lang, {})
    k = s.strip()
    if k in d:
        return s.replace(k, d[k])
    for frag in sorted((f for f in d if len(f) >= 5 and f in s), key=len, reverse=True):
        s = re.sub(r"(?<![A-Za-zʻʼ\u0400-\u04FF])" + re.escape(frag) + r"(?![A-Za-zʻʼ\u0400-\u04FF])", d[frag].replace("\\", "\\\\"), s)
    return s


_UZ_OG = re.compile(r"(?<=[OoGg])['‘’`´](?=[a-zA-Z])")
_UZ_TT = re.compile(r"(?<=[A-Za-z])['‘’`´](?=[a-zA-Z])")
UZ_ALIFBO = ("\nYozuv: oʻzbek tilining yangi lotin alifbosi — oʻ, gʻ harflarida faqat ʻ (U+02BB) belgisi, "
             "tutuq belgisi uchun ʼ (U+02BC): oʻqituvchi, gʻoya, maʼlumot, taʼlim. Oddiy ' yoki \\' ishlatma.")


def uz_norm(t):
    """AI/ovoz matnini yangi alifboga keltiradi: o' → oʻ, ma'lumot → maʼlumot, ortiqcha \\' ni tozalaydi."""
    if not isinstance(t, str) or not t:
        return t
    t = t.replace("\\'", "'").replace("\\’", "’")
    return _UZ_TT.sub("ʼ", _UZ_OG.sub("ʻ", t))


def uz_deep(v):
    if isinstance(v, str):
        return uz_norm(v)
    if isinstance(v, list):
        return [uz_deep(x) for x in v]
    if isinstance(v, dict):
        return {k: uz_deep(x) for k, x in v.items()}
    return v


async def llm_local(app, system, user, max_tokens, temperature):
    """Ollama (lokal). JSON rejimida; qwen3 ning "oʻylash" qismi oʻchiriladi — tezroq."""
    payload = {"model": LLM_MODEL, "stream": False, "format": "json", "keep_alive": "30m",
               "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
               "options": {"temperature": temperature, "num_predict": max_tokens, "num_ctx": 8192},
               **({"think": False} if LLM_MODEL.startswith("qwen3") else {})}
    for attempt in range(3):
        try:
            async with app["http"].post(f"{OLLAMA_URL}/api/chat", json=payload,
                                        timeout=aiohttp.ClientTimeout(total=120)) as r:
                data = await r.json(content_type=None)
                if r.status != 200:
                    raise AIError(str(data.get("error") or f"HTTP {r.status}"))
                return json.loads(data["message"]["content"])
        except (aiohttp.ClientError, asyncio.TimeoutError, json.JSONDecodeError, KeyError) as e:
            log.warning("lokal LLM xato (%s): %s", attempt, e)
            await asyncio.sleep(1)
    raise AIError("AI javob bermadi, qayta urinib koʻring")


async def llm_json(app, system, user, max_tokens=1800, temperature=0.4):
    lang = LANG.get()
    system = system + (LANG_RULE.get(lang) or UZ_ALIFBO)
    if LLM_PROVIDER == "ollama":
        res = await llm_local(app, system, user, max_tokens, temperature)
        return uz_deep(res) if lang == "uz" else res
    if not GROQ_KEY:
        raise AIError("AI kaliti sozlanmagan")
    payload = {
        "model": LLM_MODEL,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "temperature": temperature, "max_completion_tokens": max_tokens,
        "response_format": {"type": "json_object"}, "reasoning_effort": "low",
    }
    for attempt in range(4):
        try:
            async with app["http"].post(f"{GROQ_URL}/chat/completions", json=payload,
                                        headers={"Authorization": f"Bearer {GROQ_KEY}"},
                                        timeout=aiohttp.ClientTimeout(total=40)) as r:
                data = await r.json(content_type=None)
                if r.status == 429 or r.status >= 500:
                    log.warning("LLM HTTP %s (%s)", r.status, attempt)
                    try:
                        wait = float(r.headers.get("Retry-After") or 0)
                    except ValueError:
                        wait = 0
                    await asyncio.sleep(min(12, max(wait, 1.5 * (attempt + 1))))
                    continue
                # AI buzuq JSON qaytardi — qayta soʻrash yordam beradi
                if r.status == 400 and (data.get("error") or {}).get("code") == "json_validate_failed":
                    log.warning("LLM JSON buzuq (%s)", attempt)
                    continue
                if r.status != 200:
                    raise AIError(data.get("error", {}).get("message", f"HTTP {r.status}"))
                res = json.loads(data["choices"][0]["message"]["content"])
                return uz_deep(res) if lang == "uz" else res
        except (aiohttp.ClientError, asyncio.TimeoutError, json.JSONDecodeError, KeyError) as e:
            log.warning("LLM xato (%s): %s", attempt, e)
            await asyncio.sleep(1)
    raise AIError("AI javob bermadi, qayta urinib koʻring")


def clean_quiz(items, n=8):
    quiz = []
    for q in items if isinstance(items, list) else []:
        if not isinstance(q, dict):
            continue
        opts = [str(o).strip()[:200] for o in (q.get("options") or []) if str(o).strip()][:5]
        if len(opts) < 2 or not str(q.get("q", "")).strip():
            continue
        ans = q.get("answer", 0)
        try:
            ans = int(ans)
        except (TypeError, ValueError):
            ans = 0
        quiz.append({"q": str(q["q"]).strip()[:300], "options": opts, "answer": ans if 0 <= ans < len(opts) else 0})
    return quiz[:n]


def clean_list(items, n, size):
    return [str(x).strip()[:size] for x in (items if isinstance(items, list) else []) if str(x).strip()][:n]


ALLOWED = {"definition", "example", "formula", "table", "list", "steps", "compare", "chart", "supply_demand", "image"}


def image_card(res, board):
    """AI alohida bergan "image" soʻrovini rasm kartochkasiga aylantiradi (cards ichida rasm boʻlmasa)."""
    im = res.pop("image", None) if isinstance(res, dict) else None
    cards = res.get("cards") if isinstance(res.get("cards"), list) else []
    if isinstance(im, str):
        im = {"query": im}
    if not isinstance(im, dict) or any(isinstance(c, dict) and c.get("type") == "image" for c in cards):
        return
    q, title = str(im.get("query") or "").strip()[:80], str(im.get("title") or im.get("query") or "").strip()[:80]
    if not q or title.lower() in {t.lower() for t in board}:
        return
    res["cards"] = cards + [{"type": "image", "label": "Rasm", "title": title, "query": q, "prompt": str(im.get("prompt") or "")[:400],
                             "style": str(im.get("style") or "")[:20], "text": str(im.get("text") or "")[:240]}]


def uniq_cards(cards, board):
    """Bir xil (yoki doskada allaqachon bor) sarlavhali kartochkalar takror chiqmasin."""
    key = lambda t: re.sub(r"[^\w]+", "", str(t).lower().replace("ʻ", "").replace("ʼ", "").replace("'", ""))
    seen, out = {key(t) for t in board}, []
    for c in cards:
        k = key(c.get("title", ""))
        if k and k in seen:
            continue
        seen.add(k)
        out.append(c)
    return out


def clean_cards(cards, n=3):
    out = []
    for c in cards if isinstance(cards, list) else []:
        if isinstance(c, dict) and c.get("type") in ALLOWED and (c.get("title") or c.get("type") == "supply_demand"):
            if c["type"] == "image" and not control.IMG_RE.fullmatch(str(c.get("img"))):
                continue
            if "source" in c:
                c["source"] = str(c["source"] or "")[:80]
            out.append(c)
    return out[:n]


BOARD_CARDS, BOARD_NOTES, BOARD_SIZE = 150, 150, 400_000


BOARD_SKINS = ("oddiy", "gologramma", "bor", "daftar", "toza")
BOARD_GRIDS = ("avto", "bir", "ikki", "uch", "diqqat", "konspekt")
BOARD_FONTS = ("avto", "qol", "bola", "oddiy", "kitob", "yumaloq", "kod")


def clean_layout(v):
    """Oʻqituvchi tanlagan doska koʻrinishi va joylashuvi (faqat maʼlum qiymatlar)."""
    v = v if isinstance(v, dict) else {}
    skin, grid = str(v.get("skin") or ""), str(v.get("grid") or "")
    font = str(v.get("font") or "")
    return {"skin": skin if skin in BOARD_SKINS else "oddiy", "grid": grid if grid in BOARD_GRIDS else "avto",
            "font": font if font in BOARD_FONTS else "avto"}


def clean_board(b):
    """Doska holati: {topic, cards[], notes[], sd:{d,s,eq}|null}. Hajmi cheklangan."""
    b = b if isinstance(b, dict) else {}
    sd = b.get("sd") if isinstance(b.get("sd"), dict) else None
    try:
        sd = {"d": int(sd.get("d", 0)), "s": int(sd.get("s", 0)), "eq": bool(sd.get("eq"))} if sd else None
    except (TypeError, ValueError):
        sd = None
    board = {
        "topic": str(b.get("topic") or "")[:100],
        # uzun darsda eng yangi kartochkalar qoladi (eskilari tushadi), aks holda talabada doska qotib qolardi
        "cards": clean_cards(b.get("cards"), 1000)[-BOARD_CARDS:],
        "notes": [str(n)[:240] for n in (b.get("notes") if isinstance(b.get("notes"), list) else [])][-BOARD_NOTES:],
        "sd": sd,
        "layout": clean_layout(b.get("layout")),
    }
    while board["cards"] and len(json.dumps(board, ensure_ascii=False)) > BOARD_SIZE:
        board["cards"] = board["cards"][len(board["cards"]) // 8 + 1:]
    return board


# ---------------- auth ----------------
def set_session(request, resp, user_id):
    token = secrets.token_urlsafe(32)
    with db() as con:
        con.execute("INSERT INTO sessions(token,user_id,created) VALUES(?,?,?)", (token, user_id, time.time()))
    https = request.headers.get("X-Forwarded-Proto", request.scheme) == "https"
    resp.set_cookie(COOKIE, token, max_age=SESSION_DAYS * 86400, httponly=True, samesite="Lax", secure=https, path="/asista")
    return resp


def me_payload(user_id):
    with db() as con:
        u = con.execute("SELECT id, login, role FROM users WHERE id=?", (user_id,)).fetchone()
    prof = profile_of(user_id)
    out = {"id": u["id"], "login": u["login"], "role": u["role"], "profile": prof, "owner": user_id in control.owners(), **account_payload(user_id)}
    if u["role"] == "student":
        out["sid"] = prof.get("sid")
    return out


async def register(request):
    if limited(request, 5, "reg"):
        return err("Juda koʻp urinish, bir daqiqadan keyin qayta urining", 429)
    b = await body(request)
    login_ = str(b.get("login", "")).strip().lower()
    pw = str(b.get("password", ""))
    name = str(b.get("name", "")).strip()[:60]
    if not (3 <= len(login_) <= 64) or not all(c.isascii() and (c.isalnum() or c in "._-@+") for c in login_):
        return err("Login yoki email 3-64 belgi boʻlsin: lotin harflari, raqam va . _ - @ belgilari")
    if len(pw) < 6:
        return err("Parol kamida 6 belgi boʻlsin")
    if not name:
        return err("Ism familiyangizni yozing")
    try:
        with db() as con:
            user_id = con.execute("INSERT INTO users(login,pw,created) VALUES(?,?,?)", (login_, await asyncio.to_thread(hash_pw, pw), time.time())).lastrowid
    except sqlite3.IntegrityError:
        return err("Bu login band, boshqasini tanlang")
    # login email yoki telefon boʻlsa — profilda kontakt sifatida ham turadi
    with db() as con:
        if EMAIL_RE.match(login_):
            con.execute("UPDATE users SET email=? WHERE id=?", (login_, user_id))
        elif norm_phone(login_) and re.fullmatch(r"[+\d]{9,16}", login_):
            con.execute("UPDATE users SET phone=? WHERE id=?", (norm_phone(login_), user_id))
    role = "student" if b.get("role") == "student" else "teacher"
    prof = {**DEFAULT_PROFILE, "name": name, "department": str(b.get("department", "")).strip()[:80]}
    if role == "student":
        prof["sid"] = "a" + secrets.token_hex(12)  # talaba sahifalari uchun doimiy identifikator (barcha qurilmalarda bir xil)
        prof["group"] = str(b.get("group", "")).strip()[:40]
        with db() as con:
            con.execute("UPDATE users SET role='student' WHERE id=?", (user_id,))
    kv_set(f"profile:{user_id}", prof)
    return set_session(request, web.json_response(me_payload(user_id)), user_id)


async def login(request):
    if limited(request, 10, "login"):
        return err("Juda koʻp urinish, bir daqiqadan keyin qayta urining", 429)
    b = await body(request)
    with db() as con:
        ident = str(b.get("login", "")).strip().lower()
        ph = norm_phone(ident) if re.fullmatch(r"[+\d\s()-]{9,20}", ident) else ""
        # login, tasdiqlangan email yoki tasdiqlangan telefon raqami bilan kirish
        u = con.execute("SELECT id, pw, blocked FROM users WHERE login=? OR (email=? AND email_verified=1) OR (phone=? AND phone_verified=1 AND ?!='')",
                        (ident, ident, ph, ph)).fetchone()
    ok = await asyncio.to_thread(check_pw, str(b.get("password", "")), u["pw"] if u else DUMMY_HASH)
    if not u or not ok:
        return err("Login yoki parol notoʻgʻri", 401)
    if u["blocked"]:
        return err("Akkauntingiz bloklangan. Rahbariyatga murojaat qiling", 403)
    return set_session(request, web.json_response(me_payload(u["id"])), u["id"])


async def logout(request):
    token = request.cookies.get(COOKIE)
    if token:
        with db() as con:
            con.execute("DELETE FROM sessions WHERE token=?", (token,))
    resp = web.json_response({"ok": True})
    resp.del_cookie(COOKIE, path="/asista")
    return resp


async def me(request):
    return web.json_response(me_payload(uid(request)))


async def claim_device(request):
    """Talaba akkauntga kirganda, shu qurilmada akkauntsiz saqlangan narsalar akkauntga oʻtkaziladi."""
    me_ = me_payload(uid(request))
    if me_["role"] != "student" or not me_.get("sid"):
        return err("Faqat talaba akkaunti uchun")
    b = await body(request)
    old = str(b.get("sid", ""))
    if not SID_RE.match(old) or old == me_["sid"]:
        return web.json_response({"moved": 0})
    new = me_["sid"]
    with db() as con:
        n = con.execute("UPDATE notes SET sid=? WHERE sid=?", (new, old)).rowcount
        con.execute("UPDATE messages SET sid=? WHERE sid=?", (new, old))
        con.execute("UPDATE attempts SET sid=? WHERE sid=?", (new, old))
        for r in con.execute("SELECT id, attendance FROM lessons WHERE attendance LIKE ?", (f'%"sid": "{old}"%',)).fetchall():
            con.execute("UPDATE lessons SET attendance=? WHERE id=?", (r["attendance"].replace(f'"sid": "{old}"', f'"sid": "{new}"'), r["id"]))
    return web.json_response({"moved": n})


async def student_profile(request):
    """Talaba oʻz ismi va guruhini oʻzgartiradi."""
    me_ = me_payload(uid(request))
    if me_["role"] != "student":
        return err("Faqat talaba akkaunti uchun", 403)
    b = await body(request)
    prof = profile_of(uid(request))
    name = str(b.get("name", prof["name"])).strip()[:60]
    if len(name) < 2:
        return err("Ism familiyangizni yozing")
    prof["name"], prof["group"] = name, str(b.get("group", prof.get("group", ""))).strip()[:40]
    kv_set(f"profile:{uid(request)}", prof)
    return web.json_response(me_payload(uid(request)))


async def change_password(request):
    b = await body(request)
    with db() as con:
        u = con.execute("SELECT pw FROM users WHERE id=?", (uid(request),)).fetchone()
        if not check_pw(str(b.get("old", "")), u["pw"]):
            return err("Joriy parol notoʻgʻri")
        if len(str(b.get("new", ""))) < 6:
            return err("Yangi parol kamida 6 belgi boʻlsin")
        con.execute("UPDATE users SET pw=? WHERE id=?", (hash_pw(str(b["new"])), uid(request)))
        con.execute("DELETE FROM sessions WHERE user_id=? AND token!=?", (uid(request), request.cookies.get(COOKIE, "")))
    return web.json_response({"ok": True})


# ---------------- oʻquv materiallari ----------------
_MAT_CACHE: dict[int, list] = {}


def user_docs(user_id):
    if user_id not in _MAT_CACHE:
        with db() as con:
            rows = con.execute("SELECT name, chunks FROM materials WHERE user_id=? AND temp=0", (user_id,)).fetchall()
        _MAT_CACHE[user_id] = [(r["name"], json.loads(r["chunks"])) for r in rows]
    return _MAT_CACHE[user_id]


def _sources(user_id, query, k):
    docs = user_docs(user_id)
    return [{"manba": src, "matn": ch} for src, ch in mats.search(query, docs, k, cache_key=user_id)] if docs else []


async def sources_for(user_id, query, k=3):
    if not user_docs(user_id):
        return []
    return await asyncio.get_running_loop().run_in_executor(None, _sources, user_id, query, k)


async def list_materials(request):
    with db() as con:
        rows = con.execute("SELECT id, name, size, chars, created FROM materials WHERE user_id=? AND temp=0 ORDER BY created DESC", (uid(request),)).fetchall()
    return web.json_response([dict(r) for r in rows])


async def upload_material(request):
    if limited(request, 10, "mat", key=uid(request)):
        return err("Juda koʻp yuklash, biroz kuting", 429)
    reader = await request.multipart()
    data, name, temp = None, "", 0
    async for part in reader:
        if part.name == "file" and part.filename:
            data = await part.read(decode=False)
            name = os.path.basename(part.filename)[:120]
        elif part.name == "temp":
            temp = 1 if (await part.text()).strip() == "1" else 0
    if data is None:
        return err("Fayl tanlanmagan")
    if len(data) > 15 * 1024 * 1024:
        return err("Fayl 15 MB dan katta boʻlmasin")
    with db() as con:
        # dars tayyorlash uchun yuklangan (temp) fayllar: reja tuzilgach oʻchadi; tashlab ketilganlari 1 kundan keyin
        con.execute("DELETE FROM materials WHERE user_id=? AND temp=1 AND created<?", (uid(request), time.time() - 86400))
        if con.execute("SELECT COUNT(*) FROM materials WHERE user_id=? AND temp=?", (uid(request), temp)).fetchone()[0] >= (10 if temp else 30):
            return err("Bitta dars uchun koʻpi bilan 10 ta fayl" if temp else "Koʻpi bilan 30 ta material. Keraksizlarini oʻchiring")
    try:
        text = await asyncio.get_running_loop().run_in_executor(None, mats.extract_text, name, data)
    except mats.MaterialError as e:
        return err(str(e))
    chs = mats.chunks(text)
    with db() as con:
        mid = con.execute("INSERT INTO materials(user_id,name,size,chars,created,chunks,temp) VALUES(?,?,?,?,?,?,?)",
                          (uid(request), name, len(data), len(text), time.time(), json.dumps(chs, ensure_ascii=False), temp)).lastrowid
    _MAT_CACHE.pop(uid(request), None)
    mats.drop_cache(uid(request))
    return web.json_response({"id": mid, "name": name, "size": len(data), "chars": len(text), "chunks": len(chs), "created": time.time()})


async def delete_material(request):
    with db() as con:
        con.execute("DELETE FROM materials WHERE id=? AND user_id=?", (int(request.match_info["id"]), uid(request)))
    _MAT_CACHE.pop(uid(request), None)
    mats.drop_cache(uid(request))
    return web.json_response({"ok": True})


# ---------------- oldindan tayyorlangan darslar ----------------
def drop_plan_files(user_id, ids):
    """Dars uchun yuklangan kitob/fayllar reja tuzilgach yoki reja oʻchirilganda oʻchiriladi (kutubxonadagilar emas)."""
    ids = [int(i) for i in ids or [] if str(i).isdigit()]
    if ids:
        with db() as con:
            con.execute(f"DELETE FROM materials WHERE user_id=? AND temp=1 AND id IN ({','.join('?' * len(ids))})", (user_id, *ids))


def clean_plan(b):
    """Reja: {topic, subject, goal, minutes, info, material_ids, steps:[{name,min,say,cards}], questions, homework}."""
    b = b if isinstance(b, dict) else {}

    def lst(k, n, ln=240):
        v = b.get(k)
        return [str(x)[:ln] for x in (v if isinstance(v, list) else []) if x][:n]
    steps = []
    for s in b.get("steps") if isinstance(b.get("steps"), list) else []:
        if not isinstance(s, dict) or not str(s.get("name") or "").strip():
            continue
        try:
            mn = max(0, min(240, int(s.get("min") or 0)))
        except (TypeError, ValueError):
            mn = 0
        steps.append({"name": str(s["name"]).strip()[:60], "min": mn, "say": str(s.get("say") or "")[:400],
                      "cards": clean_cards(s.get("cards"), 4)})
    try:
        minutes = max(10, min(240, int(b.get("minutes") or 0))) if b.get("minutes") else 0
    except (TypeError, ValueError):
        minutes = 0
    return {"topic": str(b.get("topic") or "").strip()[:120], "subject": str(b.get("subject") or "").strip()[:60],
            "goal": str(b.get("goal") or "")[:400], "minutes": minutes, "info": str(b.get("info") or "")[:20000],
            "material_ids": [int(x) for x in (b.get("material_ids") or []) if str(x).isdigit()][:10],
            "steps": steps[:12], "questions": lst("questions", 6), "homework": lst("homework", 4)}


def plan_row(r, full=False):
    d = json.loads(r["data"] or "{}")
    out = {"id": r["id"], "topic": r["topic"], "subject": r["subject"], "created": r["created"], "updated": r["updated"], "used": r["used"],
           "minutes": d.get("minutes") or sum(s.get("min", 0) for s in d.get("steps", [])), "steps": len(d.get("steps", [])),
           "cards": sum(len(s.get("cards", [])) for s in d.get("steps", []))}
    if full:
        out.update(d, id=r["id"], topic=r["topic"], subject=r["subject"])
    return out


def own_plan(request):
    with db() as con:
        r = con.execute("SELECT * FROM plans WHERE id=? AND user_id=?", (int(request.match_info["id"]), uid(request))).fetchone()
    if not r:
        raise http_err(web.HTTPNotFound, "Reja topilmadi")
    return r


async def plan_ai(request, p):
    """Bosqichlar va har bosqich kartochkalarini AI tayyorlaydi (tanlangan materiallar va ustoz matni asosida)."""
    u = uid(request)
    prof = profile_of(u)
    minutes = p["minutes"] or prof["lesson_min"]
    query = " ".join([p["topic"], p["subject"], p["info"][:600]])
    src = []
    if p["material_ids"]:
        with db() as con:
            rows = con.execute(f"SELECT name, chunks FROM materials WHERE user_id=? AND id IN ({','.join('?' * len(p['material_ids']))})",
                               (u, *p["material_ids"])).fetchall()
        docs = [(r["name"], json.loads(r["chunks"])) for r in rows]
        if docs:
            hits = await asyncio.get_running_loop().run_in_executor(None, lambda: mats.search(query, docs, 8))
            # mavzu soʻzlari topilmasa ham kitob boshidan parcha beramiz
            src = [{"manba": a, "matn": b} for a, b in hits] or [{"manba": n, "matn": c} for n, chs in docs for c in chs[:2]][:6]
    else:
        src = await sources_for(u, query, k=5)
    user = json.dumps({"mavzu": p["topic"], "fan": p["subject"] or ", ".join(prof["subjects"]), "dars_davomiyligi_daqiqa": minutes,
                       **({"ustoz_malumoti": p["info"][:12000]} if p["info"].strip() else {}),
                       **({"manba_parchalar": src} if src else {})}, ensure_ascii=False)
    res = await llm_json(request.app, PLAN_SYS, user, max_tokens=6000)
    steps = res.get("steps") if isinstance(res.get("steps"), list) else []
    for st in steps:
        for c in st.get("cards") or [] if isinstance(st, dict) else []:
            if isinstance(c, dict) and str(c.get("source", "")).strip().lower().replace("ʼ", "").replace("'", "") in ("ustoz_malumoti", "ustoz malumoti"):
                c["source"] = "Ustoz maʼlumoti"
    await asyncio.gather(*(control.add_images(request.app, s) for s in steps if isinstance(s, dict)))
    return clean_plan({**p, "topic": p["topic"] or res.get("topic"), "subject": p["subject"] or res.get("subject"), "goal": res.get("goal"),
                       "minutes": minutes, "steps": steps, "questions": res.get("questions"), "homework": res.get("homework")})


async def list_plans(request):
    with db() as con:
        rows = con.execute("SELECT * FROM plans WHERE user_id=? ORDER BY COALESCE(used, 0) > 0, updated DESC", (uid(request),)).fetchall()
    return web.json_response([plan_row(r) for r in rows])


async def get_plan(request):
    return web.json_response(plan_row(own_plan(request), True))


async def make_plan(request):
    if limited(request, 6, "plan", key=uid(request)):
        return err("Juda koʻp soʻrov, biroz kuting", 429)
    p = clean_plan(await body(request))
    if not p["topic"]:
        return err("Dars mavzusini yozing")
    with db() as con:
        if con.execute("SELECT COUNT(*) FROM plans WHERE user_id=?", (uid(request),)).fetchone()[0] >= 100:
            return err("Koʻpi bilan 100 ta reja. Eskilarini oʻchiring")
    try:
        p = await plan_ai(request, p)
    except AIError as e:
        return err(str(e), 502)
    if not p["steps"]:
        return err("AI reja tuza olmadi, qayta urinib koʻring", 502)
    files, p["material_ids"] = p["material_ids"], []
    now = time.time()
    with db() as con:
        pid = con.execute("INSERT INTO plans(user_id,topic,subject,created,updated,data) VALUES(?,?,?,?,?,?)",
                          (uid(request), p["topic"], p["subject"], now, now, json.dumps(p, ensure_ascii=False))).lastrowid
        r = con.execute("SELECT * FROM plans WHERE id=?", (pid,)).fetchone()
    drop_plan_files(uid(request), files)
    return web.json_response(plan_row(r, True))


async def edit_plan(request):
    r = own_plan(request)
    b = await body(request)
    old = json.loads(r["data"] or "{}")
    if b.get("regen"):
        if limited(request, 6, "plan", key=uid(request)):
            return err("Juda koʻp soʻrov, biroz kuting", 429)
        try:
            p = await plan_ai(request, clean_plan({**old, **{k: v for k, v in b.items() if k != "steps"}}))
            drop_plan_files(uid(request), p["material_ids"])
            p["material_ids"] = []
        except AIError as e:
            return err(str(e), 502)
    elif b.get("used"):
        with db() as con:
            con.execute("UPDATE plans SET used=? WHERE id=?", (time.time(), r["id"]))
        return web.json_response({"ok": True})
    else:
        p = clean_plan({**old, **b})
    if not p["topic"] or not p["steps"]:
        return err("Mavzu va kamida bitta bosqich kerak")
    with db() as con:
        con.execute("UPDATE plans SET topic=?, subject=?, updated=?, data=? WHERE id=?",
                    (p["topic"], p["subject"], time.time(), json.dumps(p, ensure_ascii=False), r["id"]))
        r = con.execute("SELECT * FROM plans WHERE id=?", (r["id"],)).fetchone()
    return web.json_response(plan_row(r, True))


async def delete_plan(request):
    r = own_plan(request)
    with db() as con:
        con.execute("DELETE FROM plans WHERE id=?", (r["id"],))
    drop_plan_files(uid(request), json.loads(r["data"] or "{}").get("material_ids"))
    return web.json_response({"ok": True})


# ---------------- AI handlers ----------------
async def health(request):
    return web.json_response({"ok": True, "ai": LLM_PROVIDER == "ollama" or bool(GROQ_KEY), "model": LLM_MODEL})


async def analyze(request):
    if limited(request, 60, "an", key=uid(request)):
        return err("Juda koʻp soʻrov, biroz kuting", 429)
    b = await body(request)
    text = str(b.get("text", "")).strip()[:1500]
    if len(text) < 3:
        return web.json_response({"cards": [], "notes": [], "keywords": []})
    ctx = [str(x)[:400] for x in (b.get("context") or [])][-6:]
    board = [str(x)[:80] for x in (b.get("board") or [])][-30:]
    must = bool(b.get("must"))  # oʻqituvchi yozib yuborgan matn: kartochkasiz qolmasin
    src = await sources_for(uid(request), " ".join([str(b.get("topic") or "")] + ctx[-2:] + [text]))
    user = json.dumps({"mavzu": b.get("topic") or "", "fanlar": profile_of(uid(request))["subjects"],
                       "oldingi_kontekst": ctx, "doskada_bor": board, "doska_bosh": not board, "yangi_parcha": text,
                       **({"ataylab_yuborildi": True} if must else {}),
                       **({"manba_parchalar": src} if src else {})}, ensure_ascii=False)
    try:
        res = await llm_json(request.app, ANALYZE_SYS, user, max_tokens=2000)
        image_card(res, board)
        await control.add_images(request.app, res)
        # mavzu eʼlon qilindi-yu, doska boʻsh qoldi: AI dan aniq soʻraymiz
        if must and not clean_cards(res.get("cards")):
            again = json.dumps({"vazifa": "Oʻqituvchi shu matnni doskaga chizish uchun ataylab yubordi. Kamida 1 ta kartochka qaytar (savol boʻlsa javobini). "
                                          "cards boʻsh boʻlmasin.", "mavzu": b.get("topic") or "", "ataylab_yuborildi": True, "yangi_parcha": text,
                                **({"manba_parchalar": src} if src else {})}, ensure_ascii=False)
            res2 = await llm_json(request.app, ANALYZE_SYS, again, max_tokens=2000)
            image_card(res2, board)
            await control.add_images(request.app, res2)
            res["cards"] = res2.get("cards") or []
            res["notes"] = res.get("notes") or res2.get("notes") or []
        elif not board and not clean_cards(res.get("cards")) and str(res.get("topic", "")).strip():
            retry = json.dumps({"vazifa": f"Doska boʻsh. «{res['topic']}» mavzusi boshlandi. Shu mavzu uchun 2 ta boshlangʻich kartochka chiz "
                                          "(masalan taʼrif va bosqichlar yoki sxema).", "yangi_parcha": text,
                                **({"manba_parchalar": src} if src else {})}, ensure_ascii=False)
            res2 = await llm_json(request.app, ANALYZE_SYS, retry, max_tokens=1600)
            image_card(res2, board)
            await control.add_images(request.app, res2)
            res["cards"] = res2.get("cards") or []
            res["notes"] = res.get("notes") or res2.get("notes") or []
            res["keywords"] = res.get("keywords") or res2.get("keywords") or []
    except AIError as e:
        return err(str(e), 502)
    return web.json_response({
        "topic": str(res.get("topic", ""))[:80], "subject": str(res.get("subject", ""))[:60],
        # 3 ta oddiy kartochka + 1 ta rasm (rasm limitga uchib ketmasin)
        # yozib yuborilgan fikr — ixcham: 2 tagacha kartochka + rasm; nutq boʻlagi — 3 tagacha + rasm
        "cards": uniq_cards([c for c in clean_cards(res.get("cards"), 10) if c["type"] != "image"][:2 if must else 3] + [c for c in clean_cards(res.get("cards"), 10) if c["type"] == "image"][:1], board),
        "notes": [str(n)[:240] for n in (res.get("notes") or [])][:2],
        "keywords": [str(k)[:40] for k in (res.get("keywords") or [])][:4],
    })


async def finish(request):
    if limited(request, 10, "fin", key=uid(request)):
        return err("Juda koʻp soʻrov", 429)
    b = await body(request)
    transcript = str(b.get("transcript", ""))[-12000:]
    notes = [str(n)[:240] for n in (b.get("notes") or [])][:30]
    board = [str(x)[:80] for x in (b.get("board") or [])][:40]
    if not transcript.strip() and not notes:
        return err("Dars matni boʻsh")
    src = await sources_for(uid(request), " ".join([str(b.get("topic") or "")] + notes + board), k=4)
    user = json.dumps({"mavzu": b.get("topic") or "", "transkript": transcript, "doska": board, "muhim_fikrlar": notes,
                       **({"manba_parchalar": src} if src else {})}, ensure_ascii=False)
    try:
        res = await llm_json(request.app, FINISH_SYS, user, max_tokens=2500)
    except AIError as e:
        return err(str(e), 502)
    quiz = clean_quiz(res.get("quiz"))
    return web.json_response({
        "topic": str(res.get("topic") or b.get("topic") or "Jonli dars")[:80],
        "subject": str(res.get("subject") or b.get("subject") or "")[:60],
        "summary": str(res.get("summary", ""))[:3000],
        "keywords": [str(k)[:40] for k in (res.get("keywords") or [])][:10],
        "quiz": quiz,
        "homework": clean_list(res.get("homework"), 5, 300),
        "feedback": [f for f in (res.get("feedback") or []) if isinstance(f, dict)][:4],
        "notes": notes, "transcript": transcript,
        "dur_sec": int(b.get("dur_sec") or 0), "visuals": int(b.get("visuals") or len(board)),
    })


async def search(request):
    if limited(request, 20, "q", key=uid(request)):
        return err("Juda koʻp soʻrov", 429)
    b = await body(request)
    q = str(b.get("q", "")).strip()[:300]
    if not q:
        return err("Savol boʻsh")
    with db() as con:
        rows = con.execute("SELECT * FROM lessons WHERE user_id=? ORDER BY created DESC LIMIT 200", (uid(request),)).fetchall()
    if not rows:
        return web.json_response({"answer": "Hali saqlangan dars yoʻq. Jonli darsni tugatib saqlang, keyin shu yerdan qidirasiz.", "lessons": []})
    items = [{"id": r["id"], "mavzu": r["topic"], "konspekt": r["summary"][:500], "kalit": json.loads(r["keywords"])} for r in rows]
    try:
        res = await llm_json(request.app, SEARCH_SYS, json.dumps({"savol": q, "darslar": items}, ensure_ascii=False), 700)
    except AIError as e:
        return err(str(e), 502)
    by_id = {r["id"]: row_to_lesson(r) for r in rows}
    ids = [i for i in (res.get("ids") or []) if isinstance(i, int) and i in by_id][:5]
    return web.json_response({"answer": str(res.get("answer", ""))[:1200], "lessons": [by_id[i] for i in ids]})


STT_LANG = {"uz-UZ": "uz", "ru-RU": "ru", "en-US": "en"}
STT_JUNK = {"", "rahmat", "subtitr", "продолжение следует", "thank you", "спасибо", "субтитры"}


async def stt_local(app, audio, ctype, lang, prompt):
    """Lokal asr xizmati (127.0.0.1:8131). Matn yoki xato boʻlsa None."""
    form = aiohttp.FormData()
    form.add_field("audio", audio, filename="chunk", content_type=ctype.split(";")[0])
    form.add_field("lang", lang)
    if prompt:
        form.add_field("prompt", prompt)
    try:
        async with app["http"].post(STT_URL, data=form, timeout=aiohttp.ClientTimeout(total=60)) as r:
            data = await r.json(content_type=None)
            if r.status != 200:
                log.warning("asr HTTP %s: %s", r.status, data)
                return None
    except (aiohttp.ClientError, asyncio.TimeoutError, json.JSONDecodeError) as e:
        log.warning("asr xizmati javob bermadi: %s", e)
        return None
    return (data.get("text") or "").strip()


async def stt(request):
    if limited(request, 40, "stt", key=uid(request)):
        return err("Juda koʻp soʻrov", 429)
    if STT_PROVIDER != "local" and not GROQ_KEY:
        return err("AI kaliti sozlanmagan", 503)
    reader = await request.multipart()
    audio, lang, prompt, ctype = None, "uz", "", "audio/webm"
    async for part in reader:
        if part.name == "audio":
            audio = await part.read(decode=False)
            ctype = part.headers.get("Content-Type", "audio/webm")
        elif part.name == "lang":
            lang = STT_LANG.get((await part.text()).strip(), "uz")
        elif part.name == "prompt":
            prompt = (await part.text())[:400]
    if not audio or len(audio) < 2000:
        return web.json_response({"text": ""})
    if STT_PROVIDER == "local":
        text = await stt_local(request.app, audio, ctype, lang, prompt)
        if text is None:
            return err("Nutqni tanib boʻlmadi", 502)
        if lang == "uz":
            text = uz_norm(text)
        if text.lower().strip(" .!") in STT_JUNK:
            text = ""
        return web.json_response({"text": text[:1].upper() + text[1:]})
    ext = "ogg" if "ogg" in ctype else "mp4" if "mp4" in ctype else "webm"
    form = aiohttp.FormData()
    form.add_field("file", audio, filename=f"chunk.{ext}", content_type=ctype.split(";")[0])
    for k, v in (("model", STT_MODEL), ("language", lang), ("response_format", "json"), ("temperature", "0")):
        form.add_field(k, v)
    if lang == "uz":  # Whisper lotin yozuvi va oʻzbekcha imloga moslashsin
        prompt = ("Oʻzbek tilidagi dars. " + prompt)[:400]
    if prompt:
        form.add_field("prompt", prompt)
    try:
        async with request.app["http"].post(f"{GROQ_URL}/audio/transcriptions", data=form,
                                            headers={"Authorization": f"Bearer {GROQ_KEY}"},
                                            timeout=aiohttp.ClientTimeout(total=40)) as r:
            data = await r.json(content_type=None)
            if r.status != 200:
                return err(data.get("error", {}).get("message", "Nutqni tanib boʻlmadi"), 502)
    except (aiohttp.ClientError, asyncio.TimeoutError):
        return err("Nutqni tanib boʻlmadi", 502)
    text = (data.get("text") or "").strip()
    if lang == "uz":
        text = uz_norm(text)
    if text.lower().strip(" .!") in STT_JUNK:
        text = ""
    return web.json_response({"text": text})


# ---------------- lessons ----------------
def own_lesson(request):
    with db() as con:
        r = con.execute("SELECT * FROM lessons WHERE id=? AND user_id=?", (int(request.match_info["id"]), uid(request))).fetchone()
    if not r:
        raise http_err(web.HTTPNotFound, "Dars topilmadi")
    return r


async def save_lesson(request):
    b = await body(request)
    if not str(b.get("topic", "")).strip():
        return err("Mavzu kerak")
    board = clean_board(b.get("board"))
    # davomat faqat serverdagi efirdan olinadi (oʻqituvchining oʻz efiri boʻlsa)
    attendance = []
    room = LIVE.get(str(b.get("live_code", "")).upper())
    if room and room["uid"] == uid(request):
        attendance = sorted(({"name": v["name"], "t": v["t"], "sid": sid} for sid, v in ext(room)["attendees"].items()), key=lambda x: x["t"])
    with db() as con:
        cur = con.execute(
            "INSERT INTO lessons(user_id,topic,subject,created,dur_sec,summary,keywords,notes,quiz,feedback,transcript,visuals,board,share,homework,attendance)"
            " VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (uid(request), str(b["topic"])[:80], str(b.get("subject", ""))[:60], time.time(), int(b.get("dur_sec") or 0),
             str(b.get("summary", ""))[:3000], json.dumps(clean_list(b.get("keywords"), 12, 40), ensure_ascii=False),
             json.dumps(clean_list(b.get("notes"), 30, 240), ensure_ascii=False), json.dumps(clean_quiz(b.get("quiz")), ensure_ascii=False),
             json.dumps([{"title": str(f.get("title", ""))[:100], "text": str(f.get("text", ""))[:400], "level": "warn" if f.get("level") == "warn" else "ok"}
                         for f in (b.get("feedback") or []) if isinstance(f, dict)][:4], ensure_ascii=False), str(b.get("transcript", ""))[-12000:],
             int(b.get("visuals") or 0), json.dumps(board, ensure_ascii=False), secrets.token_urlsafe(9),
             json.dumps(clean_list(b.get("homework"), 5, 300), ensure_ascii=False), json.dumps(attendance, ensure_ascii=False)))
        r = con.execute("SELECT * FROM lessons WHERE id=?", (cur.lastrowid,)).fetchone()
    return web.json_response(row_to_lesson(r, True))


async def list_lessons(request):
    with db() as con:
        rows = con.execute("SELECT * FROM lessons WHERE user_id=? ORDER BY created DESC", (uid(request),)).fetchall()
        counts = dict(con.execute("SELECT lesson_id, COUNT(*) FROM attempts GROUP BY lesson_id").fetchall())
    return web.json_response([{**row_to_lesson(r), "attempts": counts.get(r["id"], 0)} for r in rows])


async def get_lesson(request):
    r = own_lesson(request)
    with db() as con:
        at = con.execute("SELECT name, score, total, created FROM attempts WHERE lesson_id=? ORDER BY created DESC", (r["id"],)).fetchall()
    return web.json_response({**row_to_lesson(r, True), "attempts": [dict(a) for a in at]})


async def delete_lesson(request):
    r = own_lesson(request)
    with db() as con:
        con.execute("DELETE FROM lessons WHERE id=?", (r["id"],))
        con.execute("DELETE FROM attempts WHERE lesson_id=?", (r["id"],))
    return web.json_response({"ok": True})


async def edit_lesson(request):
    r = own_lesson(request)
    b = await body(request)
    sets, vals = [], []
    for k, lim in (("topic", 80), ("subject", 60), ("summary", 3000)):
        if k in b:
            v = str(b[k] or "").strip()[:lim]
            if k == "topic" and not v:
                return err("Mavzu boʻsh boʻlmasin")
            sets.append(f"{k}=?"); vals.append(v)
    if "keywords" in b:
        kw = b["keywords"] if isinstance(b["keywords"], list) else str(b["keywords"]).split(",")
        sets.append("keywords=?"); vals.append(json.dumps(clean_list(kw, 12, 40), ensure_ascii=False))
    if "homework" in b:
        sets.append("homework=?"); vals.append(json.dumps(clean_list(b["homework"], 6, 300), ensure_ascii=False))
    if "quiz" in b:
        sets.append("quiz=?"); vals.append(json.dumps(clean_quiz(b["quiz"]), ensure_ascii=False))
    if sets:
        with db() as con:
            con.execute(f"UPDATE lessons SET {', '.join(sets)} WHERE id=?", (*vals, r["id"]))
    return await get_lesson(request)


async def export_lesson(request):
    """Davomat va test natijalari — Excel ochadigan CSV (UTF-8 BOM, ; ajratgich)."""
    import csv
    import io
    r = own_lesson(request)
    with db() as con:
        at = con.execute("SELECT name, score, total, created FROM attempts WHERE lesson_id=? ORDER BY name COLLATE NOCASE", (r["id"],)).fetchall()
    fmt = lambda ts: time.strftime("%d.%m.%Y %H:%M", time.localtime(ts))
    buf = io.StringIO()
    w0 = csv.writer(buf, delimiter=";")

    class _Safe:  # Excel formulalarini ishga tushirmaslik uchun (=, +, -, @ bilan boshlangan matn)
        @staticmethod
        def writerow(row):
            w0.writerow([("'" + c) if isinstance(c, str) and c[:1] in "=+-@\t\r" else c for c in row])
    w = _Safe
    w.writerow(["Dars", r["topic"]]); w.writerow(["Fan", r["subject"]]); w.writerow(["Sana", fmt(r["created"])]); w.writerow([])
    att = json.loads(r["attendance"])
    w.writerow([f"Davomat ({len(att)} nafar)"]); w.writerow(["№", "Ism familiya", "Ulangan vaqti"])
    for i, a in enumerate(att, 1):
        w.writerow([i, a["name"], fmt(a["t"])])
    w.writerow([]); w.writerow([f"Test natijalari ({len(at)} nafar)"]); w.writerow(["№", "Ism familiya", "Ball", "Jami", "Foiz", "Topshirgan vaqti"])
    for i, a in enumerate(at, 1):
        w.writerow([i, a["name"], a["score"], a["total"], f"{round(a['score'] / a['total'] * 100) if a['total'] else 0}%", fmt(a["created"])])
    safe = "".join(c if c.isalnum() else "_" for c in r["topic"])[:40] or "dars"
    return web.Response(body=("\ufeff" + buf.getvalue()).encode("utf-8"), content_type="text/csv", charset="utf-8",
                        headers={"Content-Disposition": f'attachment; filename="asista_{safe}.csv"'})


async def reshare_lesson(request):
    """Eski havolani bekor qilib, yangisini beradi."""
    r = own_lesson(request)
    token = secrets.token_urlsafe(9)
    with db() as con:
        con.execute("UPDATE lessons SET share=? WHERE id=?", (token, r["id"]))
    return web.json_response({"share": token})


# ---------------- profile / stats / prep ----------------
async def stats(request):
    with db() as con:
        rows = con.execute("SELECT id, topic, subject, created, dur_sec, visuals, quiz, feedback, keywords FROM lessons WHERE user_id=? ORDER BY created DESC", (uid(request),)).fetchall()
        att = con.execute("SELECT COUNT(*), COALESCE(SUM(score),0), COALESCE(SUM(total),0) FROM attempts a JOIN lessons l ON l.id=a.lesson_id WHERE l.user_id=?", (uid(request),)).fetchone()
    now = time.time()
    weeks = [0] * 8
    subjects: dict[str, int] = {}
    quiz_n = kw_n = 0
    fb_hist = []
    for r in rows:
        age = int((now - r["created"]) // (7 * 86400))
        if 0 <= age < 8:
            weeks[7 - age] += 1
        if r["subject"]:
            subjects[r["subject"]] = subjects.get(r["subject"], 0) + 1
        quiz_n += len(json.loads(r["quiz"]))
        kw_n += len(json.loads(r["keywords"]))
        fb = json.loads(r["feedback"])
        if fb:
            fb_hist.append({"id": r["id"], "topic": r["topic"], "created": r["created"], "items": fb})
    n, secs = len(rows), sum(r["dur_sec"] for r in rows)
    return web.json_response({
        "lessons": n, "visuals": sum(r["visuals"] for r in rows), "hours": round(secs / 3600, 1),
        "quiz": quiz_n, "keywords": kw_n, "avg_min": round(secs / 60 / n) if n else 0,
        "attempts": att[0], "avg_score": round(att[1] / att[2] * 100) if att[2] else None,
        "weeks": weeks, "subjects": sorted(subjects.items(), key=lambda x: -x[1]),
        "feedback": fb_hist[0]["items"] if fb_hist else [], "feedback_history": fb_hist[:10],
    })


async def get_profile(request):
    return web.json_response(profile_of(uid(request)))


async def put_profile(request):
    b = await body(request)
    prof = profile_of(uid(request))
    for k, lim in PROFILE_LIMITS.items():
        if k in b:
            prof[k] = str(b[k] or "").strip()[:lim]
    if not prof["name"]:
        return err("Ism boʻsh boʻlmasin")
    if "subjects" in b:
        subs = b["subjects"] if isinstance(b["subjects"], list) else str(b["subjects"]).split(",")
        prof["subjects"] = [x for x in (str(v).strip()[:50] for v in subs) if x][:8]
    if "lesson_min" in b:
        try:
            prof["lesson_min"] = max(20, min(240, int(b["lesson_min"])))
        except (TypeError, ValueError):
            return err("Dars davomiyligi son boʻlsin")
    kv_set(f"profile:{uid(request)}", prof)
    return web.json_response(prof)


async def get_prep(request):
    plan, upd = kv_get(f"prep:{uid(request)}")
    return web.json_response({"plan": plan, "updated": upd})


async def make_prep(request):
    if limited(request, 8, "prep", key=uid(request)):
        return err("Juda koʻp soʻrov, biroz kuting", 429)
    b = await body(request)
    prof = profile_of(uid(request))
    topic = str(b.get("topic", "")).strip()[:120]
    with db() as con:
        rows = con.execute("SELECT topic, subject, summary, feedback FROM lessons WHERE user_id=? ORDER BY created DESC LIMIT 5", (uid(request),)).fetchall()
    if not rows and not topic:
        return err("Hali dars yoʻq. Keyingi dars mavzusini yozing")
    user = json.dumps({
        "profil": {k: prof[k] for k in ("name", "title", "department", "subjects", "group")},
        "dars_davomiyligi_daqiqa": prof["lesson_min"], "keyingi_mavzu": topic,
        **({"manba_parchalar": src} if (src := await sources_for(uid(request), topic + " " + " ".join(r["topic"] for r in rows[:2]), k=4)) else {}),
        "songgi_darslar": [{"mavzu": r["topic"], "fan": r["subject"], "konspekt": r["summary"][:400],
                            "tavsiyalar": [f.get("text", "") for f in json.loads(r["feedback"]) if isinstance(f, dict)]} for r in rows],
    }, ensure_ascii=False)
    try:
        res = await llm_json(request.app, PREP_SYS, user, max_tokens=2000)
    except AIError as e:
        return err(str(e), 502)

    def lst(k, n):
        return [str(x)[:200] for x in (res.get(k) or []) if x][:n]
    segs = []
    for sgm in res.get("segments") or []:
        try:
            segs.append({"name": str(sgm["name"])[:60], "min": max(1, int(sgm["min"]))})
        except (KeyError, TypeError, ValueError):
            pass
    plan = {"topic": str(res.get("topic", ""))[:100], "subject": str(res.get("subject", ""))[:60],
            "goal": str(res.get("goal", ""))[:300], "review": str(res.get("review", ""))[:300],
            "segments": segs[:6], "visuals": lst("visuals", 5), "examples": lst("examples", 4),
            "checklist": [{"text": t, "done": False} for t in lst("checklist", 8)], "questions": lst("questions", 5),
            "lesson_min": prof["lesson_min"]}
    kv_set(f"prep:{uid(request)}", plan)
    return web.json_response({"plan": plan, "updated": time.time()})


async def check_prep(request):
    b = await body(request)
    key = f"prep:{uid(request)}"
    plan, _ = kv_get(key)
    if not plan:
        return err("Reja yoʻq", 404)
    try:
        plan["checklist"][int(b["i"])]["done"] = bool(b.get("done"))
    except (KeyError, IndexError, TypeError, ValueError):
        return err("Notoʻgʻri band")
    kv_set(key, plan)
    return web.json_response({"ok": True})


# ---------------- live broadcast (SSE) ----------------
LIVE: dict[str, dict] = {}
ENDED: dict[str, dict] = {}  # yakunlangan efirlar: uxlab qolgan yoki kech kelgan talaba ham "Dars yakunlandi" va konspektni olsin
ENDED_TTL = 12 * 3600


class Sub:
    """Bitta talaba oqimi. Navbat yoʻq: uygʻonganda doskaning eng oxirgi holati yuboriladi (sekin telefon eskirib qolmaydi)."""
    __slots__ = ("ev", "su", "lite", "seen", "end")

    def __init__(self, su, lite):
        self.ev, self.su, self.lite, self.seen, self.end = asyncio.Event(), su, lite, None, None
        self.ev.set()

    def close(self, why):
        self.end = why
        self.ev.set()
CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def live_save(code):
    """Efir holatini bazaga yozadi — server qayta ishga tushsa ham efir tiklanadi."""
    room = LIVE.get(code)
    if room:
        a = room.get("aud")
        aud = {"attendees": a["attendees"], "questions": a["questions"], "qid": a["qid"], "poll": a["poll"],
               "hands": a.get("hands", {}), "confused": {t: sorted(v) for t, v in a["confused"].items()}} if a else None
        kv_set(f"live:{code}", {**{k: room[k] for k in ("uid", "teacher", "state", "updated")},
                                **{k: room[k] for k in ("group", "group_name", "members_only", "tab") if k in room}, "aud": aud})
        room["saved"] = time.time()


def live_touch(code):
    """Koʻpi bilan 5 soniyada bir marta yozadi, lekin oxirgi oʻzgarish ham albatta yoziladi."""
    room = LIVE.get(code)
    if not room or room.get("save_t"):
        return

    def save():
        room["save_t"] = None
        if LIVE.get(code) is room:
            live_save(code)
    room["save_t"] = asyncio.get_running_loop().call_later(max(0.0, 5 - (time.time() - room.get("saved", 0))), save)


def live_restore():
    with db() as con:
        rows = con.execute("SELECT k, v FROM kv WHERE k LIKE 'live:%'").fetchall()
        for r in rows:
            v = json.loads(r["v"])
            if time.time() - v.get("updated", 0) < 6 * 3600:
                aud = v.pop("aud", None)
                room = {**v, "subs": set()}
                if aud:
                    aud["confused"] = {t: set(x) for t, x in aud["confused"].items()}
                    room["aud"] = aud
                LIVE[r["k"][5:]] = room
            else:
                con.execute("DELETE FROM kv WHERE k=?", (r["k"],))
        for r in con.execute("SELECT k, v FROM kv WHERE k LIKE 'ended:%'").fetchall():
            ENDED[r["k"][6:]] = json.loads(r["v"])
    ended_gc()


def ended_gc():
    old = [c for c, v in ENDED.items() if time.time() - v.get("t", 0) > ENDED_TTL]
    for c in old:
        ended_drop(c)


def ended_drop(code):
    if ENDED.pop(code, None):
        with db() as con:
            con.execute("DELETE FROM kv WHERE k=?", (f"ended:{code}",))


def live_close(code):
    room = LIVE.pop(code, None)
    with db() as con:
        con.execute("DELETE FROM kv WHERE k=?", (f"live:{code}",))
    if room:
        ENDED[code] = {"uid": room["uid"], "t": time.time(), "share": room.get("end_share") or "", "teacher": room["teacher"],
                       "topic": "" if room.get("members_only") else room["state"].get("board", {}).get("topic", "")}
        kv_set(f"ended:{code}", ENDED[code])
        for s in list(room["subs"]):
            s.close("end")


def live_gc():
    now = time.time()
    ended_gc()
    for code in [c for c, v in LIVE.items() if now - v["updated"] > 6 * 3600]:
        live_close(code)


async def live_mine(request):
    """Oʻqituvchining ochiq efiri (sahifa yangilansa yoki boshqa oynadan davom ettirish uchun)."""
    for code, room in LIVE.items():
        if room["uid"] == uid(request):
            return web.json_response({"code": code, "viewers": len(room["subs"]), "tab": room.get("tab"), "group": room.get("group"), "state": room["state"]})
    return web.json_response({"code": None})


async def live_start(request):
    live_gc()
    b = await body(request) if request.can_read_body else {}
    tab = str(b.get("tab") or "")[:40]
    gid = int(b["group_id"]) if str(b.get("group_id") or "").isdigit() else 0
    if gid:
        own_group(request, gid)  # guruh topilmasa efir ham ochilmaydi
    for code, room in LIVE.items():
        if room["uid"] == uid(request):
            if tab:
                room["tab"] = tab
            if gid and gid != room.get("group") and not b.get("resume"):
                await attach_group(request, code, gid)
            live_save(code)
            return web.json_response({"code": code, "viewers": len(room["subs"]), "group": room.get("group"), "existing": True, "state": room["state"]})
    want = str(b.get("code", "")).upper()
    old = ENDED.get(want)
    if b.get("resume") and old and old["uid"] == uid(request):  # yakunlangan efirni orqada qolgan oyna qayta ochib yubormasin
        return err("Efir yakunlangan", 410)
    # avvalgi kod bilan tiklash (masalan server qayta ishga tushgandan keyin)
    code = want if len(want) == 5 and all(c in CODE_CHARS for c in want) and want not in LIVE and (not old or old["uid"] == uid(request)) else ""
    while not code or (code != want and (code in LIVE or code in ENDED)):
        code = "".join(secrets.choice(CODE_CHARS) for _ in range(5))
    ended_drop(code)
    LIVE[code] = {"uid": uid(request), "subs": set(), "updated": time.time(), "teacher": profile_of(uid(request))["name"],
                  "state": {"board": clean_board({}), "lines": [], "on": True}}
    if tab:
        LIVE[code]["tab"] = tab
    if gid:
        await attach_group(request, code, gid, quiet=bool(b.get("resume")))
    live_save(code)
    return web.json_response({"code": code, "viewers": 0, "group": LIVE[code].get("group")})


async def attach_group(request, code, gid, quiet=False):
    """Efirni guruhga bogʻlaydi va aʼzolarga "dars boshlandi" eslatmasini yuboradi."""
    g = own_group(request, gid)
    room = LIVE[code]
    room["group"], room["group_name"], room["members_only"] = g["id"], g["name"], bool(g["members_only"])
    live_save(code)
    broadcast(room)
    if quiet:  # uzilgan efir tiklanyapti, aʼzolar allaqachon xabardor
        return
    with db() as con:
        ids = [r[0] for r in con.execute("SELECT user_id FROM group_members WHERE group_id=?", (g["id"],))]
    await notify(ids, "live", f"Dars boshlandi: «{g['name']}»", f"{room['teacher']} jonli darsni boshladi. Kirish uchun bosing", f"/asista/l/{code}")


async def live_set_group(request):
    room = live_room(request)
    b = await body(request)
    code = request.match_info["code"].upper()
    if b.get("group_id"):
        await attach_group(request, code, int(b["group_id"]))
    else:
        for k in ("group", "group_name", "members_only"):
            room.pop(k, None)
        live_save(code)
        broadcast(room)
    return web.json_response({**audience(room), "group": room.get("group"), "group_name": room.get("group_name")})


def live_room(request, owner=True):
    room = LIVE.get(request.match_info["code"].upper())
    if not room or (owner and room["uid"] != uid(request)):
        raise http_err(web.HTTPNotFound, "Jonli efir topilmadi yoki tugagan")
    return room


async def live_push(request):
    room = live_room(request)
    b = await body(request)
    tab, seq = str(b.get("tab") or "")[:40], b.get("seq")
    if tab:
        if room.setdefault("tab", tab) != tab:  # ikki oyna bir-birining doskasini oʻchirib yubormasin
            return err("Efir boshqa oynada davom etmoqda", 409)
        if isinstance(seq, (int, float)):
            last = room.get("seq", 0)
            if seq < last and last - seq < 60_000:  # kechikib kelgan eski holat
                return web.json_response(audience(room))
            room["seq"] = seq
    hist = room.setdefault("hist", deque(maxlen=600))
    recent = {ln for _, ln in list(hist)[-12:]}
    for ln in [str(x)[:400] for x in (b.get("lines") or [])][-6:]:
        if ln and ln not in recent:
            hist.append((time.time(), ln))
    prev = room["state"]
    room["state"] = {"board": clean_board(b.get("board")), "lines": [str(x)[:400] for x in (b.get("lines") or [])][-6:],
                     "on": bool(b.get("on", True)),
                     "share": str(b.get("share") or "")[:20]}
    room["updated"] = time.time()
    if room["state"]["board"] != prev.get("board"):
        room["bver"] = room.get("bver", 0) + 1
    live_touch(request.match_info["code"].upper())
    if room["state"] != prev:
        broadcast(room)
    return web.json_response(audience(room))


async def live_stop(request):
    room = live_room(request)
    share = request.query.get("share", "")
    if re.fullmatch(r"[A-Za-z0-9_-]{6,64}", share):  # saqlangan dars — talabalar "end" bilan havolani oladi
        room["end_share"] = share
    live_close(request.match_info["code"].upper())
    return web.json_response({"ok": True})


async def sse_write(request, resp, text):
    """Uxlab qolgan telefon (ochiq, lekin oʻqimayotgan ulanish) oqimni abadiy ushlab turmasin."""
    try:
        await asyncio.wait_for(resp.write(text.encode()), 20)
    except asyncio.TimeoutError:
        if request.transport:
            request.transport.abort()
        raise ConnectionResetError("talaba oʻqimayapti")


async def live_stream(request):
    code = request.match_info["code"].upper()
    room, gone = LIVE.get(code), ENDED.get(code)
    if not room and not gone:
        live_room(request, owner=False)
    resp = web.StreamResponse(headers={"Content-Type": "text/event-stream", "Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
    await resp.prepare(request)
    end = "event: end\ndata: %s\n\n"
    if not room:
        try:
            await sse_write(request, resp, end % json.dumps({"share": gone.get("share") or ""}))
        except (ConnectionResetError, asyncio.CancelledError):
            pass
        return resp
    sub = Sub(session_user(request), request.query.get("v") == "2")
    room["subs"].add(sub)
    if LIVE.get(code) is not room:
        sub.close("end")
    try:
        while True:
            try:
                await asyncio.wait_for(sub.ev.wait(), timeout=15)
            except asyncio.TimeoutError:
                await sse_write(request, resp, "event: hb\ndata: 1\n\n")  # sahifa aloqa tirikligini shu bilan biladi
                continue
            sub.ev.clear()
            if sub.end:
                if sub.end == "end":
                    await sse_write(request, resp, end % json.dumps({"share": room.get("end_share") or ""}))
                break
            await sse_write(request, resp, f"data: {live_msg(room, sub)}\n\n")
    except (ConnectionResetError, asyncio.CancelledError):
        pass
    finally:
        room["subs"].discard(sub)
    return resp


# ---------------- public (talaba) ----------------
def shared_lesson(request):
    with db() as con:
        r = con.execute("SELECT * FROM lessons WHERE share=?", (request.match_info["token"],)).fetchone()
    if not r:
        raise http_err(web.HTTPNotFound, "Dars topilmadi yoki havola bekor qilingan")
    return r


async def public_lesson(request):
    r = shared_lesson(request)
    prof = profile_of(r["user_id"])
    quiz = [{"q": q["q"], "options": q["options"]} for q in json.loads(r["quiz"])]
    return web.json_response({"topic": r["topic"], "subject": r["subject"], "created": r["created"], "summary": r["summary"],
                              "homework": json.loads(r["homework"]),
                              "keywords": json.loads(r["keywords"]), "notes": json.loads(r["notes"]),
                              "board": json.loads(r["board"] or "{}"), "quiz": quiz,
                              "teacher": prof["name"], "teacher_title": prof["title"], "department": prof["department"]})


async def public_attempt(request):
    r = shared_lesson(request)
    b = await body(request)
    if student_limited(request, b, 6, "att"):
        return err("Juda koʻp urinish, biroz kuting", 429)
    sid = student_id(b)
    name = str(b.get("name", "")).strip()[:60]
    if not name:
        return err("Ismingizni yozing")
    quiz = json.loads(r["quiz"])
    with db() as con:
        prev = con.execute("SELECT score, total, answers FROM attempts WHERE lesson_id=? AND sid=? ORDER BY created LIMIT 1", (r["id"], sid)).fetchone()
    if prev:  # bitta qurilmadan bitta urinish: natija oʻzgarmaydi
        return web.json_response({"score": prev["score"], "total": prev["total"], "answers": json.loads(prev["answers"]),
                                  "correct": [q["answer"] for q in quiz], "repeat": True})
    raw = b.get("answers") if isinstance(b.get("answers"), list) else []
    answers = [(a if isinstance(a, int) else -1) for a in raw[:len(quiz)]]
    answers += [-1] * (len(quiz) - len(answers))
    score = sum(1 for a, q in zip(answers, quiz) if a == q["answer"])
    with db() as con:
        con.execute("INSERT INTO attempts(lesson_id,name,score,total,answers,created,sid) VALUES(?,?,?,?,?,?,?)",
                    (r["id"], name, score, len(quiz), json.dumps(answers), time.time(), sid))
    return web.json_response({"score": score, "total": len(quiz), "answers": answers, "correct": [q["answer"] for q in quiz]})


async def public_my(request):
    """Talabaning qurilmasi boʻyicha darslari: ochgan havolalari + davomatda qatnashganlari + test natijalari."""
    b = await body(request)
    if student_limited(request, b, 20, "my"):
        return err("Juda koʻp soʻrov", 429)
    sid = student_id(b)
    shares = [str(x)[:20] for x in (b.get("shares") or []) if isinstance(x, str)][:100]
    with db() as con:
        rows = con.execute(
            f"SELECT * FROM lessons WHERE share IN ({','.join('?' * len(shares)) or 'NULL'}) OR attendance LIKE ? "
            "OR id IN (SELECT lesson_id FROM attempts WHERE sid=?) ORDER BY created DESC LIMIT 100",
            (*shares, f'%"sid": "{sid}"%', sid)).fetchall()  # sid faqat [A-Za-z0-9-], LIKE belgilari boʻlmaydi
        att = {r["lesson_id"]: r for r in con.execute(
            "SELECT lesson_id, MAX(score) score, total FROM attempts WHERE sid=? GROUP BY lesson_id", (sid,)).fetchall()}
    out = []
    for r in rows:
        a = att.get(r["id"])
        prof = profile_of(r["user_id"])
        out.append({"share": r["share"], "topic": r["topic"], "subject": r["subject"], "created": r["created"],
                    "teacher": prof["name"], "homework": json.loads(r["homework"]), "quiz": len(json.loads(r["quiz"])),
                    "present": f'"sid": "{sid}"' in r["attendance"],
                    "score": a["score"] if a else None, "total": a["total"] if a else None})
    return web.json_response(out)


async def public_live(request):
    code = request.match_info["code"].upper()
    gone = ENDED.get(code)
    if code not in LIVE and gone:
        return web.json_response({"error": "Dars yakunlandi", "ended": True, "share": gone.get("share") or "", "teacher": gone.get("teacher"), "topic": gone.get("topic")}, status=410)
    room = live_room(request, owner=False)
    return web.json_response(public_view(room, room_allowed(room, session_user(request))))


# ---------------- auditoriya: tushunmadim, savollar, tezkor soʻrovnoma ----------------
def ext(room):
    """Efirning talabalar bilan ishlash holati (xotirada)."""
    return room.setdefault("aud", {"confused": {}, "questions": [], "qid": 0, "poll": None, "attendees": {}})


def room_allowed(room, su):
    """"Faqat aʼzolar" guruhi: doska begona odamga umuman yuborilmaydi."""
    if not (room.get("group") and room.get("members_only")) or su == room["uid"]:
        return True
    if not su:
        return False
    with db() as con:
        return bool(con.execute("SELECT 1 FROM group_members WHERE group_id=? AND user_id=?", (room["group"], su)).fetchone())


def public_view(room, ok=True):
    if not ok:
        return {"board": clean_board({}), "lines": [], "on": room["state"].get("on", True), "share": "", "teacher": room["teacher"],
                "teacher_id": room.get("uid"), "poll": None, "group_name": room.get("group_name"), "members_only": True}
    poll = ext(room)["poll"]
    pv = None
    if poll:
        pv = {"id": poll["id"], "q": poll["q"], "options": poll["options"], "reveal": poll["reveal"]}
        if poll["reveal"] is not None:
            pv["counts"] = poll_counts(poll)
    return {**room["state"], "teacher": room["teacher"], "teacher_id": room.get("uid"), "poll": pv, "group_name": room.get("group_name"), "members_only": bool(room.get("members_only"))}


def poll_counts(poll):
    counts = [0] * len(poll["options"])
    for choice in poll["votes"].values():
        counts[choice] += 1
    return counts


def live_msg(room, sub):
    """Talabaga ketadigan holat. Doska oʻzgarmagan boʻlsa (faqat gap, soʻrovnoma) yangi sahifaga qayta yuborilmaydi: {"same": 1}."""
    cache = room.setdefault("cache", {})
    ok = cache.get(("ok", sub.su))
    if ok is None:
        ok = cache["ok", sub.su] = room_allowed(room, sub.su)
    seen = (ok, room.get("bver", 0))
    same = sub.lite and sub.seen == seen
    sub.seen = seen
    msg = cache.get((ok, same))
    if msg is None:
        v = public_view(room, ok)
        if same:
            v = {**{k: x for k, x in v.items() if k != "board"}, "same": 1}
        msg = cache[ok, same] = json.dumps(v, ensure_ascii=False)
    return msg


def broadcast(room):
    room["cache"] = {}
    for s in list(room["subs"]):
        s.ev.set()


def audience(room):
    a = ext(room)
    titles = {c.get("title") for c in room["state"].get("board", {}).get("cards", [])} | {"Talab va taklif grafigi", "_all"}
    poll = a["poll"]
    hands = a.get("hands", {})
    roster = None
    if room.get("group"):
        with db() as con:
            ms = con.execute("SELECT user_id FROM group_members WHERE group_id=?", (room["group"],)).fetchall()
        here = {v.get("uid") for v in a["attendees"].values()}
        roster = {"name": room.get("group_name"), "present": [profile_of(m[0])["name"] for m in ms if m[0] in here],
                  "absent": [profile_of(m[0])["name"] for m in ms if m[0] not in here],
                  "absent_p": [{"name": profile_of(m[0])["name"], "uid": m[0]} for m in ms if m[0] not in here]}
    return {"viewers": len(room["subs"]), "group": room.get("group"), "group_name": room.get("group_name"), "roster": roster,
            "hands": [a["attendees"][s]["name"] for s, _ in sorted(hands.items(), key=lambda x: x[1]) if s in a["attendees"]],
            "attendees": sorted((v["name"] for v in a["attendees"].values()), key=str.lower),
            # profil oynasi uchun: ism + sid
            "hands_p": [{"name": a["attendees"][s]["name"], "sid": s} for s, _ in sorted(hands.items(), key=lambda x: x[1]) if s in a["attendees"]],
            "attendees_p": sorted(({"name": v["name"], "sid": s} for s, v in a["attendees"].items()), key=lambda x: x["name"].lower()),
            "confused": {t: len(s) for t, s in a["confused"].items() if s and t in titles},
            "questions": [q for q in a["questions"] if not q["done"]][-20:],
            "poll": {**{k: poll[k] for k in ("id", "q", "options", "answer", "reveal")}, "counts": poll_counts(poll),
                     "votes": len(poll["votes"])} if poll else None}


SID_RE = re.compile(r"^[A-Za-z0-9_-]{8,40}$")


def student_id(b):
    sid = str(b.get("sid", ""))
    if not SID_RE.match(sid) or "_" in sid:
        raise http_err(web.HTTPBadRequest, "Sahifani yangilang")
    return sid


def student_limited(request, b, per_min, bucket, ip_per_min=600):
    """Talabalar bitta Wi-Fi (bitta IP) ortida boʻladi: asosiy cheklov qurilma boʻyicha, IP boʻyicha esa juda keng."""
    return limited(request, ip_per_min, bucket + "ip") or limited(request, per_min, bucket, key=student_id(b))


async def live_react(request):
    room = live_room(request, owner=False)
    b = await body(request)
    if student_limited(request, b, 40, "react"):
        return err("Juda tez, biroz kuting", 429)
    sid, title = student_id(b), str(b.get("card") or "_all")[:100]
    people = ext(room)["confused"].setdefault(title, set())
    people.add(sid) if b.get("on") else people.discard(sid)
    return web.json_response({"ok": True})


async def live_join(request):
    room = live_room(request, owner=False)
    b = await body(request)
    if student_limited(request, b, 10, "join", ip_per_min=300):
        return err("Juda tez, biroz kuting", 429)
    sid, name = student_id(b), str(b.get("name", "")).strip()[:60]
    if len(name) < 2:
        return err("Ism familiyangizni yozing")
    su = session_user(request)
    if room.get("group") and room.get("members_only"):
        if not room_allowed(room, su):
            return err(f"Bu dars faqat «{room.get('group_name', 'guruh')}» aʼzolari uchun. Talaba akkauntingiz bilan kiring va guruhga qoʻshiling", 403)
    att = ext(room)["attendees"]
    if sid not in att and len(att) >= 500:
        return err("Efir toʻlgan")
    att[sid] = {"name": name, "t": att.get(sid, {}).get("t", time.time()), "uid": su}
    live_touch(request.match_info["code"].upper())
    return web.json_response({"ok": True})


async def live_ask(request):
    room = live_room(request, owner=False)
    b = await body(request)
    if student_limited(request, b, 4, "ask", ip_per_min=120):
        return err("Juda koʻp savol, biroz kuting", 429)
    text = str(b.get("text", "")).strip()[:300]
    if len(text) < 3:
        return err("Savolni yozing")
    a = ext(room)
    a["qid"] += 1
    a["questions"].append({"id": a["qid"], "text": text, "name": str(b.get("name", "")).strip()[:40], "t": time.time(), "done": False, "sid": b.get("sid") if SID_RE.match(str(b.get("sid", ""))) else None})
    a["questions"] = a["questions"][-60:]
    return web.json_response({"ok": True})


async def live_vote(request):
    room = live_room(request, owner=False)
    b = await body(request)
    if student_limited(request, b, 10, "vote"):
        return err("Juda tez, biroz kuting", 429)
    sid, poll = student_id(b), ext(room)["poll"]
    if sid not in ext(room)["attendees"]:
        return err("Avval ismingizni yozib darsga qoʻshiling")
    if not poll or poll["id"] != b.get("poll") or poll["reveal"] is not None:
        return err("Soʻrovnoma yopilgan")
    try:
        choice = int(b.get("choice"))
        assert 0 <= choice < len(poll["options"])
    except (TypeError, ValueError, AssertionError):
        return err("Variantni tanlang")
    if sid in poll["votes"]:  # bir marta belgilanadi, birinchi javob qoladi
        return web.json_response({"ok": True, "choice": poll["votes"][sid]})
    poll["votes"][sid] = choice
    live_touch(request.match_info["code"].upper())
    return web.json_response({"ok": True, "choice": choice})


async def live_audience(request):
    return web.json_response(audience(live_room(request)))


async def live_question_done(request):
    room = live_room(request)
    qid = int(request.match_info["qid"])
    for q in ext(room)["questions"]:
        if q["id"] == qid:
            q["done"] = True
    return web.json_response({"ok": True})


async def live_poll_suggest(request):
    if limited(request, 10, "poll", key=uid(request)):
        return err("Juda koʻp soʻrov", 429)
    room = live_room(request)
    st = room["state"]
    b = await body(request)
    lines = [str(x)[:400] for x in (b.get("lines") or st.get("lines") or [])][-10:]
    if not lines and not st.get("board", {}).get("cards"):
        return err("Avval biroz gapiring: savol shu gaplardan tuziladi")
    user = json.dumps({"mavzu": st.get("board", {}).get("topic", ""), "songgi_gaplar": lines,
                       "doska": [c.get("title") for c in st.get("board", {}).get("cards", [])]}, ensure_ascii=False)
    try:
        res = await llm_json(request.app, POLL_SYS, user, max_tokens=600, temperature=0.6)
    except AIError as e:
        return err(str(e), 502)
    opts = [str(o)[:80] for o in (res.get("options") or [])][:4]
    ans = res.get("answer", 0)
    if len(opts) < 2:
        return err("AI savol tuza olmadi, qayta urinib koʻring", 502)
    return web.json_response({"q": str(res.get("q", ""))[:200], "options": opts,
                              "answer": ans if isinstance(ans, int) and 0 <= ans < len(opts) else 0})


async def live_poll_start(request):
    room = live_room(request)
    b = await body(request)
    opts = [str(o).strip()[:80] for o in (b.get("options") or []) if str(o).strip()][:5]
    q = str(b.get("q", "")).strip()[:200]
    if not q or len(opts) < 2:
        return err("Savol va kamida 2 ta variant kerak")
    ans = b.get("answer", 0)
    ext(room)["poll"] = {"id": secrets.token_hex(4), "q": q, "options": opts, "votes": {}, "reveal": None,
                         "answer": ans if isinstance(ans, int) and 0 <= ans < len(opts) else 0}
    live_touch(request.match_info["code"].upper())
    broadcast(room)
    return web.json_response(audience(room))


async def live_poll_reveal(request):
    room = live_room(request)
    poll = ext(room)["poll"]
    if not poll:
        return err("Soʻrovnoma yoʻq", 404)
    poll["reveal"] = poll["answer"]
    live_touch(request.match_info["code"].upper())
    broadcast(room)
    return web.json_response(audience(room))


async def live_poll_close(request):
    room = live_room(request)
    ext(room)["poll"] = None
    live_touch(request.match_info["code"].upper())
    broadcast(room)
    return web.json_response(audience(room))


# ---------------- rahbariyat (admin) ----------------
def require_admin(request):
    with db() as con:
        r = con.execute("SELECT role FROM users WHERE id=?", (uid(request),)).fetchone()
    if not r or r["role"] != "admin":
        raise http_err(web.HTTPForbidden, "Bu boʻlim faqat rahbariyat uchun")


async def admin_overview(request):
    require_admin(request)
    now = time.time()
    with db() as con:
        users = con.execute("SELECT id, login, created, role FROM users WHERE role!='student' ORDER BY id").fetchall()
        students_n = con.execute("SELECT COUNT(*) FROM users WHERE role='student'").fetchone()[0]
        lessons = con.execute("SELECT id, user_id, topic, subject, created, dur_sec, visuals FROM lessons ORDER BY created DESC").fetchall()
        att = con.execute("SELECT l.user_id, COUNT(*) n, SUM(a.score) s, SUM(a.total) t FROM attempts a JOIN lessons l ON l.id=a.lesson_id GROUP BY l.user_id").fetchall()
    att_by = {r["user_id"]: r for r in att}
    teachers = []
    for u in users:
        mine = [l for l in lessons if l["user_id"] == u["id"]]
        a = att_by.get(u["id"])
        prof = profile_of(u["id"])
        teachers.append({
            "id": u["id"], "name": prof["name"] or u["login"], "department": prof["department"], "title": prof["title"],
            "role": u["role"], "lessons": len(mine), "week": sum(1 for l in mine if now - l["created"] < 7 * 86400),
            "hours": round(sum(l["dur_sec"] for l in mine) / 3600, 1), "visuals": sum(l["visuals"] for l in mine),
            "attempts": a["n"] if a else 0, "avg_score": round(a["s"] / a["t"] * 100) if a and a["t"] else None,
            "last": mine[0]["created"] if mine else None,
        })
    weeks = [0] * 8
    for l in lessons:
        age = int((now - l["created"]) // (7 * 86400))
        if 0 <= age < 8:
            weeks[7 - age] += 1
    subjects: dict[str, int] = {}
    for l in lessons:
        if l["subject"]:
            subjects[l["subject"]] = subjects.get(l["subject"], 0) + 1
    names = {t["id"]: t["name"] for t in teachers}
    tot_att = sum(t["attempts"] for t in teachers)
    scored = [t for t in teachers if t["avg_score"] is not None]
    return web.json_response({
        "totals": {"teachers": len(users), "students": students_n, "lessons": len(lessons), "hours": round(sum(l["dur_sec"] for l in lessons) / 3600, 1),
                   "attempts": tot_att, "live": len(LIVE),
                   "avg_score": round(sum(t["avg_score"] * t["attempts"] for t in scored) / max(1, sum(t["attempts"] for t in scored))) if scored else None},
        "weeks": weeks, "subjects": sorted(subjects.items(), key=lambda x: -x[1])[:10],
        "teachers": sorted(teachers, key=lambda t: -t["lessons"]),
        "recent": [{"topic": l["topic"], "subject": l["subject"], "created": l["created"], "teacher": names.get(l["user_id"], "")} for l in lessons[:12]],
    })


# ---------------- talaba "saqlab qoʻyish" (doska + ovoz) va oʻqituvchiga xabarlar ----------------
NOTES_DIR = BASE / "data" / "notes"
AUDIO_EXT = {"audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/mpeg": "mp3", "audio/aac": "aac"}


def note_lines(room, t0, t1):
    return [ln for t, ln in room.get("hist", []) if t0 - 30 <= t <= t1 + 5][-40:]


def own_note(request, b_sid):
    with db() as con:
        r = con.execute("SELECT * FROM notes WHERE id=? AND sid=?", (int(request.match_info["id"]), b_sid)).fetchone()
    if not r:
        raise http_err(web.HTTPNotFound, "Saqlangan joy topilmadi")
    return r


async def note_start(request):
    """Talaba tugmani bosgan lahza: doska holati va soʻnggi gaplar darhol saqlanadi."""
    room = live_room(request, owner=False)
    b = await body(request)
    if student_limited(request, b, 12, "note"):
        return err("Juda tez, biroz kuting", 429)
    sid = student_id(b)
    if not room_allowed(room, session_user(request)):
        return err("Avval darsga kiring", 403)
    st = room["state"]
    with db() as con:
        if con.execute("SELECT COUNT(*) FROM notes WHERE sid=? AND created>?", (sid, time.time() - 86400)).fetchone()[0] >= 60:
            return err("Bugun juda koʻp saqlandi")
        nid = con.execute("INSERT INTO notes(sid,name,teacher_id,code,topic,board,lines,created) VALUES(?,?,?,?,?,?,?,?)",
                          (sid, str(b.get("name", "")).strip()[:60], room["uid"], request.match_info["code"].upper(),
                           str(st.get("board", {}).get("topic", ""))[:100], json.dumps(st.get("board", {}), ensure_ascii=False),
                           json.dumps(note_lines(room, time.time(), time.time()), ensure_ascii=False), time.time())).lastrowid
    return web.json_response({"id": nid})


async def note_audio(request):
    """Yozib olingan ovoz va shu orada oʻqituvchi aytgan gaplar qoʻshiladi."""
    reader = await request.multipart()
    sid, audio, mime = "", None, "audio/webm"
    async for part in reader:
        if part.name == "sid":
            sid = (await part.text()).strip()
        elif part.name == "audio":
            mime = (part.headers.get("Content-Type") or "audio/webm").split(";")[0].strip()
            audio = await part.read(decode=False)
            if len(audio) > 12 * 1024 * 1024:
                return err("Ovoz juda uzun")
    sid = student_id({"sid": sid})
    if limited(request, 20, "noteup", key=sid):
        return err("Juda tez, biroz kuting", 429)
    r = own_note(request, sid)
    sets, vals = [], []
    if audio and len(audio) > 1500 and mime in AUDIO_EXT:
        NOTES_DIR.mkdir(parents=True, exist_ok=True)
        path = NOTES_DIR / f"{r['id']}.{AUDIO_EXT[mime]}"
        path.write_bytes(audio)
        sets += ["audio=?", "audio_mime=?", "dur=?"]
        vals += [path.name, mime, int(time.time() - r["created"])]
    room = LIVE.get(r["code"])
    if room:
        sets.append("lines=?")
        vals.append(json.dumps(note_lines(room, r["created"], time.time()), ensure_ascii=False))
    if sets:
        with db() as con:
            con.execute(f"UPDATE notes SET {', '.join(sets)} WHERE id=?", (*vals, r["id"]))
    return web.json_response({"ok": True, "audio": bool(audio and mime in AUDIO_EXT)})


def note_payload(r, msgs):
    return {"id": r["id"], "topic": r["topic"], "created": r["created"], "board": json.loads(r["board"]), "teacher_id": r["teacher_id"],
            "lines": json.loads(r["lines"]), "audio": bool(r["audio"]), "dur": r["dur"], "teacher": profile_of(r["teacher_id"])["name"],
            "messages": [{"id": m["id"], "text": m["text"], "created": m["created"], "reply": m["reply"], "replied": m["replied"]} for m in msgs]}


async def my_notes(request):
    b = await body(request)
    if student_limited(request, b, 30, "notes"):
        return err("Juda koʻp soʻrov", 429)
    sid = student_id(b)
    with db() as con:
        rows = con.execute("SELECT * FROM notes WHERE sid=? ORDER BY created DESC LIMIT 100", (sid,)).fetchall()
        msgs = con.execute("SELECT * FROM messages WHERE sid=? ORDER BY created", (sid,)).fetchall()
    by = defaultdict(list)
    for m in msgs:
        by[m["note_id"]].append(m)
    return web.json_response([note_payload(r, by[r["id"]]) for r in rows])


def audio_response(r):
    path = NOTES_DIR / (r["audio"] or "")
    if not r["audio"] or not path.exists():
        raise http_err(web.HTTPNotFound, "Ovoz yoʻq")
    return web.FileResponse(path, headers={"Content-Type": r["audio_mime"] or "audio/webm", "Cache-Control": "private, max-age=3600"})


async def note_audio_get(request):
    return audio_response(own_note(request, student_id({"sid": request.query.get("sid", "")})))


async def note_delete(request):
    b = await body(request)
    r = own_note(request, student_id(b))
    if r["audio"]:
        (NOTES_DIR / r["audio"]).unlink(missing_ok=True)
    with db() as con:
        con.execute("DELETE FROM notes WHERE id=?", (r["id"],))
        con.execute("DELETE FROM messages WHERE note_id=?", (r["id"],))
    return web.json_response({"ok": True})


async def note_ask(request):
    b = await body(request)
    if student_limited(request, b, 5, "noteask", ip_per_min=120):
        return err("Juda koʻp savol, biroz kuting", 429)
    sid = student_id(b)
    r = own_note(request, sid)
    text = str(b.get("text", "")).strip()[:1000]
    if len(text) < 3:
        return err("Savolingizni yozing")
    msg = chat_insert(r["teacher_id"], sid, "s", text, str(b.get("name") or r["name"]).strip()[:60], r["id"])
    return web.json_response({"ok": True, "teacher_id": r["teacher_id"], "msg": msg})


# --- oʻqituvchi tomoni ---
def own_message(request):
    with db() as con:
        m = con.execute("SELECT * FROM messages WHERE id=? AND teacher_id=?", (int(request.match_info["id"]), uid(request))).fetchone()
    if not m:
        raise http_err(web.HTTPNotFound, "Xabar topilmadi")
    return m


async def inbox(request):
    with db() as con:
        msgs = con.execute("SELECT * FROM messages WHERE teacher_id=? ORDER BY (reply IS NULL) DESC, created DESC LIMIT 200", (uid(request),)).fetchall()
        ids = {m["note_id"] for m in msgs}
        notes = {r["id"]: r for r in con.execute(f"SELECT * FROM notes WHERE id IN ({','.join('?' * len(ids)) or 'NULL'})", tuple(ids)).fetchall()}
    out = []
    for m in msgs:
        n = notes.get(m["note_id"])
        out.append({"id": m["id"], "name": m["name"], "text": m["text"], "created": m["created"], "reply": m["reply"], "replied": m["replied"],
                    "seen": bool(m["seen"]), "note": {"id": n["id"], "topic": n["topic"], "created": n["created"], "board": json.loads(n["board"]),
                                                      "lines": json.loads(n["lines"]), "audio": bool(n["audio"]), "dur": n["dur"]} if n else None})
    return web.json_response(out)


async def inbox_count(request):
    with db() as con:
        n = con.execute("SELECT COUNT(DISTINCT sid) FROM chat WHERE teacher_id=? AND sender='s' AND seen=0", (uid(request),)).fetchone()[0]
    return web.json_response({"open": n})


async def inbox_seen(request):
    m = own_message(request)
    with db() as con:
        con.execute("UPDATE messages SET seen=1 WHERE id=?", (m["id"],))
    return web.json_response({"ok": True})


async def inbox_reply(request):
    m = own_message(request)
    b = await body(request)
    text = str(b.get("text", "")).strip()[:3000]
    if len(text) < 2:
        return err("Javob matnini yozing")
    with db() as con:
        con.execute("UPDATE messages SET reply=?, replied=?, seen=1 WHERE id=?", (text, time.time(), m["id"]))
    emit_sid(m["sid"], {"type": "reply", "note": m["note_id"], "id": m["id"], "teacher": profile_of(uid(request))["name"], "text": text[:120]})
    return web.json_response({"ok": True})


_SUP = str.maketrans("0123456789n-", "⁰¹²³⁴⁵⁶⁷⁸⁹ⁿ⁻")


def detex(t: str) -> str:
    """AI baʼzan LaTeX yozadi: oddiy matnga aylantiramiz."""
    t = re.sub(r"\\[()\[\]]", "", t)
    t = re.sub(r"\\(?:d?frac)\{([^{}]*)\}\{([^{}]*)\}", r"(\1)/(\2)", t)
    t = re.sub(r"\\sqrt\{([^{}]*)\}", r"√(\1)", t)
    t = re.sub(r"\\(?:text|mathrm|mathbf)\{([^{}]*)\}", r"\1", t)
    for k, v in (("\\cdot", "×"), ("\\times", "×"), ("\\div", "÷"), ("\\approx", "≈"), ("\\leq", "≤"), ("\\geq", "≥"),
                 ("\\le", "≤"), ("\\ge", "≥"), ("\\pi", "π"), ("\\Delta", "Δ"), ("\\sqrt", "√"), ("\\,", " ")):
        t = t.replace(k, v)
    t = re.sub(r"\^\{?([0-9n-]{1,3})\}?", lambda m: m.group(1).translate(_SUP), t)
    t = re.sub(r"_\{?([0-9])\}?", lambda m: "₀₁₂₃₄₅₆₇₈₉"[int(m.group(1))], t)
    return t.replace("$", "").replace("{", "").replace("}", "")


async def inbox_draft(request):
    if limited(request, 15, "draft", key=uid(request)):
        return err("Juda koʻp soʻrov", 429)
    m = own_message(request)
    with db() as con:
        n = con.execute("SELECT * FROM notes WHERE id=?", (m["note_id"],)).fetchone()
    board = json.loads(n["board"]) if n else {}
    user = json.dumps({"mavzu": board.get("topic", ""), "doska": [{k: c.get(k) for k in ("type", "title", "text", "expr", "items") if c.get(k)} for c in board.get("cards", [])][:12],
                       "oqituvchi_gaplari": json.loads(n["lines"]) if n else [], "talaba_savoli": m["text"]}, ensure_ascii=False)
    try:
        res = await llm_json(request.app, REPLY_SYS, user, max_tokens=900)
    except AIError as e:
        return err(str(e), 502)
    return web.json_response({"reply": detex(str(res.get("reply", "")))[:3000]})


async def inbox_audio(request):
    m = own_message(request)
    with db() as con:
        n = con.execute("SELECT * FROM notes WHERE id=?", (m["note_id"],)).fetchone()
    if not n:
        raise http_err(web.HTTPNotFound, "Ovoz yoʻq")
    return audio_response(n)


# ---------------- profil: rasm, email, telefon, bio ----------------
AVATAR_DIR = BASE / "data" / "avatars"
EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[A-Za-z]{2,}$")


def norm_phone(p: str) -> str:
    d = re.sub(r"\D", "", p or "")
    if len(d) == 9:
        d = "998" + d
    return "+" + d if 11 <= len(d) <= 15 else ""


def user_row(user_id):
    with db() as con:
        return con.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()


def avatar_url(u):
    return f"/asista/api/public/avatar/{u['id']}?v={u['avatar'].split('-')[-1].split('.')[0]}" if u and u["avatar"] else None


def account_payload(user_id):
    u = user_row(user_id)
    return {"login_kind": "email" if u["email"] and u["email"] == u["login"] else ("phone" if u["phone"] and u["phone"] == norm_phone(u["login"]) else "login"),
            "email": u["email"] or "", "email_verified": bool(u["email_verified"]), "phone": u["phone"] or "",
            "phone_verified": bool(u["phone_verified"]), "avatar": avatar_url(u),
            "sms_ready": bool(os.environ.get("SMS_PROVIDER")), "email_ready": bool(os.environ.get("SMTP_HOST"))}


async def my_profile(request):
    return web.json_response(me_payload(uid(request)))


async def put_my_profile(request):
    """Har ikki rol uchun umumiy profil tahriri. Email/telefon oʻzgarsa — tasdiq bekor boʻladi."""
    b = await body(request)
    u = user_row(uid(request))
    prof = profile_of(uid(request))
    keys = ["name", "bio"] + (["group"] if u["role"] == "student" else ["title", "department", "university", "group"])
    for k in keys:
        if k in b:
            prof[k] = str(b[k] or "").strip()[:PROFILE_LIMITS.get(k, 80)]
    if len(prof["name"]) < 2:
        return err("Ism familiyangizni yozing")
    if u["role"] != "student":
        if "subjects" in b:
            subs = b["subjects"] if isinstance(b["subjects"], list) else str(b["subjects"]).split(",")
            prof["subjects"] = [x for x in (str(v).strip()[:50] for v in subs) if x][:8]
        if "lesson_min" in b:
            try:
                prof["lesson_min"] = max(20, min(240, int(b["lesson_min"])))
            except (TypeError, ValueError):
                return err("Dars davomiyligi son boʻlsin")
    sets, vals = [], []
    if "email" in b:
        email = str(b["email"] or "").strip().lower()[:200]
        if email and not EMAIL_RE.match(email):
            return err("Email notoʻgʻri, masalan: ism@gmail.com")
        if email != (u["email"] or ""):
            sets += ["email=?", "email_verified=0"]; vals.append(email or None)
    if "phone" in b:
        raw = str(b["phone"] or "").strip()
        phone = norm_phone(raw) if raw else ""
        if raw and not phone:
            return err("Telefon raqami notoʻgʻri, masalan: +998 90 123 45 67")
        if phone != (u["phone"] or ""):
            sets += ["phone=?", "phone_verified=0"]; vals.append(phone or None)
    kv_set(f"profile:{uid(request)}", prof)
    if sets:
        with db() as con:
            con.execute(f"UPDATE users SET {', '.join(sets)} WHERE id=?", (*vals, uid(request)))
    return web.json_response(me_payload(uid(request)))


def _save_avatar(user_id, data):
    from PIL import Image, ImageOps
    import io
    im = Image.open(io.BytesIO(data))
    im = ImageOps.exif_transpose(im).convert("RGB")
    w, h = im.size
    s = min(w, h)
    im = im.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s)).resize((320, 320), Image.LANCZOS)
    AVATAR_DIR.mkdir(parents=True, exist_ok=True)
    name = f"{user_id}-{secrets.token_hex(4)}.webp"
    im.save(AVATAR_DIR / name, "WEBP", quality=86)
    return name


async def upload_avatar(request):
    if limited(request, 10, "ava", key=uid(request)):
        return err("Juda koʻp urinish, biroz kuting", 429)
    reader = await request.multipart()
    part = await reader.next()
    if not part or part.name != "file":
        return err("Rasm tanlanmagan")
    data = await part.read(decode=False)
    if len(data) > 8 * 1024 * 1024:
        return err("Rasm 8 MB dan katta boʻlmasin")
    try:
        name = await asyncio.to_thread(_save_avatar, uid(request), data)
    except Exception:
        return err("Rasm oʻqilmadi. JPG, PNG yoki WEBP yuklang")
    old = user_row(uid(request))["avatar"]
    with db() as con:
        con.execute("UPDATE users SET avatar=? WHERE id=?", (name, uid(request)))
    if old:
        (AVATAR_DIR / old).unlink(missing_ok=True)
    return web.json_response(me_payload(uid(request)))


async def delete_avatar(request):
    old = user_row(uid(request))["avatar"]
    with db() as con:
        con.execute("UPDATE users SET avatar=NULL WHERE id=?", (uid(request),))
    if old:
        (AVATAR_DIR / old).unlink(missing_ok=True)
    return web.json_response(me_payload(uid(request)))


async def public_avatar(request):
    u = user_row(int(request.match_info["uid"]))
    if not u or not u["avatar"] or not (AVATAR_DIR / u["avatar"]).exists():
        raise web.HTTPNotFound()
    return web.FileResponse(AVATAR_DIR / u["avatar"], headers={"Content-Type": "image/webp", "Cache-Control": "public, max-age=604800"})


async def send_code(kind, target, code):
    """SMS / email yuborish. Provayder ulanmagan boʻlsa — xabar beriladi (keyin Eskiz.uz / SMTP ulanadi)."""
    if kind == "phone":
        if not os.environ.get("SMS_PROVIDER"):
            raise AIError("SMS xizmati hali ulanmagan. Ulangach, tasdiqlash kodi shu raqamga yuboriladi")
        raise AIError("SMS provayderi sozlanmagan")
    if not os.environ.get("SMTP_HOST"):
        raise AIError("Email xizmati hali ulanmagan. Google orqali kirish qoʻshilganda email avtomatik tasdiqlanadi")
    raise AIError("Email provayderi sozlanmagan")


async def verify_send(request):
    if limited(request, 3, "vcode", key=uid(request)):
        return err("Juda tez. Bir daqiqadan keyin qayta soʻrang", 429)
    b = await body(request)
    kind = "phone" if b.get("kind") == "phone" else "email"
    u = user_row(uid(request))
    target = u["phone"] if kind == "phone" else u["email"]
    if not target:
        return err("Avval " + ("telefon raqamini" if kind == "phone" else "emailni") + " kiriting va saqlang")
    code = f"{secrets.randbelow(1_000_000):06d}"
    try:
        await send_code(kind, target, code)
    except AIError as e:
        return err(str(e), 503)
    with db() as con:
        con.execute("INSERT OR REPLACE INTO verify_codes(user_id,kind,target,code_hash,expires,tries) VALUES(?,?,?,?,?,0)",
                    (uid(request), kind, target, hashlib.sha256(code.encode()).hexdigest(), time.time() + 600))
    return web.json_response({"sent": True})


async def set_contact(request):
    """Email yoki telefonni biriktirish / almashtirish. Xizmat ulangan boʻlsa — yangi manzilga kod yuboriladi va tasdiqlangach oʻzgaradi.
    Xizmat hali ulanmagan boʻlsa — vaqtincha tasdiqlanmagan holda saqlanadi."""
    if limited(request, 5, "contact", key=uid(request)):
        return err("Juda tez. Bir daqiqadan keyin qayta urining", 429)
    b = await body(request)
    kind = "phone" if b.get("kind") == "phone" else "email"
    raw = str(b.get("value", "")).strip()
    value = norm_phone(raw) if kind == "phone" else raw.lower()[:200]
    if kind == "phone" and not value:
        return err("Telefon raqami notoʻgʻri, masalan: +998 90 123 45 67")
    if kind == "email" and not EMAIL_RE.match(value):
        return err("Email notoʻgʻri, masalan: ism@gmail.com")
    with db() as con:
        if con.execute(f"SELECT 1 FROM users WHERE {kind}=? AND {kind}_verified=1 AND id!=?", (value, uid(request))).fetchone():
            return err("Bu " + ("raqam" if kind == "phone" else "email") + " boshqa akkauntga bogʻlangan")
    ready = os.environ.get("SMS_PROVIDER" if kind == "phone" else "SMTP_HOST")
    if ready:
        code = f"{secrets.randbelow(1_000_000):06d}"
        try:
            await send_code(kind, value, code)
        except AIError as e:
            return err(str(e), 503)
        with db() as con:
            con.execute("INSERT OR REPLACE INTO verify_codes(user_id,kind,target,code_hash,expires,tries) VALUES(?,?,?,?,?,0)",
                        (uid(request), kind, value, hashlib.sha256(code.encode()).hexdigest(), time.time() + 600))
        return web.json_response({"pending": True})
    with db() as con:
        con.execute(f"UPDATE users SET {kind}=?, {kind}_verified=0 WHERE id=?", (value, uid(request)))
    return web.json_response({**me_payload(uid(request)), "saved": True,
                              "note": ("SMS" if kind == "phone" else "Email") + " xizmati ulangach, tasdiqlash kodi yuboriladi"})


async def verify_check(request):
    b = await body(request)
    kind = "phone" if b.get("kind") == "phone" else "email"
    with db() as con:
        r = con.execute("SELECT * FROM verify_codes WHERE user_id=? AND kind=?", (uid(request), kind)).fetchone()
        if not r or r["expires"] < time.time() or r["tries"] >= 5:
            return err("Kod eskirgan. Yangi kod soʻrang")
        con.execute("UPDATE verify_codes SET tries=tries+1 WHERE user_id=? AND kind=?", (uid(request), kind))
        if not hmac.compare_digest(r["code_hash"], hashlib.sha256(str(b.get("code", "")).strip().encode()).hexdigest()):
            return err("Kod notoʻgʻri")
        col = "phone" if kind == "phone" else "email"
        if con.execute(f"SELECT 1 FROM users WHERE {col}=? AND {col}_verified=1 AND id!=?", (r["target"], uid(request))).fetchone():
            return err("Bu " + ("raqam" if kind == "phone" else "email") + " boshqa akkauntga bogʻlangan")
        con.execute(f"UPDATE users SET {col}=?, {col}_verified=1 WHERE id=?", (r["target"], uid(request)))
        con.execute("DELETE FROM verify_codes WHERE user_id=? AND kind=?", (uid(request), kind))
    return web.json_response(me_payload(uid(request)))


# ---------------- bildirishnomalar (ilova ichida + Web Push) ----------------
VAPID_PUBLIC = os.environ.get("VAPID_PUBLIC", "")
VAPID_KEY = str(BASE / "data" / "vapid_private.pem")


def _push_one(sub, payload):
    from pywebpush import webpush, WebPushException
    try:
        webpush(subscription_info=sub, data=payload, vapid_private_key=VAPID_KEY,
                vapid_claims={"sub": os.environ.get("VAPID_SUB", "mailto:admin@example.com")}, ttl=3600)
        return True
    except WebPushException as e:
        code = getattr(e.response, "status_code", 0)
        return False if code in (404, 410) else None
    except Exception:
        return None


async def notify(user_ids, kind, title, body_text, link, ref=None, tag=None):
    user_ids = list({int(u) for u in user_ids})
    if not user_ids:
        return
    ev = {"type": "notif", "kind": kind, "title": title, "body": body_text, "link": link}
    for u in user_ids:
        emit_user(u, ev)  # sahifadagi matnni brauzer oʻzi tarjima qiladi
        sid = profile_of(u).get("sid")
        if sid:
            emit_sid(sid, ev)
    now = time.time()
    with db() as con:
        con.executemany("INSERT INTO notifications(user_id,kind,title,body,link,created,ref) VALUES(?,?,?,?,?,?,?)",
                        [(u, kind, title[:120], body_text[:300], link[:200], now, ref) for u in user_ids])
        subs = con.execute(f"SELECT endpoint, data FROM push_subs WHERE user_id IN ({','.join('?' * len(user_ids))})", user_ids).fetchall()
    if not subs or not VAPID_PUBLIC:
        return
    # telefon bildirishnomasi — har bir foydalanuvchi tilida
    with db() as con:
        sub_users = {r["endpoint"]: r["user_id"] for r in con.execute(
            f"SELECT endpoint, user_id FROM push_subs WHERE user_id IN ({','.join('?' * len(user_ids))})", user_ids)}
    def pl(ep):
        lg = profile_of(sub_users.get(ep, 0)).get("lang", "uz") if sub_users.get(ep) else "uz"
        return json.dumps({"title": tr_text(lg, title), "body": tr_text(lg, body_text), "link": link, "tag": tag or kind}, ensure_ascii=False)
    loop = asyncio.get_running_loop()
    results = await asyncio.gather(*(loop.run_in_executor(None, _push_one, json.loads(s["data"]), pl(s["endpoint"])) for s in subs))
    dead = [s["endpoint"] for s, ok in zip(subs, results) if ok is False]
    if dead:
        with db() as con:
            con.executemany("DELETE FROM push_subs WHERE endpoint=?", [(d,) for d in dead])


async def push_key(request):
    return web.json_response({"key": VAPID_PUBLIC})


async def push_subscribe(request):
    b = await body(request)
    sub = b.get("subscription") or {}
    ep = str(sub.get("endpoint", ""))
    if not ep.startswith("https://") or not isinstance(sub.get("keys"), dict):
        return err("Obuna notoʻgʻri")
    with db() as con:
        con.execute("INSERT OR REPLACE INTO push_subs(endpoint,user_id,data,created) VALUES(?,?,?,?)",
                    (ep[:600], uid(request), json.dumps(sub)[:2000], time.time()))
    return web.json_response({"ok": True})


async def my_notifications(request):
    with db() as con:
        rows = con.execute("SELECT * FROM notifications WHERE user_id=? ORDER BY created DESC LIMIT 40", (uid(request),)).fetchall()
        unread = con.execute("SELECT COUNT(*) FROM notifications WHERE user_id=? AND read=0", (uid(request),)).fetchone()[0]
    return web.json_response({"unread": unread, "items": [dict(r) for r in rows]})


async def read_notifications(request):
    with db() as con:
        con.execute("UPDATE notifications SET read=1 WHERE user_id=?", (uid(request),))
    return web.json_response({"ok": True})


# ---------------- guruhlar ----------------
GROUP_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def new_group_code():
    return "".join(secrets.choice(GROUP_CHARS) for _ in range(6))


def own_group(request, gid=None):
    with db() as con:
        g = con.execute("SELECT * FROM groups WHERE id=? AND owner=?", (int(gid or request.match_info["id"]), uid(request))).fetchone()
    if not g:
        raise http_err(web.HTTPNotFound, "Guruh topilmadi")
    return g


def group_live(gid):
    for code, room in LIVE.items():
        if room.get("group") == gid:
            return code
    return None


def next_lesson(gid):
    with db() as con:
        r = con.execute("SELECT * FROM schedule WHERE group_id=? AND start>? ORDER BY start LIMIT 1", (gid, time.time() - 3600)).fetchone()
    return dict(r) if r else None


def member_card(u, prof):
    return {"id": u["id"], "name": prof.get("name") or u["login"], "group": prof.get("group", ""), "avatar": avatar_url(u)}


def group_out(g, members_n):
    return {"id": g["id"], "name": g["name"], "subject": g["subject"], "code": g["code"], "members_only": bool(g["members_only"]),
            "members": members_n, "live": group_live(g["id"]), "next": next_lesson(g["id"]), "created": g["created"]}


async def list_groups(request):
    with db() as con:
        gs = con.execute("SELECT g.*, (SELECT COUNT(*) FROM group_members m WHERE m.group_id=g.id) n FROM groups g WHERE owner=? ORDER BY created DESC", (uid(request),)).fetchall()
    return web.json_response([group_out(g, g["n"]) for g in gs])


async def create_group(request):
    b = await body(request)
    name = str(b.get("name", "")).strip()[:60]
    if len(name) < 2:
        return err("Guruh nomini yozing")
    with db() as con:
        if con.execute("SELECT COUNT(*) FROM groups WHERE owner=?", (uid(request),)).fetchone()[0] >= 50:
            return err("Koʻpi bilan 50 ta guruh")
        gid = con.execute("INSERT INTO groups(owner,name,subject,code,members_only,created) VALUES(?,?,?,?,1,?)",
                          (uid(request), name, str(b.get("subject", "")).strip()[:60], new_group_code(), time.time())).lastrowid
        g = con.execute("SELECT * FROM groups WHERE id=?", (gid,)).fetchone()
    return web.json_response(group_out(g, 0))


async def edit_group(request):
    g = own_group(request)
    b = await body(request)
    name = str(b.get("name", g["name"])).strip()[:60] or g["name"]
    with db() as con:
        con.execute("UPDATE groups SET name=?, subject=?, members_only=? WHERE id=?",
                    (name, str(b.get("subject", g["subject"])).strip()[:60], 1 if b.get("members_only", g["members_only"]) else 0, g["id"]))
    return await group_detail(request)


async def delete_group(request):
    g = own_group(request)
    with db() as con:
        con.execute("DELETE FROM group_members WHERE group_id=?", (g["id"],))
        con.execute("DELETE FROM schedule WHERE group_id=?", (g["id"],))
        con.execute("DELETE FROM groups WHERE id=?", (g["id"],))
    return web.json_response({"ok": True})


async def regen_group_code(request):
    g = own_group(request)
    with db() as con:
        con.execute("UPDATE groups SET code=? WHERE id=?", (new_group_code(), g["id"]))
    return await group_detail(request)


def student_stats(student_uid, teacher_uid):
    """Talabaning shu oʻqituvchi darslaridagi davomati va test natijalari."""
    sid = profile_of(student_uid).get("sid")
    if not sid:
        return {"attended": 0, "lessons": 0, "tests": 0, "avg": None, "recent": []}
    with db() as con:
        ls = con.execute("SELECT id, topic, created, attendance FROM lessons WHERE user_id=? ORDER BY created DESC", (teacher_uid,)).fetchall()
        at = con.execute("SELECT a.lesson_id, a.score, a.total FROM attempts a JOIN lessons l ON l.id=a.lesson_id WHERE l.user_id=? AND a.sid=?", (teacher_uid, sid)).fetchall()
    present = [l for l in ls if f'"sid": "{sid}"' in l["attendance"]]
    sc = {a["lesson_id"]: a for a in at}
    return {"attended": len(present), "lessons": len(ls), "tests": len(at),
            "avg": round(sum(a["score"] / a["total"] for a in at if a["total"]) / len(at) * 100) if at else None,
            "recent": [{"topic": l["topic"], "created": l["created"], "score": (sc[l["id"]]["score"] if l["id"] in sc else None),
                        "total": (sc[l["id"]]["total"] if l["id"] in sc else None)} for l in present[:8]]}


async def group_detail(request):
    g = own_group(request)
    with db() as con:
        ms = con.execute("SELECT u.*, m.joined FROM group_members m JOIN users u ON u.id=m.user_id WHERE m.group_id=? ORDER BY m.joined", (g["id"],)).fetchall()
        sch = con.execute("SELECT * FROM schedule WHERE group_id=? AND start>? ORDER BY start LIMIT 20", (g["id"], time.time() - 3600)).fetchall()
    members = []
    for u in ms:
        st = student_stats(u["id"], uid(request))
        members.append({**member_card(u, profile_of(u["id"])), "joined": u["joined"], "attended": st["attended"], "avg": st["avg"]})
    room = LIVE.get(group_live(g["id"]) or "")
    present = {v.get("uid") for v in ext(room)["attendees"].values()} if room else set()
    return web.json_response({**group_out(g, len(ms)), "members_list": members, "schedule": [dict(r) for r in sch],
                              "present": [m["id"] for m in members if m["id"] in present]})


async def search_students(request):
    q = request.query.get("q", "").strip().lower()[:60]
    if len(q) < 2:
        return web.json_response([])
    phone = norm_phone(q)
    with db() as con:
        rows = con.execute("SELECT * FROM users WHERE role='student' AND (login LIKE ? ESCAPE '\\' OR email LIKE ? ESCAPE '\\' OR (phone=? AND ?!='')) LIMIT 30",
                           (f"%{q.replace('%', '').replace('_', '')}%", f"%{q.replace('%', '').replace('_', '')}%", phone, phone)).fetchall()
        alls = con.execute("SELECT * FROM users WHERE role='student' LIMIT 2000").fetchall()
    found = {r["id"]: r for r in rows}
    for u in alls:  # ism boʻyicha ham qidiramiz
        if len(found) >= 15:
            break
        if q in (profile_of(u["id"]).get("name") or "").lower():
            found[u["id"]] = u
    return web.json_response([{**member_card(u, profile_of(u["id"])), "login": u["login"]} for u in list(found.values())[:15]])


async def add_member(request):
    g = own_group(request)
    b = await body(request)
    try:
        sid_uid = int(b.get("user_id"))
    except (TypeError, ValueError):
        return err("Talaba tanlanmagan")
    u = user_row(sid_uid)
    if not u or u["role"] != "student":
        return err("Faqat talaba akkauntini qoʻshish mumkin")
    with db() as con:
        con.execute("INSERT OR IGNORE INTO group_members(group_id,user_id,joined) VALUES(?,?,?)", (g["id"], u["id"], time.time()))
    await notify([u["id"]], "group", f"Siz «{g['name']}» guruhiga qoʻshildingiz", f"Oʻqituvchi: {profile_of(uid(request))['name']}", "/asista/l/#groups")
    return await group_detail(request)


async def remove_member(request):
    g = own_group(request)
    with db() as con:
        con.execute("DELETE FROM group_members WHERE group_id=? AND user_id=?", (g["id"], int(request.match_info["uid"])))
    return await group_detail(request)


async def member_profile(request):
    """Oʻqituvchi oʻz guruhidagi talabaning profilini koʻradi (Telegram guruhidagidek)."""
    su = int(request.match_info["uid"])
    with db() as con:
        gs = con.execute("SELECT g.id, g.name FROM groups g JOIN group_members m ON m.group_id=g.id WHERE g.owner=? AND m.user_id=?", (uid(request), su)).fetchall()
    if not gs:
        return err("Bu talaba guruhlaringizda yoʻq", 404)
    u = user_row(su)
    prof = profile_of(su)
    return web.json_response({**member_card(u, prof), "bio": prof.get("bio", ""), "login": u["login"],
                              "email": u["email"] if u["email_verified"] else "", "phone": u["phone"] if u["phone_verified"] else "",
                              "groups": [dict(g) for g in gs], "stats": student_stats(su, uid(request))})


async def add_schedule(request):
    g = own_group(request)
    b = await body(request)
    try:
        start = float(b.get("start"))
        dur = max(10, min(300, int(b.get("dur_min", 80))))
    except (TypeError, ValueError):
        return err("Vaqtni tanlang")
    if start < time.time() - 300:
        return err("Oʻtgan vaqtni tanlab boʻlmaydi")
    title = str(b.get("title", "")).strip()[:100] or g["name"]
    with db() as con:
        con.execute("INSERT INTO schedule(group_id,title,start,dur_min,notified,created) VALUES(?,?,?,?,0,?)", (g["id"], title, start, dur, time.time()))
        ids = [r[0] for r in con.execute("SELECT user_id FROM group_members WHERE group_id=?", (g["id"],))]
    when = time.strftime("%d.%m %H:%M", time.localtime(start))
    await notify(ids, "schedule", f"«{g['name']}»: yangi dars {when}", title, "/asista/l/#groups")
    return await group_detail(request)


async def delete_schedule(request):
    with db() as con:
        r = con.execute("SELECT s.id FROM schedule s JOIN groups g ON g.id=s.group_id WHERE s.id=? AND g.owner=?", (int(request.match_info["sid"]), uid(request))).fetchone()
        if r:
            con.execute("DELETE FROM schedule WHERE id=?", (r["id"],))
    return web.json_response({"ok": True})


async def scheduler(app):
    """Har daqiqada: 10 daqiqa qolganda va dars vaqti kelganda guruh aʼzolariga eslatma."""
    while True:
        try:
            now = time.time()
            with db() as con:
                due = con.execute("SELECT s.*, g.name gname, g.owner FROM schedule s JOIN groups g ON g.id=s.group_id "
                                  "WHERE (s.notified=0 AND s.start-600<=?) OR (s.notified=1 AND s.start<=?)", (now, now)).fetchall()
            for s in due:
                with db() as con:
                    ids = [r[0] for r in con.execute("SELECT user_id FROM group_members WHERE group_id=?", (s["group_id"],))]
                    con.execute("UPDATE schedule SET notified=? WHERE id=?", (2 if s["start"] <= now else 1, s["id"]))
                if s["start"] <= now:
                    await notify(ids + [s["owner"]], "start", f"Dars vaqti: «{s['gname']}»", s["title"], "/asista/l/#groups")
                else:
                    await notify(ids + [s["owner"]], "soon", f"10 daqiqadan soʻng dars: «{s['gname']}»", s["title"], "/asista/l/#groups")
        except Exception:
            log.exception("scheduler")
        await asyncio.sleep(60)


# --- talaba tomoni: guruhlarim ---
async def my_groups(request):
    with db() as con:
        gs = con.execute("SELECT g.*, (SELECT COUNT(*) FROM group_members x WHERE x.group_id=g.id) n FROM groups g JOIN group_members m ON m.group_id=g.id WHERE m.user_id=? ORDER BY m.joined DESC", (uid(request),)).fetchall()
    out = []
    for g in gs:
        t = user_row(g["owner"])
        out.append({**{k: v for k, v in group_out(g, g["n"]).items() if k != "code"}, "teacher": profile_of(g["owner"])["name"], "teacher_avatar": avatar_url(t), "teacher_id": g["owner"]})
    return web.json_response(out)


async def join_group(request):
    if limited(request, 10, "gjoin", key=uid(request)):
        return err("Juda tez, biroz kuting", 429)
    b = await body(request)
    code = str(b.get("code", "")).strip().upper()
    with db() as con:
        g = con.execute("SELECT * FROM groups WHERE code=?", (code,)).fetchone()
        if not g:
            return err("Guruh topilmadi. Havola yoki kodni tekshiring")
        con.execute("INSERT OR IGNORE INTO group_members(group_id,user_id,joined) VALUES(?,?,?)", (g["id"], uid(request), time.time()))
    return web.json_response({"id": g["id"], "name": g["name"]})


async def leave_group(request):
    with db() as con:
        con.execute("DELETE FROM group_members WHERE group_id=? AND user_id=?", (int(request.match_info["id"]), uid(request)))
    return web.json_response({"ok": True})


async def public_group(request):
    with db() as con:
        g = con.execute("SELECT g.*, (SELECT COUNT(*) FROM group_members m WHERE m.group_id=g.id) n FROM groups g WHERE code=?", (request.match_info["code"].upper(),)).fetchone()
    if not g:
        return err("Guruh topilmadi yoki havola yangilangan", 404)
    return web.json_response({"name": g["name"], "subject": g["subject"], "members": g["n"], "teacher": profile_of(g["owner"])["name"], "teacher_avatar": avatar_url(user_row(g["owner"]))})


def session_user(request):
    """Ochiq yoʻllarda ixtiyoriy: cookie boʻlsa foydalanuvchi id si."""
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    with db() as con:
        r = con.execute("SELECT user_id, created FROM sessions WHERE token=?", (token,)).fetchone()
    return r["user_id"] if r and time.time() - r["created"] < SESSION_DAYS * 86400 else None


async def live_hand(request):
    room = live_room(request, owner=False)
    b = await body(request)
    if student_limited(request, b, 20, "hand"):
        return err("Juda tez", 429)
    sid = student_id(b)
    a = ext(room)
    if sid not in a["attendees"]:
        return err("Avval darsga kiring")
    hands = a.setdefault("hands", {})
    if b.get("on"):
        hands[sid] = time.time()
    else:
        hands.pop(sid, None)
    return web.json_response({"ok": True})


async def live_hands_clear(request):
    room = live_room(request)
    ext(room)["hands"] = {}
    return web.json_response(audience(room))


# ---------------- real-time kanal (SSE): xabarlar, javoblar, bildirishnomalar ----------------
HUB_U: dict = defaultdict(set)   # oʻqituvchi/akkaunt id -> navbatlar
HUB_S: dict = defaultdict(set)   # talaba sid -> navbatlar


def _emit(hub, key, ev):
    msg = json.dumps(ev, ensure_ascii=False)
    for q in list(hub.get(key, ())):
        if q.qsize() < 50:
            q.put_nowait(msg)


def emit_user(user_id, ev):
    _emit(HUB_U, user_id, ev)


def emit_sid(sid, ev):
    _emit(HUB_S, sid, ev)


async def _sse(request, hub, key):
    if len(hub[key]) >= 8:  # bitta foydalanuvchiga koʻpi bilan 8 ta ochiq oyna
        return err("Juda koʻp ochiq oyna", 429)
    resp = web.StreamResponse(headers={"Content-Type": "text/event-stream", "Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
    await resp.prepare(request)
    q: asyncio.Queue = asyncio.Queue()
    hub[key].add(q)
    try:
        await resp.write(b"data: {\"type\":\"hello\"}\n\n")
        while True:
            try:
                msg = await asyncio.wait_for(q.get(), timeout=15)
            except asyncio.TimeoutError:
                await sse_write(request, resp, ": ping\n\n")
                continue
            if msg is None:  # server oʻchyapti
                break
            await sse_write(request, resp, f"data: {msg}\n\n")
    except (ConnectionResetError, asyncio.CancelledError):
        pass
    finally:
        hub[key].discard(q)
        if not hub[key]:
            hub.pop(key, None)
    return resp


async def me_stream(request):
    return await _sse(request, HUB_U, uid(request))


async def public_stream(request):
    sid = student_id({"sid": request.query.get("sid", "")})
    return await _sse(request, HUB_S, sid)


# ---------------- suhbatlar: talaba ↔ oʻqituvchi (Telegram uslubida) ----------------
def chat_student_name(sid, fallback=""):
    """Suhbatdagi talaba nomi: akkaunt boʻlsa profildan, boʻlmasa oxirgi xabardagi ism."""
    with db() as con:
        for (k, v) in con.execute("SELECT k, v FROM kv WHERE k LIKE 'profile:%' AND v LIKE ?", (f'%"sid": "{sid}"%',)).fetchall():
            prof = json.loads(v)
            if prof.get("sid") == sid:
                u = user_row(int(k.split(":")[1]))
                return prof.get("name") or fallback, avatar_url(u), u["id"] if u else None
        r = con.execute("SELECT name FROM chat WHERE sid=? AND sender='s' AND name!='' ORDER BY id DESC LIMIT 1", (sid,)).fetchone()
    return (r["name"] if r else fallback) or "Talaba", None, None


def note_snap(note_id):
    if not note_id:
        return None
    with db() as con:
        n = con.execute("SELECT * FROM notes WHERE id=?", (note_id,)).fetchone()
    if not n:
        return None
    return {"id": n["id"], "topic": n["topic"], "created": n["created"], "board": json.loads(n["board"]), "lines": json.loads(n["lines"]),
            "audio": bool(n["audio"]), "dur": n["dur"]}


def chat_rows(teacher_id, sid, limit=200):
    with db() as con:
        rows = con.execute("SELECT * FROM chat WHERE teacher_id=? AND sid=? ORDER BY id DESC LIMIT ?", (teacher_id, sid, limit)).fetchall()
    out = []
    for r in reversed(rows):
        out.append({"id": r["id"], "from": r["sender"], "text": r["text"], "created": r["created"], "seen": bool(r["seen"]), "note": note_snap(r["note_id"])})
    return out


VIEWING: dict = {}   # ("t", teacher_id, sid) yoki ("s", sid, teacher_id) -> oxirgi signal vaqti


def viewing_prune():
    if len(VIEWING) > 5000:
        now = time.time()
        for k, v in list(VIEWING.items()):
            if now - v > 35:
                VIEWING.pop(k, None)


def is_viewing(key):
    return time.time() - VIEWING.get(key, 0) < 35


def chat_insert(teacher_id, sid, sender, text, name="", note_id=None):
    # qabul qiluvchi aynan shu suhbatni koʻrib turgan boʻlsa — xabar darhol oʻqilgan, bildirishnoma kerak emas
    looking = is_viewing(("t", teacher_id, sid)) if sender == "s" else is_viewing(("s", sid, teacher_id))
    with db() as con:
        cid = con.execute("INSERT INTO chat(teacher_id,sid,sender,name,text,note_id,created,seen) VALUES(?,?,?,?,?,?,?,?)",
                          (teacher_id, sid, sender, name[:60], text[:3000], note_id, time.time(), 1 if looking else 0)).lastrowid
    msg = {"id": cid, "from": sender, "text": text[:3000], "created": time.time(), "seen": looking, "note": note_snap(note_id), "live": looking}
    # bildirishnoma: faqat "yangi xabar" (matnsiz); bir suhbatdan kelganlar telefonda bitta bildirishnomaga birlashadi
    if sender == "s":
        emit_user(teacher_id, {"type": "chat", "sid": sid, "name": name, "msg": msg})
        if not looking:
          _bg(notify([teacher_id], "chat", "Yangi xabar", f"{chat_student_name(sid, name)[0]} sizga xabar yubordi", "/asista/#inbox",
                   ref=f"chat:{sid}", tag=f"chat-{sid}"))
    else:
        tname = profile_of(teacher_id)["name"]
        emit_sid(sid, {"type": "chat", "teacher": teacher_id, "teacher_name": tname, "msg": msg})
        su = chat_student_name(sid)[2]
        if su and not looking:
            _bg(notify([su], "chat", "Yangi xabar", f"{tname} sizga xabar yubordi", "/asista/l/#chat", ref=f"chat:t{teacher_id}", tag=f"chat-t{teacher_id}"))
    return msg


_BG = set()


def _bg(coro):
    t = asyncio.get_running_loop().create_task(coro)
    _BG.add(t)
    t.add_done_callback(_BG.discard)


def student_teachers(sid):
    """Talaba yoza oladigan oʻqituvchilar: guruhlari, qatnashgan darslari, saqlangan joylari, avvalgi suhbatlari."""
    ids = set()
    with db() as con:
        for (k, v) in con.execute("SELECT k, v FROM kv WHERE k LIKE 'profile:%' AND v LIKE ?", (f'%"sid": "{sid}"%',)).fetchall():
            if json.loads(v).get("sid") == sid:
                ids |= {r[0] for r in con.execute("SELECT g.owner FROM groups g JOIN group_members m ON m.group_id=g.id WHERE m.user_id=?", (int(k.split(":")[1]),))}
        ids |= {r[0] for r in con.execute("SELECT user_id FROM lessons WHERE attendance LIKE ?", (f'%"sid": "{sid}"%',))}
        ids |= {r[0] for r in con.execute("SELECT teacher_id FROM notes WHERE sid=?", (sid,))}
        ids |= {r[0] for r in con.execute("SELECT teacher_id FROM chat WHERE sid=?", (sid,))}
        ids |= {r[0] for r in con.execute("SELECT l.user_id FROM attempts a JOIN lessons l ON l.id=a.lesson_id WHERE a.sid=?", (sid,))}
    ids |= {room.get("uid") for room in LIVE.values() if sid in room.get("aud", {}).get("attendees", {})}  # hozirgi jonli dars
    return {i for i in ids if i}


# --- talaba tomoni (sid boʻyicha) ---
async def s_chat_threads(request):
    b = await body(request)
    if student_limited(request, b, 40, "cthreads"):
        return err("Juda koʻp soʻrov", 429)
    sid = student_id(b)
    out = []
    with db() as con:
        last = {r["teacher_id"]: r for r in con.execute("SELECT c.* FROM chat c JOIN (SELECT teacher_id, MAX(id) mid FROM chat WHERE sid=? GROUP BY teacher_id) x ON x.mid=c.id", (sid,)).fetchall()}
        unread = dict(con.execute("SELECT teacher_id, COUNT(*) FROM chat WHERE sid=? AND sender='t' AND seen=0 GROUP BY teacher_id", (sid,)).fetchall())
    for t in student_teachers(sid):
        u = user_row(t)
        if not u:
            continue
        prof = profile_of(t)
        lr = last.get(t)
        out.append({"teacher_id": t, "name": prof["name"] or u["login"], "title": " · ".join(x for x in (prof.get("title"), prof.get("department")) if x),
                    "avatar": avatar_url(u), "last": ({"text": lr["text"], "from": lr["sender"], "created": lr["created"], "note": bool(lr["note_id"])} if lr else None),
                    "unread": unread.get(t, 0)})
    out.sort(key=lambda x: -(x["last"]["created"] if x["last"] else 0))
    return web.json_response(out)


async def s_chat_messages(request):
    b = await body(request)
    if student_limited(request, b, 60, "cmsgs"):
        return err("Juda koʻp soʻrov", 429)
    sid = student_id(b)
    try:
        t = int(b.get("teacher_id"))
    except (TypeError, ValueError):
        return err("Oʻqituvchi tanlanmagan")
    if t not in student_teachers(sid):
        return err("Bu oʻqituvchi bilan suhbat yoʻq", 404)
    with db() as con:
        n = con.execute("UPDATE chat SET seen=1 WHERE teacher_id=? AND sid=? AND sender='t' AND seen=0", (t, sid)).rowcount
    if n:
        emit_user(t, {"type": "chat_seen", "sid": sid})
    su = chat_student_name(sid)[2]
    if su:  # suhbat ochildi — shu suhbatga oid bildirishnomalar oʻqildi
        with db() as con:
            if con.execute("UPDATE notifications SET read=1 WHERE user_id=? AND ref=? AND read=0", (su, f"chat:t{t}")).rowcount:
                emit_sid(sid, {"type": "notif_sync"})
    u = user_row(t)
    prof = profile_of(t)
    return web.json_response({"teacher": {"id": t, "name": prof["name"], "avatar": avatar_url(u), "title": prof.get("title", "")}, "messages": chat_rows(t, sid)})


async def s_chat_send(request):
    b = await body(request)
    if student_limited(request, b, 20, "csend", ip_per_min=200):
        return err("Juda tez yozyapsiz, biroz kuting", 429)
    sid = student_id(b)
    text = str(b.get("text", "")).strip()
    try:
        t = int(b.get("teacher_id"))
    except (TypeError, ValueError):
        return err("Oʻqituvchi tanlanmagan")
    if not text:
        return err("Xabar boʻsh")
    if t not in student_teachers(sid):
        return err("Bu oʻqituvchiga yozib boʻlmaydi")
    name = str(b.get("name", "")).strip()[:60]
    return web.json_response(chat_insert(t, sid, "s", text, name))


async def s_note_audio_for_chat(request):
    return audio_response(own_note(request, student_id({"sid": request.query.get("sid", "")})))


# --- oʻqituvchi tomoni ---
async def t_chat_threads(request):
    with db() as con:
        rows = con.execute("SELECT c.* FROM chat c JOIN (SELECT sid, MAX(id) mid FROM chat WHERE teacher_id=? GROUP BY sid) x ON x.mid=c.id ORDER BY c.id DESC LIMIT 300", (uid(request),)).fetchall()
        unread = dict(con.execute("SELECT sid, COUNT(*) FROM chat WHERE teacher_id=? AND sender='s' AND seen=0 GROUP BY sid", (uid(request),)).fetchall())
    out = []
    for r in rows:
        name, av, su = chat_student_name(r["sid"], r["name"])
        out.append({"sid": r["sid"], "name": name, "avatar": av, "uid": su, "last": {"text": r["text"], "from": r["sender"], "created": r["created"], "note": bool(r["note_id"])},
                    "unread": unread.get(r["sid"], 0)})
    return web.json_response(out)


async def t_chat_messages(request):
    sid = student_id({"sid": request.match_info["sid"]})
    with db() as con:
        known = con.execute("SELECT 1 FROM chat WHERE teacher_id=? AND sid=?", (uid(request), sid)).fetchone()
    # yangi suhbat: talaba oʻqituvchiga bogʻlangan boʻlsa — boʻsh suhbat ochiladi (profil oynasidan "Xabar yozish")
    if not known and uid(request) not in student_teachers(sid):
        return err("Suhbat topilmadi", 404)
    with db() as con:
        n = con.execute("UPDATE chat SET seen=1 WHERE teacher_id=? AND sid=? AND sender='s' AND seen=0", (uid(request), sid)).rowcount
    if n:
        emit_sid(sid, {"type": "chat_seen", "teacher": uid(request)})
    with db() as con:  # suhbat ochildi — shu suhbatga oid bildirishnomalar oʻqildi
        if con.execute("UPDATE notifications SET read=1 WHERE user_id=? AND ref=? AND read=0", (uid(request), f"chat:{sid}")).rowcount:
            emit_user(uid(request), {"type": "notif_sync"})
    name, av, su = chat_student_name(sid)
    return web.json_response({"student": {"sid": sid, "name": name, "avatar": av, "uid": su}, "messages": chat_rows(uid(request), sid)})


async def t_chat_send(request):
    sid = student_id({"sid": request.match_info["sid"]})
    if limited(request, 40, "tsend", key=uid(request)):
        return err("Juda tez", 429)
    b = await body(request)
    text = str(b.get("text", "")).strip()
    if not text:
        return err("Xabar boʻsh")
    with db() as con:
        known = con.execute("SELECT 1 FROM chat WHERE teacher_id=? AND sid=?", (uid(request), sid)).fetchone()
    # suhbatni oʻqituvchi ham boshlay oladi — agar talaba uning guruhi/darsi orqali bogʻlangan boʻlsa
    if not known and uid(request) not in student_teachers(sid):
        return err("Suhbat topilmadi", 404)
    return web.json_response(chat_insert(uid(request), sid, "t", text))


async def t_chat_draft(request):
    if limited(request, 15, "draft", key=uid(request)):
        return err("Juda koʻp soʻrov", 429)
    sid = student_id({"sid": request.match_info["sid"]})
    msgs = chat_rows(uid(request), sid, 12)
    last_q = next((m for m in reversed(msgs) if m["from"] == "s"), None)
    if not last_q:
        return err("Talaba savoli topilmadi")
    note = next((m["note"] for m in reversed(msgs) if m["note"]), None)
    board = note["board"] if note else {}
    user = json.dumps({"mavzu": board.get("topic", ""), "doska": [{k: c.get(k) for k in ("type", "title", "text", "expr", "items") if c.get(k)} for c in board.get("cards", [])][:12],
                       "oqituvchi_gaplari": note["lines"] if note else [], "suhbat": [{"kim": "talaba" if m["from"] == "s" else "oʻqituvchi", "matn": m["text"]} for m in msgs[-8:]],
                       "talaba_savoli": last_q["text"]}, ensure_ascii=False)
    try:
        res = await llm_json(request.app, REPLY_SYS, user, max_tokens=900)
    except AIError as e:
        return err(str(e), 502)
    return web.json_response({"reply": detex(str(res.get("reply", "")))[:3000]})


# --- profil oynasi (Telegram kabi): kim kimni koʻra oladi — oʻqituvchi oʻziga bogʻlangan talabani, talaba oʻz oʻqituvchisini ---
async def t_person(request):
    t = uid(request)
    q = request.query
    if q.get("uid"):
        try:
            u = user_row(int(q["uid"]))
        except ValueError:
            u = None
        if not u or u["role"] != "student":
            return err("Profil topilmadi", 404)
        sid = profile_of(u["id"]).get("sid")
    else:
        sid = str(q.get("sid", ""))
        if not SID_RE.match(sid) or "_" in sid:
            return err("Profil topilmadi", 404)
    if not sid or t not in student_teachers(sid):
        return err("Profil topilmadi", 404)
    live_name = next((room["aud"]["attendees"][sid].get("name", "") for room in LIVE.values()
                      if room.get("uid") == t and sid in room.get("aud", {}).get("attendees", {})), "")
    name, av, su = chat_student_name(sid, live_name)
    prof = profile_of(su) if su else {}
    groups = []
    if su:
        with db() as con:
            groups = [dict(g) for g in con.execute("SELECT g.id, g.name FROM groups g JOIN group_members m ON m.group_id=g.id WHERE g.owner=? AND m.user_id=?", (t, su))]
    return web.json_response({"kind": "student", "key": sid, "uid": su, "name": name, "avatar": av,
                              "sub": "Talaba" + (" · " + prof["group"] if prof.get("group") else "") + ("" if su else " · akkauntsiz"),
                              "bio": prof.get("bio", ""), "groups": groups, "can_message": True})


async def s_person(request):
    b = await body(request)
    if student_limited(request, b, 60, "person"):
        return err("Juda koʻp soʻrov", 429)
    sid = student_id(b)
    try:
        t = int(b.get("teacher_id"))
    except (TypeError, ValueError):
        return err("Profil topilmadi", 404)
    if t not in student_teachers(sid):
        return err("Profil topilmadi", 404)
    u = user_row(t)
    if not u:
        return err("Profil topilmadi", 404)
    prof = profile_of(t)
    sub = " · ".join(x for x in (prof.get("title"), prof.get("department"), prof.get("university")) if x) or "Oʻqituvchi"
    return web.json_response({"kind": "teacher", "key": str(t), "name": prof["name"], "avatar": avatar_url(u), "sub": sub,
                              "bio": prof.get("bio", ""), "subjects": prof.get("subjects", []), "can_message": True})


async def set_my_lang(request):
    b = await body(request)
    lang = str(b.get("lang", "")).lower()
    if lang not in LANGS:
        return err("Notoʻgʻri til")
    prof, _ = kv_get(f"profile:{uid(request)}", {})
    prof = prof or {}
    prof["lang"] = lang
    kv_set(f"profile:{uid(request)}", prof)
    return web.json_response({"ok": True, "lang": lang})


async def t_chat_viewing(request):
    sid = student_id({"sid": request.match_info["sid"]})
    b = await body(request)
    k = ("t", uid(request), sid)
    if b.get("on"):
        viewing_prune()
        VIEWING[k] = time.time()
    else:
        VIEWING.pop(k, None)
    return web.json_response({"ok": True})


async def s_chat_viewing(request):
    b = await body(request)
    if student_limited(request, b, 30, "cview"):
        return err("Juda tez", 429)
    sid = student_id(b)
    try:
        k = ("s", sid, int(b.get("teacher_id")))
    except (TypeError, ValueError):
        return err("Oʻqituvchi tanlanmagan")
    if b.get("on"):
        if k[2] not in student_teachers(sid):
            return err("Bu oʻqituvchi bilan suhbat yoʻq", 404)
        viewing_prune()
        VIEWING[k] = time.time()
    else:
        VIEWING.pop(k, None)
    return web.json_response({"ok": True})


async def t_note_audio(request):
    with db() as con:
        n = con.execute("SELECT * FROM notes WHERE id=? AND teacher_id=?", (int(request.match_info["id"]), uid(request))).fetchone()
    if not n:
        raise http_err(web.HTTPNotFound, "Ovoz yoʻq")
    return audio_response(n)


def migrate_chat():
    """Eski "savol-javob" xabarlarini suhbatlarga bir marta koʻchiradi."""
    with db() as con:
        if con.execute("SELECT 1 FROM kv WHERE k='chat_migrated'").fetchone():
            return
        for m in con.execute("SELECT * FROM messages ORDER BY id").fetchall():
            con.execute("INSERT INTO chat(teacher_id,sid,sender,name,text,note_id,created,seen) VALUES(?,?,?,?,?,?,?,?)",
                        (m["teacher_id"], m["sid"], "s", m["name"], m["text"], m["note_id"], m["created"], 1 if m["seen"] else 0))
            if m["reply"]:
                con.execute("INSERT INTO chat(teacher_id,sid,sender,name,text,note_id,created,seen) VALUES(?,?,?,?,?,?,?,1)",
                            (m["teacher_id"], m["sid"], "t", "", m["reply"], None, m["replied"] or m["created"]))
        con.execute("INSERT INTO kv(k,v,updated) VALUES('chat_migrated','1',?)", (time.time(),))


# ---------------- app ----------------
PUBLIC_API = ("/asista/api/health", "/asista/api/auth/login", "/asista/api/auth/register", "/asista/api/public/")


@web.middleware
async def guard(request, handler):
    path = request.path
    hl = (request.headers.get("X-Lang") or "").lower()
    LANG.set(hl if hl in LANGS else "uz")
    if request.method in ("POST", "PUT", "PATCH", "DELETE") and path.startswith("/asista/api/"):
        origin = request.headers.get("Origin")
        if origin and origin.split("://", 1)[-1] != request.headers.get("X-Forwarded-Host", request.host):
            return err("Ruxsat etilmagan manba", 403)
        if not path.endswith(("/stt", "/materials", "/audio", "/image")) and (request.content_length or 0) > 1_000_000:
            return err("Soʻrov juda katta", 413)
    if path.startswith("/asista/api/") and not path.startswith(PUBLIC_API):
        token = request.cookies.get(COOKIE)
        row = None
        if token:
            with db() as con:
                row = con.execute("SELECT user_id, created FROM sessions WHERE token=?", (token,)).fetchone()
        if not row or time.time() - row["created"] > SESSION_DAYS * 86400:
            return err("Kirish talab qilinadi", 401)
        request["user_id"] = row["user_id"]
        # talaba akkaunti oʻqituvchi boʻlimlariga (AI, darslar, efir boshqaruvi) kira olmaydi
        if not path.startswith(("/asista/api/auth/", "/asista/api/student/", "/asista/api/me/")):
            with db() as con:
                role = con.execute("SELECT role FROM users WHERE id=?", (row["user_id"],)).fetchone()
            if role and role["role"] == "student":
                return err("Bu boʻlim oʻqituvchilar uchun", 403)
    try:
        # statik fayl yoʻq boʻlsa (aiohttp buni kech, javob yuborishda aniqlaydi) — oldindan tekshiramiz
        fn = request.match_info.get("filename")
        if request.method == "GET" and fn is not None and not path.startswith("/asista/api/"):
            fp = (WWW / fn).resolve()
            if not str(fp).startswith(str(WWW.resolve())) or not fp.is_file():
                raise web.HTTPNotFound()
        resp = await handler(request)
        if path.endswith(".apk"):  # Android "ilova" deb tanisin va oʻrnatishni taklif qilsin
            resp.headers["Content-Type"] = "application/vnd.android.package-archive"
            resp.headers["Content-Disposition"] = f'attachment; filename="{path.rsplit("/", 1)[-1]}"'
        if not resp.prepared:
            resp.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
            resp.headers.setdefault("X-Content-Type-Options", "nosniff")
            resp.headers.setdefault("Referrer-Policy", "same-origin")
        return resp
    except web.HTTPNotFound:
        # API emas, sahifa soʻralgan boʻlsa — chiroyli 404 sahifa
        if request.method == "GET" and not path.startswith("/asista/api/"):
            return web.Response(text=(WWW / "404.html").read_text(encoding="utf-8"), status=404, content_type="text/html",
                                headers={"Cache-Control": "no-cache", "X-Frame-Options": "SAMEORIGIN", "X-Content-Type-Options": "nosniff"})
        raise
    except web.HTTPException:
        raise
    except Exception:
        log.exception("Ishlov xatosi: %s", path)
        return err("Server xatosi, qayta urinib koʻring", 500)


def page(name):
    async def h(request):
        return web.FileResponse(WWW / name, headers={"Cache-Control": "no-cache"})
    return h


async def on_start(app):
    app["http"] = aiohttp.ClientSession()
    app["sched"] = asyncio.create_task(scheduler(app))


async def on_shutdown(app):
    """Ochiq oqimlarni darhol yopamiz (talabalar oʻzi qayta ulanadi), aks holda server ularni kutib 2 daqiqacha oʻchmay turardi.
    Bu dars tugagani emas: "end" yuborilmaydi."""
    for code, room in list(LIVE.items()):
        live_save(code)
        for s in list(room["subs"]):
            s.close("restart")
    for hub in (HUB_U, HUB_S):
        for qs in list(hub.values()):
            for q in list(qs):
                q.put_nowait(None)


async def on_stop(app):
    app["sched"].cancel()
    for code in list(LIVE):
        live_save(code)
    await app["http"].close()


def make_app():
    init_db()
    control.init(sys.modules[__name__])
    migrate_chat()
    live_restore()
    app = web.Application(middlewares=[guard], client_max_size=25 * 1024 * 1024)
    app.on_startup.append(on_start)
    app.on_shutdown.append(on_shutdown)
    app.on_cleanup.append(on_stop)
    r = app.router
    a = "/asista/api"
    r.add_get("/", lambda req: web.HTTPFound("/asista/"))
    r.add_get("/asista", lambda req: web.HTTPFound("/asista/"))
    r.add_get("/asista/", page("index.html"))
    r.add_get("/asista/s/{token}", page("student.html"))
    r.add_get("/asista/l/{code}", page("student.html"))
    r.add_get("/asista/l/", page("student.html"))
    r.add_get("/asista/g/{code}", page("student.html"))
    r.add_get("/.well-known/assetlinks.json", lambda req: web.FileResponse(BASE / "www" / "assetlinks.json", headers={"Content-Type": "application/json"}))
    control.setup(r)
    r.add_get(f"{a}/health", health)
    r.add_post(f"{a}/auth/register", register)
    r.add_post(f"{a}/auth/login", login)
    r.add_post(f"{a}/auth/logout", logout)
    r.add_get(f"{a}/auth/me", me)
    r.add_post(f"{a}/auth/password", change_password)
    r.add_post(f"{a}/auth/claim", claim_device)
    r.add_put(f"{a}/student/profile", student_profile)
    r.add_get(f"{a}/me/profile", my_profile)
    r.add_put(f"{a}/me/profile", put_my_profile)
    r.add_post(f"{a}/me/avatar", upload_avatar)
    r.add_delete(f"{a}/me/avatar", delete_avatar)
    r.add_post(f"{a}/me/verify/send", verify_send)
    r.add_post(f"{a}/me/verify/check", verify_check)
    r.add_post(f"{a}/me/contact", set_contact)
    r.add_post(f"{a}/me/lang", set_my_lang)
    r.add_get(f"{a}/people/card", t_person)
    r.add_post(f"{a}/public/people/teacher", s_person)
    r.add_get(f"{a}/me/notifications", my_notifications)
    r.add_get(f"{a}/me/stream", me_stream)
    r.add_get(f"{a}/public/stream", public_stream)
    r.add_post(f"{a}/me/notifications/read", read_notifications)
    r.add_post(f"{a}/me/push", push_subscribe)
    r.add_get(f"{a}/public/push-key", push_key)
    r.add_get(f"{a}/public/avatar/{{uid:\\d+}}", public_avatar)
    r.add_get(f"{a}/public/group/{{code}}", public_group)
    r.add_get(f"{a}/groups", list_groups)
    r.add_post(f"{a}/groups", create_group)
    r.add_get(f"{a}/groups/{{id:\\d+}}", group_detail)
    r.add_patch(f"{a}/groups/{{id:\\d+}}", edit_group)
    r.add_delete(f"{a}/groups/{{id:\\d+}}", delete_group)
    r.add_post(f"{a}/groups/{{id:\\d+}}/code", regen_group_code)
    r.add_post(f"{a}/groups/{{id:\\d+}}/members", add_member)
    r.add_delete(f"{a}/groups/{{id:\\d+}}/members/{{uid:\\d+}}", remove_member)
    r.add_post(f"{a}/groups/{{id:\\d+}}/schedule", add_schedule)
    r.add_delete(f"{a}/schedule/{{sid:\\d+}}", delete_schedule)
    r.add_get(f"{a}/members/{{uid:\\d+}}", member_profile)
    r.add_get(f"{a}/users/search", search_students)
    r.add_get(f"{a}/student/groups", my_groups)
    r.add_post(f"{a}/student/groups/join", join_group)
    r.add_delete(f"{a}/student/groups/{{id:\\d+}}", leave_group)
    r.add_post(f"{a}/live/{{code}}/group", live_set_group)
    r.add_post(f"{a}/public/live/{{code}}/hand", live_hand)
    r.add_delete(f"{a}/live/{{code}}/hands", live_hands_clear)
    r.add_post(f"{a}/analyze", analyze)
    r.add_post(f"{a}/finish", finish)
    r.add_post(f"{a}/stt", stt)
    r.add_post(f"{a}/search", search)
    r.add_get(f"{a}/stats", stats)
    r.add_get(f"{a}/materials", list_materials)
    r.add_get(f"{a}/plans", list_plans)
    r.add_post(f"{a}/plans", make_plan)
    r.add_get(f"{a}/plans/{{id:\\d+}}", get_plan)
    r.add_patch(f"{a}/plans/{{id:\\d+}}", edit_plan)
    r.add_delete(f"{a}/plans/{{id:\\d+}}", delete_plan)
    r.add_post(f"{a}/materials", upload_material)
    r.add_delete(f"{a}/materials/{{id:\\d+}}", delete_material)
    r.add_get(f"{a}/admin/overview", admin_overview)
    r.add_get(f"{a}/profile", get_profile)
    r.add_put(f"{a}/profile", put_profile)
    r.add_get(f"{a}/prepare", get_prep)
    r.add_post(f"{a}/prepare", make_prep)
    r.add_post(f"{a}/prepare/check", check_prep)
    r.add_get(f"{a}/lessons", list_lessons)
    r.add_post(f"{a}/lessons", save_lesson)
    r.add_get(f"{a}/lessons/{{id:\\d+}}", get_lesson)
    r.add_delete(f"{a}/lessons/{{id:\\d+}}", delete_lesson)
    r.add_post(f"{a}/lessons/{{id:\\d+}}/reshare", reshare_lesson)
    r.add_patch(f"{a}/lessons/{{id:\\d+}}", edit_lesson)
    r.add_get(f"{a}/lessons/{{id:\\d+}}/export.csv", export_lesson)
    r.add_get(f"{a}/live", live_mine)
    r.add_post(f"{a}/live", live_start)
    r.add_post(f"{a}/live/{{code}}", live_push)
    r.add_delete(f"{a}/live/{{code}}", live_stop)
    r.add_get(f"{a}/public/lesson/{{token}}", public_lesson)
    r.add_post(f"{a}/public/lesson/{{token}}/attempt", public_attempt)
    r.add_get(f"{a}/public/live/{{code}}", public_live)
    r.add_post(f"{a}/public/my", public_my)
    r.add_post(f"{a}/public/live/{{code}}/note", note_start)
    r.add_post(f"{a}/public/notes/{{id:\\d+}}/audio", note_audio)
    r.add_get(f"{a}/public/notes/{{id:\\d+}}/audio", note_audio_get)
    r.add_post(f"{a}/public/notes", my_notes)
    r.add_post(f"{a}/public/notes/{{id:\\d+}}/ask", note_ask)
    r.add_post(f"{a}/public/notes/{{id:\\d+}}/delete", note_delete)
    r.add_get(f"{a}/inbox", inbox)
    r.add_get(f"{a}/inbox/count", inbox_count)
    r.add_get(f"{a}/chat", t_chat_threads)
    r.add_get(f"{a}/chat/{{sid}}", t_chat_messages)
    r.add_post(f"{a}/chat/{{sid}}/send", t_chat_send)
    r.add_post(f"{a}/chat/{{sid}}/draft", t_chat_draft)
    r.add_post(f"{a}/chat/{{sid}}/viewing", t_chat_viewing)
    r.add_post(f"{a}/public/chat/viewing", s_chat_viewing)
    r.add_get(f"{a}/chat/note/{{id:\\d+}}/audio", t_note_audio)
    r.add_post(f"{a}/public/chat/threads", s_chat_threads)
    r.add_post(f"{a}/public/chat/messages", s_chat_messages)
    r.add_post(f"{a}/public/chat/send", s_chat_send)
    r.add_post(f"{a}/inbox/{{id:\\d+}}/seen", inbox_seen)
    r.add_post(f"{a}/inbox/{{id:\\d+}}/reply", inbox_reply)
    r.add_post(f"{a}/inbox/{{id:\\d+}}/draft", inbox_draft)
    r.add_get(f"{a}/inbox/{{id:\\d+}}/audio", inbox_audio)
    r.add_get(f"{a}/public/live/{{code}}/stream", live_stream)
    r.add_post(f"{a}/public/live/{{code}}/react", live_react)
    r.add_post(f"{a}/public/live/{{code}}/ask", live_ask)
    r.add_post(f"{a}/public/live/{{code}}/join", live_join)
    r.add_post(f"{a}/public/live/{{code}}/vote", live_vote)
    r.add_get(f"{a}/live/{{code}}/audience", live_audience)
    r.add_post(f"{a}/live/{{code}}/questions/{{qid:\\d+}}/done", live_question_done)
    r.add_post(f"{a}/live/{{code}}/poll/suggest", live_poll_suggest)
    r.add_post(f"{a}/live/{{code}}/poll", live_poll_start)
    r.add_post(f"{a}/live/{{code}}/poll/reveal", live_poll_reveal)
    r.add_delete(f"{a}/live/{{code}}/poll", live_poll_close)
    r.add_static("/asista/", WWW)
    return app


def systemd_socket():
    """systemd socket activation: port systemdʼda ochiq turadi, qayta ishga tushishda soʻrovlar yoʻqolmaydi."""
    import socket
    if os.environ.get("LISTEN_PID") == str(os.getpid()) and int(os.environ.get("LISTEN_FDS", "0")) >= 1:
        sock = socket.socket(fileno=3)
        sock.setblocking(False)
        return sock
    return None


def raise_nofile():
    """systemd standart yumshoq chegarasi 1024: har talaba bitta ochiq ulanish, katta auditoriyaga kam."""
    import resource
    soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    want = 65536 if hard == resource.RLIM_INFINITY else min(65536, hard)
    if soft < want:
        resource.setrlimit(resource.RLIMIT_NOFILE, (want, hard))


if __name__ == "__main__":
    raise_nofile()
    sock = systemd_socket()
    if sock:
        web.run_app(make_app(), sock=sock, access_log=None, shutdown_timeout=8)
    else:
        web.run_app(make_app(), host="127.0.0.1", port=PORT, access_log=None, shutdown_timeout=8)
