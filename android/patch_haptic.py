"""Bubblewrap update dan keyin: ilova ochilganda bir marta qisqa titrash (Oqtepa uslubida) va VIBRATE ruxsati."""
import re, sys
for kind in ("teacher", "student"):
    base = f"/opt/asista/android/{kind}/app/src/main"
    jf = f"{base}/java/uz/asista/{kind}/LauncherActivity.java"
    s = open(jf).read()
    if "ASISTA_HAPTIC" not in s:
        s = s.replace("import android.os.Bundle;", "import android.os.Bundle;\nimport android.os.VibrationEffect;\nimport android.os.Vibrator;\nimport android.content.Context;")
        s = s.replace("        super.onCreate(savedInstanceState);",
            "        super.onCreate(savedInstanceState);\n"
            "        // ASISTA_HAPTIC: ilovaga kirishda bir marta yengil titrash\n"
            "        try {\n"
            "            if (savedInstanceState == null) {\n"
            "                Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);\n"
            "                if (v != null && v.hasVibrator()) {\n"
            "                    if (Build.VERSION.SDK_INT >= 29) v.vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_HEAVY_CLICK));\n"
            "                    else if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(28, 180));\n"
            "                    else v.vibrate(28);\n"
            "                }\n"
            "            }\n"
            "        } catch (Exception ignored) {}", 1)
        open(jf, "w").write(s)
    mf = f"{base}/AndroidManifest.xml"
    m = open(mf).read()
    if "android.permission.VIBRATE" not in m:
        m = m.replace("<application", '<uses-permission android:name="android.permission.VIBRATE"/>\n\n    <application', 1)
        open(mf, "w").write(m)
    print(kind, "haptic ok")
