"""tr.json + manual.json -> www/asista/i18n-ru.js, i18n-en.js"""
import json, os
TR = json.load(open("/opt/asista/i18n/tr.json"))
MP = "/opt/asista/i18n/manual.json"
MAN = json.load(open(MP)) if os.path.exists(MP) else {}
for k, v in MAN.items():
    if v is None: TR.pop(k, None)
    else: TR.setdefault(k, {}).update(v)
for lang in ("ru", "en"):
    d = {k: v[lang] for k, v in TR.items() if v.get(lang) and v[lang] != k}
    open(f"/opt/asista/www/asista/i18n-{lang}.js", "w").write("/* avtomatik: i18n/build.py */I18N.start(" + json.dumps(d, ensure_ascii=False, separators=(",", ":")) + ");\n")
    print(lang, len(d))
