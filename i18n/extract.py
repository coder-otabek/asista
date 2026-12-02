"""ASISTA: UI matnlarini yigʻish (JS/HTML/server) -> i18n/strings.json"""
import re, json, glob, html
W = "/opt/asista/www/asista/"
LIT = re.compile(r'"((?:[^"\\\n]|\\.)*)"|\'((?:[^\'\\\n]|\\.)*)\'|`((?:[^`\\]|\\.)*)`')
TAG = re.compile(r"<[^>]*>")
ATTR = re.compile(r'(?:placeholder|title|aria-label|alt|data-tip)=(?:\\?"|\')([^"\'\\]+)')
UZC = re.compile(r"[ʻʼ]|\b(va|bilan|uchun|yoki|emas|kerak|qiling|boʻl|qil|yoʻq|bor|hali|sizga|bu|shu|kod|dars)\b", re.I)
CODEY = re.compile(r"[{};=<>\[\]\\|]|^\W*$|^[#.@/]|\.(js|css|png|svg|json|html)\b|^https?:|^[a-z_]+\.[a-z_]+|\bvar\(|px\b|^\d")
def keep(s):
    s = s.strip()
    if len(s) < 2 or len(s) > 400 or CODEY.search(s): return None
    if not re.search(r"[A-Za-zʻʼ]{2}", s): return None
    if " " not in s:
        word = re.sub(r"[^A-Za-zʻʼ]", "", s)
        frag = getattr(keep, "frag", False)
        if not (s[0].isupper() and s[1:].islower() or "ʻ" in s or "ʼ" in s or (frag and len(word) >= 4 and word.islower())): return None
        if re.fullmatch(r"[A-Z][a-z]+(?:[A-Z][a-z]+)+", s): return None  # CamelCase
        if re.fullmatch(r"[a-z]+(?:-[a-z]+)+", s) and not frag: return None  # css-class
    if re.search(r"\b(function|return|const|let|document|querySelector|getElementById|innerHTML|null|undefined|SELECT|INSERT|UPDATE|DELETE|WHERE|px|rgba|var|http)\b", s): return None
    if re.search(r"[a-z][A-Z]", s) and " " not in s: return None
    if re.fullmatch(r"[a-z0-9 _\-]+", s) and not re.search(r"[aeiou][a-z]*\s[a-z]", s) and not getattr(keep, "frag", False): return None
    return s
def segs(text):
    text = text.replace("\\n", "\n").replace('\\"', '"').replace("\\'", "'")
    out = [m.group(1) for m in ATTR.finditer(text)]
    for part in TAG.split(text):
        for line in re.split(r"\n|\$\{[^}]*\}", part):
            out.append(html.unescape(line))
    return out
found = {}
def add(s, src):
    k = keep(s)
    if k: found.setdefault(k, src)
for f in ["app.js", "student.js", "account.js", "board.js", "pwa.js", "lens.js", "fx.js", "admin.js", "plan.js", "plans.js"]:
    for m in LIT.finditer(open(W + f).read()):
        lit = next(g for g in m.groups() if g is not None)
        keep.frag = bool(re.match(r"^[\s·+:(]|.*[\s·:(]$", lit)) or bool(re.search(r"(^|>)[^<]*\s$", lit))
        for s in segs(lit): add(s, f)
        keep.frag = False
for f in ["index.html", "student.html", "404.html", "admin.html"]:
    t = open(W + f).read()
    body = re.sub(r"<style.*?</style>", "", t, flags=re.S)
    scripts = re.findall(r"<script>(.*?)</script>", body, re.S)
    body = re.sub(r"<script.*?</script>", "", body, flags=re.S)
    for s in segs(body): add(s, f)
    for m in re.finditer(r"<title>(.*?)</title>", t): add(m.group(1), f)
    for sc in scripts:
        for m in LIT.finditer(sc):
            for s in segs(next(g for g in m.groups() if g is not None)): add(s, f)
srv = open("/opt/asista/server.py").read() + "\n" + open("/opt/asista/control.py").read()
for m in re.finditer(r'(?:err|AIError|web\.json_response|notify|\"note\"|\"title\"|\"body\"|\"name\")[^\n]*', srv):
    for mm in re.finditer(r'f?"((?:[^"\\\n]|\\.)*)"', m.group(0)):
        for s in re.split(r"\{[^}]*\}", mm.group(1)): add(s, "server.py")
for m in re.finditer(r'"((?:[^"\\\n]|\\.)*[ʻʼ](?:[^"\\\n]|\\.)*)"', srv):
    if "SELECT" not in m.group(1): 
        for s in re.split(r"\{[^}]*\}", m.group(1)): add(s, "server.py")
STOP = {"warn", "checked", "good", "test", "admin", "card lc glow", "true", "false", "none", "auto", "bad", "ok"}
found = {k: v for k, v in found.items() if not (k in STOP or re.match(r"^\(|^M\d|^[a-z]+(?: [a-z]{1,5}){1,3}$", k))}
json.dump(found, open("/opt/asista/i18n/strings.json", "w"), ensure_ascii=False, indent=0)
print(len(found))
