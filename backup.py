"""ASISTA bazasining kunlik zaxira nusxasi: data/backups/, oxirgi 14 tasi saqlanadi."""
import sqlite3
import time
from pathlib import Path

DATA = Path(__file__).resolve().parent / "data"
out = DATA / "backups"
out.mkdir(exist_ok=True)
dst = out / f"asista-{time.strftime('%Y%m%d-%H%M')}.db"
src = sqlite3.connect(DATA / "asista.db")
with sqlite3.connect(dst) as d:
    src.backup(d)
src.close()
dst.chmod(0o600)
for old in sorted(out.glob("asista-*.db"))[:-14]:
    old.unlink()
print("zaxira:", dst.name)
