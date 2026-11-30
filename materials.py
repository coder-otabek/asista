"""Oʻqituvchi yuklagan oʻquv materiallari: fayldan matn ajratish va dars parchasiga mos boʻlaklarni topish.

Qidiruv oddiy va tez: soʻz oʻzaklari (birinchi 5 harf) boʻyicha BM25 uslubidagi ball.
Oʻzbek tilidagi qoʻshimchalar (-lar, -ning, -da ...) oʻzakni oʻzgartirmaydi, shuning uchun prefiks yetarli.
"""
import io
import math
import re
import zipfile
from collections import Counter

CHUNK = 900          # bitta boʻlak uzunligi (belgi)
MAX_CHARS = 400_000  # bitta fayldan olinadigan matn chegarasi

_WORD = re.compile(r"[a-zA-Zа-яА-ЯёЁʻʼ'‘’ўқғҳЎҚҒҲ0-9]+")
STOP = {"va", "bu", "bilan", "uchun", "ham", "deb", "esa", "bir", "shu", "u", "ular", "biz", "siz", "men", "qanday",
        "nima", "agar", "lekin", "yoki", "emas", "edi", "boʻladi", "boʻlib", "kerak", "mumkin", "the", "and", "of", "и", "в", "на"}


class MaterialError(Exception):
    pass


def extract_text(name: str, data: bytes) -> str:
    low = name.lower()
    if low.endswith(".pdf"):
        from pypdf import PdfReader
        try:
            reader = PdfReader(io.BytesIO(data))
            text = "\n".join((p.extract_text() or "") for p in reader.pages[:400])
        except Exception as e:
            raise MaterialError(f"PDF oʻqilmadi: {e}") from e
        if len(text.strip()) < 50:
            raise MaterialError("PDF da matn topilmadi (skanerlangan rasm boʻlishi mumkin)")
    elif low.endswith(".docx"):
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                xml = z.read("word/document.xml").decode("utf-8", "ignore")
        except (zipfile.BadZipFile, KeyError) as e:
            raise MaterialError("Word fayl oʻqilmadi") from e
        xml = re.sub(r"</w:p>", "\n", xml)
        text = re.sub(r"<[^>]+>", "", xml)
        text = (text.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
                .replace("&quot;", '"').replace("&apos;", "'"))
    elif low.endswith((".txt", ".md")):
        text = data.decode("utf-8", "ignore")
    else:
        raise MaterialError("Faqat PDF, Word (.docx) yoki matn (.txt) fayl")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if len(text) < 50:
        raise MaterialError("Faylda yetarli matn yoʻq")
    return text[:MAX_CHARS]


def chunks(text: str) -> list[str]:
    """Matnni paragraf chegaralari boʻyicha ~CHUNK belgili boʻlaklarga ajratadi."""
    out, cur = [], ""
    for para in re.split(r"\n\s*\n|\n", text):
        para = para.strip()
        if not para:
            continue
        if len(cur) + len(para) + 1 > CHUNK and cur:
            out.append(cur)
            cur = ""
        while len(para) > CHUNK:
            out.append(para[:CHUNK])
            para = para[CHUNK:]
        cur = f"{cur} {para}".strip()
    if cur:
        out.append(cur)
    return out


def stems(text: str) -> list[str]:
    return [w[:5] for w in (m.group(0).lower().replace("’", "'").replace("ʻ", "'") for m in _WORD.finditer(text))
            if len(w) > 2 and w not in STOP]


_INDEX: dict = {}  # cache_key -> (items, df, avg): har soʻrovda qayta tokenlamaslik uchun


def drop_cache(cache_key) -> None:
    _INDEX.pop(cache_key, None)


def _index(docs, cache_key):
    if cache_key is not None and cache_key in _INDEX:
        return _INDEX[cache_key]
    items = [(src, ch, Counter(stems(ch))) for src, chs in docs for ch in chs]
    n = len(items) or 1
    df = Counter(t for _, _, tf in items for t in tf)
    avg = sum(sum(tf.values()) for _, _, tf in items) / n
    idx = (items, df, avg)
    if cache_key is not None:
        _INDEX[cache_key] = idx
    return idx


def search(query: str, docs: list[tuple[str, list[str]]], k: int = 3, cache_key=None) -> list[tuple[str, str]]:
    """docs: [(manba_nomi, [boʻlaklar])] → eng mos k ta (manba, boʻlak)."""
    q = Counter(stems(query))
    if not q:
        return []
    items, df, avg = _index(docs, cache_key)
    if not items:
        return []
    n = len(items)
    scored = []
    for src, ch, tf in items:
        ln = sum(tf.values()) or 1
        s = 0.0
        for t in q:
            if t in tf:
                idf = math.log(1 + (n - df[t] + .5) / (df[t] + .5))
                s += idf * tf[t] * 2.2 / (tf[t] + 1.2 * (.25 + .75 * ln / avg))
        if s > 0:
            scored.append((s, src, ch))
    scored.sort(reverse=True)
    return [(src, ch) for _, src, ch in scored[:k]]
