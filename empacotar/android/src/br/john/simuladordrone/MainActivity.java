package br.john.simuladordrone;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.view.InputDevice;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.JavascriptInterface;
import android.webkit.WebViewClient;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.Charset;
import java.util.Locale;

/* Abre o simulador (arquivos em assets/www) numa tela cheia, deitada.
   A manete (Bluetooth/USB) é lida aqui e repassada ao jogo como window.__np.
   Atualização pelo GitHub: o jogo baixa os arquivos novos (js/update.js) e grava aqui, em files/www/<versão>;
   a partir daí eles são servidos no lugar dos que vieram no app. Se a versão baixada não terminar de abrir
   duas vezes seguidas, volta sozinho para a versão do app. */
public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    static final int SHELL = 2; // versão desta parte nativa (o jogo baixado pode exigir uma mínima)
    private WebView web;
    private volatile File active = null;

    private File root() { return new File(getFilesDir(), "www"); }
    private static String readText(File f) {
        try (FileInputStream in = new FileInputStream(f)) { byte[] b = new byte[(int) f.length()]; int n = 0; while (n < b.length) { int r = in.read(b, n, b.length - n); if (r < 0) break; n += r; } return new String(b, 0, n, Charset.forName("UTF-8")).trim(); } catch (Exception e) { return ""; }
    }
    private static boolean writeText(File f, String t) {
        try (FileOutputStream o = new FileOutputStream(f)) { o.write(t.getBytes(Charset.forName("UTF-8"))); return true; } catch (Exception e) { return false; }
    }
    private static void wipe(File f) { File[] l = f.listFiles(); if (l != null) for (File c : l) wipe(c); f.delete(); }
    private void pickActive() {
        File r = root(), a = new File(r, "ativo.txt");
        String v = a.exists() ? readText(a) : "";
        File d = v.isEmpty() ? null : new File(r, v);
        active = d != null && new File(d, "index.html").exists() ? d : null;
    }
    private void bootGuard() { // conta as aberturas da versão baixada que não chegaram ao fim (o jogo chama ok())
        pickActive();
        if (active == null) return;
        File bc = new File(root(), "boot.txt");
        int n = 0; try { n = Integer.parseInt(readText(bc)); } catch (Exception e) { n = 0; }
        if (n >= 2) { new File(root(), "ativo.txt").delete(); bc.delete(); active = null; writeText(new File(root(), "voltou.txt"), "1"); return; }
        writeText(bc, String.valueOf(n + 1));
    }
    private static boolean safePath(String p) { return p != null && p.matches("[A-Za-z0-9_./-]+") && !p.contains("..") && !p.startsWith("/"); }

    /* chamado pelo jogo (window.UpdNative) */
    class Bridge {
        @JavascriptInterface public int shell() { return SHELL; }
        @JavascriptInterface public String active() { return active == null ? "" : active.getName(); }
        @JavascriptInterface public boolean rolledBack() { File f = new File(root(), "voltou.txt"); boolean b = f.exists(); f.delete(); return b; }
        @JavascriptInterface public boolean begin() { File t = new File(root(), "tmp"); wipe(t); return t.mkdirs(); }
        @JavascriptInterface public boolean put(String path, String text) {
            if (!safePath(path)) return false;
            File f = new File(new File(root(), "tmp"), path); f.getParentFile().mkdirs();
            return writeText(f, text);
        }
        @JavascriptInterface public boolean finish(String ver) {
            if (!ver.matches("v[0-9]+")) return false;
            File t = new File(root(), "tmp"), d = new File(root(), ver);
            if (!new File(t, "index.html").exists()) return false;
            wipe(d);
            if (!t.renameTo(d)) return false;
            File[] l = root().listFiles(); // apaga as versões antigas
            if (l != null) for (File c : l) if (c.isDirectory() && !c.getName().equals(ver)) wipe(c);
            writeText(new File(root(), "boot.txt"), "0");
            boolean ok = writeText(new File(root(), "ativo.txt"), ver);
            pickActive();
            return ok;
        }
        @JavascriptInterface public void ok() { new File(root(), "boot.txt").delete(); }
        @JavascriptInterface public void reset() { new File(root(), "ativo.txt").delete(); new File(root(), "boot.txt").delete(); pickActive(); }
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_FULLSCREEN);
        root().mkdirs();
        bootGuard();
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "UpdNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                String path = u.getPath();
                if (path == null || path.equals("/")) path = "/index.html";
                try {
                    File dir = active;
                    if (dir != null) { File f = new File(dir, path.substring(1)); if (f.isFile()) return new WebResourceResponse(mime(path), "utf-8", new FileInputStream(f)); }
                    InputStream in = getAssets().open("www" + path);
                    return new WebResourceResponse(mime(path), "utf-8", in);
                } catch (Exception e) {
                    return null;
                }
            }
        });
        setContentView(web);
        hideBars();
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".json")) return "application/json";
        return "application/octet-stream";
    }

    @SuppressWarnings("deprecation")
    private void hideBars() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideBars();
    }

    /* ---- manete ---- */
    private static boolean fromPad(InputDevice d, int source) {
        return (source & InputDevice.SOURCE_GAMEPAD) == InputDevice.SOURCE_GAMEPAD
                || (source & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK;
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent e) {
        if ((e.getSource() & InputDevice.SOURCE_JOYSTICK) == InputDevice.SOURCE_JOYSTICK && e.getAction() == MotionEvent.ACTION_MOVE) {
            float lt = Math.max(e.getAxisValue(MotionEvent.AXIS_LTRIGGER), e.getAxisValue(MotionEvent.AXIS_BRAKE));
            float rt = Math.max(e.getAxisValue(MotionEvent.AXIS_RTRIGGER), e.getAxisValue(MotionEvent.AXIS_GAS));
            String js = String.format(Locale.US, "window.__np&&__np.motion(%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.0f,%.0f)",
                    e.getAxisValue(MotionEvent.AXIS_X), e.getAxisValue(MotionEvent.AXIS_Y),
                    e.getAxisValue(MotionEvent.AXIS_Z), e.getAxisValue(MotionEvent.AXIS_RZ),
                    e.getAxisValue(MotionEvent.AXIS_RX), e.getAxisValue(MotionEvent.AXIS_RY), lt, rt,
                    e.getAxisValue(MotionEvent.AXIS_HAT_X), e.getAxisValue(MotionEvent.AXIS_HAT_Y));
            web.evaluateJavascript(js, null);
            return true;
        }
        return super.dispatchGenericMotionEvent(e);
    }

    private static int padIndex(int code) {
        switch (code) {
            case KeyEvent.KEYCODE_BUTTON_A: return 0;
            case KeyEvent.KEYCODE_BUTTON_B: return 1;
            case KeyEvent.KEYCODE_BUTTON_X: return 2;
            case KeyEvent.KEYCODE_BUTTON_Y: return 3;
            case KeyEvent.KEYCODE_BUTTON_L1: return 4;
            case KeyEvent.KEYCODE_BUTTON_R1: return 5;
            case KeyEvent.KEYCODE_BUTTON_L2: return 6;
            case KeyEvent.KEYCODE_BUTTON_R2: return 7;
            case KeyEvent.KEYCODE_BUTTON_SELECT: return 8;
            case KeyEvent.KEYCODE_BUTTON_START: return 9;
            case KeyEvent.KEYCODE_BUTTON_THUMBL: return 10;
            case KeyEvent.KEYCODE_BUTTON_THUMBR: return 11;
            case KeyEvent.KEYCODE_DPAD_UP: return 12;
            case KeyEvent.KEYCODE_DPAD_DOWN: return 13;
            case KeyEvent.KEYCODE_DPAD_LEFT: return 14;
            case KeyEvent.KEYCODE_DPAD_RIGHT: return 15;
            case KeyEvent.KEYCODE_BUTTON_MODE: return 16;
            case KeyEvent.KEYCODE_BUTTON_C: return 17;
            case KeyEvent.KEYCODE_BUTTON_Z: return 18;
            default: return -1;
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        int idx = padIndex(e.getKeyCode());
        boolean isButton = KeyEvent.isGamepadButton(e.getKeyCode());
        boolean isDpad = idx >= 12 && idx <= 15 && fromPad(e.getDevice(), e.getSource());
        if (idx >= 0 && (isButton || isDpad)) {
            if (e.getRepeatCount() == 0 && (e.getAction() == KeyEvent.ACTION_DOWN || e.getAction() == KeyEvent.ACTION_UP)) {
                web.evaluateJavascript("window.__np&&__np.btn(" + idx + "," + (e.getAction() == KeyEvent.ACTION_DOWN ? 1 : 0) + ")", null);
            }
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() { // voltar = abrir/fechar o menu do jogo
        web.evaluateJavascript("window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}));"
                + "setTimeout(function(){window.dispatchEvent(new KeyboardEvent('keyup',{code:'Escape'}))},150);", null);
    }

    @Override
    protected void onPause() { super.onPause(); web.onPause(); }

    @Override
    protected void onResume() { super.onResume(); web.onResume(); hideBars(); }
}
