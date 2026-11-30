"""strings.json -> tr.json (ru/en) Groq orqali; avval tarjima qilinganlar qayta soʻralmaydi."""
import json, os, sys, time, urllib.request
env = dict(l.strip().split("=", 1) for l in open("/opt/asista/.env") if "=" in l and not l.startswith("#"))
KEY = env["GROQ_API_KEY"]; MODEL = env.get("LLM_MODEL", "openai/gpt-oss-120b")
S = json.load(open("/opt/asista/i18n/strings.json"))
TRP = "/opt/asista/i18n/tr.json"
TR = json.load(open(TRP)) if os.path.exists(TRP) else {}
todo = [s for s in S if s not in TR]
SYS = ("You translate UI strings of ASISTA, an AI teaching whiteboard app for teachers and students (Uzbek source, new Latin alphabet with ʻ ʼ). "
       "Translate each item to Russian (ru) and English (en). Rules: concise app-UI style; Russian uses formal «вы»; keep emoji, «», quotes, punctuation, "
       "leading/trailing symbols like '·', ':', '…', '—' exactly; keep brand names ASISTA, QR, AI, PDF, Google, Telegram unchanged; numbers unchanged. "
       "Some items are fragments of a longer sentence (may start/end mid-sentence) — translate them as fragments that would still read naturally when joined. "
       "Return JSON: {\"items\":[{\"i\":<index>,\"ru\":\"...\",\"en\":\"...\"}]} with every index.")
def call(batch):
    body = {"model": MODEL, "messages": [{"role": "system", "content": SYS}, {"role": "user", "content": json.dumps([{"i": i, "uz": s} for i, s in enumerate(batch)], ensure_ascii=False)}],
            "temperature": 0.2, "max_completion_tokens": 8000, "response_format": {"type": "json_object"}, "reasoning_effort": "low"}
    req = urllib.request.Request("https://api.groq.com/openai/v1/chat/completions", json.dumps(body).encode(), {"Authorization": "Bearer " + KEY, "Content-Type": "application/json", "User-Agent": "asista-i18n"})
    return json.loads(json.loads(urllib.request.urlopen(req, timeout=120).read())["choices"][0]["message"]["content"])["items"]
B = 50
for k in range(0, len(todo), B):
    batch = todo[k:k + B]
    for attempt in range(4):
        try:
            for it in call(batch):
                i = int(it["i"])
                if 0 <= i < len(batch) and it.get("ru") and it.get("en"): TR[batch[i]] = {"ru": it["ru"], "en": it["en"]}
            break
        except Exception as e:
            print("retry", k, e, file=sys.stderr); time.sleep(5 * (attempt + 1))
    json.dump(TR, open(TRP, "w"), ensure_ascii=False, indent=0)
    print(f"{min(k + B, len(todo))}/{len(todo)}", flush=True)
print("missing", len([s for s in S if s not in TR]))
