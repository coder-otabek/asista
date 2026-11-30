package uz.asista.app;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * ASISTA native ilovasi: toʻliq ekranli WebView qobigʻi.
 * - Chrome/TWA ga bogʻliq emas: manzil satri yoʻq, ngrok ogohlantirishi chiqmaydi (User-Agent "Mozilla" bilan boshlanmaydi).
 * - Mikrofon (nutq), kamera (QR), rasm tanlash, titrash, "orqaga" tugmasi — Android tomonidan.
 * - Sahifa bilan koʻprik: window.AsistaApp (mavzu ranglari, titrash, rol).
 * - Frontend (HTML/JS/CSS/rasmlar) APK ichida: oʻz domenidagi sahifa va fayl soʻrovlari assets/www dan beriladi,
 *   serverga faqat /asista/api/ soʻrovlari boradi. Manzil oʻsha-oʻsha qoladi — cookie, SSE, nisbiy yoʻllar oʻzgarmaydi.
 */
public class MainActivity extends Activity {
    private static final int REQ_FILE = 1, REQ_PERM = 2;
    private WebView web;
    private ValueCallback<Uri[]> fileCb;
    private PermissionRequest pendingPerm;
    private boolean offline = false;
    private final Set<String> assets = new HashSet<>();
    private static final Map<String, String> MIME = new HashMap<>();
    static {
        MIME.put("html", "text/html"); MIME.put("js", "text/javascript"); MIME.put("css", "text/css");
        MIME.put("json", "application/json"); MIME.put("webmanifest", "application/manifest+json");
        MIME.put("png", "image/png"); MIME.put("jpg", "image/jpeg"); MIME.put("svg", "image/svg+xml");
        MIME.put("webp", "image/webp"); MIME.put("ico", "image/x-icon"); MIME.put("txt", "text/plain");
        MIME.put("woff2", "font/woff2"); MIME.put("mp3", "audio/mpeg");
    }

    private void indexAssets(String dir) {
        try {
            String[] list = getAssets().list(dir);
            if (list == null) return;
            for (String n : list) {
                String p = dir + "/" + n;
                String[] sub = getAssets().list(p);
                if (sub != null && sub.length > 0) indexAssets(p); else assets.add(p.substring(4)); // "www/" ni olib tashlaymiz
            }
        } catch (IOException ignored) {}
    }

    /** /asista/... yoʻlini APK ichidagi faylga: sahifalar (index/student), qolgani — oʻz nomi bilan */
    private String route(String path) {
        if (path == null || !path.startsWith("/asista")) return null;
        if (path.startsWith("/asista/api/")) return null;
        String rest = path.length() > 8 ? path.substring(8) : "";
        if (rest.isEmpty() || rest.equals("index.html")) return "index.html";
        if (rest.equals("l") || rest.startsWith("l/") || rest.startsWith("s/") || rest.startsWith("g/")) return "student.html";
        return assets.contains(rest) ? rest : null;
    }

    private WebResourceResponse local(WebResourceRequest r) {
        Uri u = r.getUrl();
        if (!"GET".equals(r.getMethod()) || !BuildConfig.HOST.equals(u.getHost())) return null;
        String f = route(u.getPath());
        if (f == null) return null;
        try {
            InputStream in = getAssets().open("www/" + f);
            String ext = f.substring(f.lastIndexOf('.') + 1).toLowerCase();
            String mime = MIME.containsKey(ext) ? MIME.get(ext) : "application/octet-stream";
            WebResourceResponse res = new WebResourceResponse(mime, mime.startsWith("text/") || mime.contains("json") ? "utf-8" : null, in);
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-cache");
            h.put("Access-Control-Allow-Origin", "https://" + BuildConfig.HOST);
            res.setResponseHeaders(h);
            return res;
        } catch (IOException e) {
            return null;
        }
    }

    private String base() { return "https://" + BuildConfig.HOST; }

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (saved == null) haptic(28);
        indexAssets("www");
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#EEF1F6"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        // ngrok bepul domeni "Mozilla" bilan boshlanuvchi brauzerlarga ogohlantirish sahifasini koʻrsatadi — ilova oʻzini ASISTA deb tanitadi
        String ua = s.getUserAgentString().replace("Mozilla/5.0", "ASISTA/" + BuildConfig.VERSION_NAME).replace("; wv", "");
        s.setUserAgentString(ua + " ASISTA-App/" + BuildConfig.ROLE);

        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(web, true);

        web.addJavascriptInterface(new Bridge(), "AsistaApp");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());

        if (saved != null) web.restoreState(saved);
        else web.loadUrl(base() + BuildConfig.START_PATH);
    }

    /* ---------- sahifalar: oʻz domeni ilovada, qolganlari tashqi ilovada ---------- */
    private class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if ("https".equals(u.getScheme()) && BuildConfig.HOST.equals(u.getHost())) return false;
            try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (ActivityNotFoundException ignored) {}
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            WebResourceResponse res = local(r);
            return res != null ? res : super.shouldInterceptRequest(v, r);
        }

        @Override
        public void onPageFinished(WebView v, String url) {
            CookieManager.getInstance().flush();
        }

        @Override
        public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
            if (r.isForMainFrame()) {
                offline = true;
                v.loadDataWithBaseURL(null, OFFLINE, "text/html", "utf-8", null);
            }
        }
    }

    /* ---------- mikrofon / kamera ruxsati va rasm tanlash ---------- */
    private class Chrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(final PermissionRequest r) {
            runOnUiThread(() -> {
                List<String> need = new ArrayList<>();
                for (String res : r.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) need.add(Manifest.permission.CAMERA);
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) need.add(Manifest.permission.RECORD_AUDIO);
                }
                List<String> missing = new ArrayList<>();
                for (String p : need) if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) missing.add(p);
                if (missing.isEmpty()) { r.grant(r.getResources()); return; }
                if (pendingPerm != null) pendingPerm.deny();
                pendingPerm = r;
                requestPermissions(missing.toArray(new String[0]), REQ_PERM);
            });
        }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
            if (fileCb != null) fileCb.onReceiveValue(null);
            fileCb = cb;
            try {
                startActivityForResult(params.createIntent(), REQ_FILE);
            } catch (ActivityNotFoundException e) {
                fileCb = null;
                return false;
            }
            return true;
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_FILE && fileCb != null) {
            fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
            fileCb = null;
            return;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    public void onRequestPermissionsResult(int req, String[] perms, int[] results) {
        if (req != REQ_PERM || pendingPerm == null) return;
        List<String> ok = new ArrayList<>();
        for (String res : pendingPerm.getResources()) {
            String p = PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) ? Manifest.permission.CAMERA
                    : PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) ? Manifest.permission.RECORD_AUDIO : null;
            if (p != null && checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED) ok.add(res);
        }
        if (ok.isEmpty()) pendingPerm.deny();
        else pendingPerm.grant(ok.toArray(new String[0]));
        pendingPerm = null;
    }

    /* ---------- "orqaga": avval sahifa (oyna/suhbat yopiladi), keyin tarix, oxirida ilova fonga ---------- */
    @Override
    public void onBackPressed() {
        if (offline) { moveTaskToBack(true); return; }
        web.evaluateJavascript("(window.ASISTA_BACK&&window.ASISTA_BACK())?1:0", v -> {
            if ("1".equals(v)) return;
            if (web.canGoBack()) web.goBack();
            else moveTaskToBack(true);
        });
    }

    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { super.onPause(); web.onPause(); CookieManager.getInstance().flush(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { if (web != null) web.destroy(); super.onDestroy(); }

    private void haptic(int ms) {
        try {
            Vibrator vb = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vb == null || !vb.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= 29 && ms >= 20) vb.vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_HEAVY_CLICK));
            else if (Build.VERSION.SDK_INT >= 26) vb.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
            else vb.vibrate(ms);
        } catch (Exception ignored) {}
    }

    /* ---------- sahifa bilan koʻprik ---------- */
    private class Bridge {
        /** kun/tun: holat va navigatsiya panellari sahifa foniga moslanadi */
        @JavascriptInterface
        public void setTheme(final boolean dark) {
            runOnUiThread(() -> {
                Window w = getWindow();
                int bg = Color.parseColor(dark ? "#070B12" : "#EEF1F6");
                w.setStatusBarColor(bg);
                w.setNavigationBarColor(bg);
                web.setBackgroundColor(bg);
                View d = w.getDecorView();
                int f = d.getSystemUiVisibility();
                if (Build.VERSION.SDK_INT >= 23) f = dark ? f & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : f | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= 26) f = dark ? f & ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : f | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                d.setSystemUiVisibility(f);
            });
        }

        @JavascriptInterface public void vibrate(int ms) { haptic(Math.max(5, Math.min(ms, 400))); }
        @JavascriptInterface public String role() { return BuildConfig.ROLE; }
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }

        @JavascriptInterface
        public void retry() {
            runOnUiThread(() -> { offline = false; web.loadUrl(base() + BuildConfig.START_PATH); });
        }
    }

    private static final String OFFLINE = "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
            + "<style>body{margin:0;height:100vh;display:grid;place-items:center;font-family:sans-serif;background:#EEF1F6;color:#0e1726;text-align:center}"
            + "@media(prefers-color-scheme:dark){body{background:#070B12;color:#eef3ff}}"
            + "button{margin-top:18px;padding:14px 28px;border:0;border-radius:99px;background:#1463ff;color:#fff;font-size:16px;font-weight:700}"
            + "p{opacity:.7;max-width:280px;line-height:1.5}</style></head><body><div><div style='font-size:52px'>📡</div>"
            + "<h2>Internet aloqasi yoʻq</h2><p>Server bilan bogʻlanib boʻlmadi. Internetni tekshirib, qayta urinib koʻring.</p>"
            + "<button onclick='AsistaApp.retry()'>Qayta urinish</button></div></body></html>";
}
