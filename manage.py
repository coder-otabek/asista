"""ASISTA boshqaruvi: python manage.py admin <login>  |  teacher <login>  |  users"""
import sqlite3
import sys
from pathlib import Path

con = sqlite3.connect(Path(__file__).resolve().parent / "data" / "asista.db")
cmd = sys.argv[1:] or ["users"]
if cmd[0] in ("admin", "teacher") and len(cmd) == 2:
    n = con.execute("UPDATE users SET role=? WHERE login=?", (cmd[0], cmd[1].lower())).rowcount
    con.commit()
    print(f"{cmd[1]}: {cmd[0]}" if n else f"{cmd[1]} topilmadi")
else:
    for row in con.execute("SELECT id, login, role FROM users ORDER BY id"):
        print(*row)
