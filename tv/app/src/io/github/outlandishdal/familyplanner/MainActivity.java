package io.github.outlandishdal.familyplanner;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.os.Handler;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

/**
 * The family planner full screen in the TV's own WebView. Keeps the screen on while showing,
 * retries by itself after network drops, recovers from WebView crashes, and passes the
 * remote's Back button to the page (Back on the Today tab goes to the TV's home screen).
 */
public class MainActivity extends Activity {
    static final String URL = "https://outlandishdal.github.io/family-planner/";
    static final String PREFS = "planner";
    private FrameLayout root;
    private WebView web;
    private boolean failed;     // the last load failed (no network): reload when the app comes back
    private String pendingLink;   // Google script link handed over by the installer, given to the page once
    private final Handler handler = new Handler();
    private final Runnable retry = new Runnable() { public void run() { if (web != null) { failed = false; web.loadUrl(start()); } } };

    static boolean openOnBoot(Context c) { return c.getSharedPreferences(PREFS, 0).getBoolean("boot", false); }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setBackgroundColor(0xFF0E1622);
        root = new FrameLayout(this);
        setContentView(root);
        takeOptions(getIntent());
        makeWeb();
    }

    @Override
    protected void onNewIntent(Intent i) { super.onNewIntent(i); takeOptions(i); }

    /** The installer can switch "open when the TV starts" on or off: am start ... --ez boot true|false */
    private void takeOptions(Intent i) {
        if (i == null) return;
        String link = i.getStringExtra("link");
        if (link != null && link.startsWith("https://script.google")) {
            pendingLink = link;
            if (web != null) web.loadUrl(start());
            Toast.makeText(this, "Connecting Family Planner to Google...", Toast.LENGTH_LONG).show();
        }
        if (!i.hasExtra("boot")) return;
        boolean on = i.getBooleanExtra("boot", false);
        getSharedPreferences(PREFS, 0).edit().putBoolean("boot", on).apply();
        Toast.makeText(this, on ? "Family Planner will open when the TV starts" : "Family Planner won't open by itself", Toast.LENGTH_LONG).show();
    }

    private void makeWeb() {
        web = new WebView(this);
        web.setBackgroundColor(0xFF0E1622);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);   // the planner keeps its settings and lists in localStorage
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);   // always the newest planner after an update
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        web.addJavascriptInterface(new Bridge(this), "FPApp");
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return leave(r.getUrl()); }
            @Override @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                return android.os.Build.VERSION.SDK_INT < 24 && leave(android.net.Uri.parse(url));
            }
            /** Stay on the planner: other sites are not opened on the TV. */
            private boolean leave(android.net.Uri u) {
                String h = u.getHost();
                if (h != null && h.endsWith("outlandishdal.github.io")) return false;
                Toast.makeText(MainActivity.this, "Open on your phone: " + u, Toast.LENGTH_LONG).show();
                return true;
            }
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                return u.startsWith(HomeCams.PREFIX) ? HomeCams.answer(r.getUrl()) : null;
            }
            @Override
            public void onPageFinished(WebView v, String url) { if (!failed) pendingLink = null; v.requestFocus(); }
            @Override
            public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) retrySoon();   // no network yet (TV just woke, router restarting)
            }
            @Override @SuppressWarnings("deprecation")
            public void onReceivedError(WebView v, int code, String desc, String failingUrl) {
                if (android.os.Build.VERSION.SDK_INT < 23) retrySoon();
            }
            private void retrySoon() { failed = true; handler.removeCallbacks(retry); handler.postDelayed(retry, 20000); }
            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                root.removeView(web); web.destroy(); web = null; failed = false;
                makeWeb();
                return true;
            }
        });
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        web.loadUrl(start());
        web.requestFocus();
    }

    /** The planner's address; with a pending link, #b=... (the page saves it, even when already open, and tidies the address). */
    private String start() {
        if (pendingLink == null) return URL;
        return URL + "#b=" + android.net.Uri.encode(pendingLink);   // cleared once the page has loaded
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent e) {
        if (e.getKeyCode() == KeyEvent.KEYCODE_BACK) {
            if (e.getAction() == KeyEvent.ACTION_UP && web != null) {
                web.evaluateJavascript("(window.fpBack?fpBack():false)", new ValueCallback<String>() {
                    public void onReceiveValue(String handled) {
                        if (!"true".equals(handled)) moveTaskToBack(true);
                    }
                });
            }
            return true;
        }
        return super.dispatchKeyEvent(e);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) { web.onResume(); if (failed) { failed = false; handler.removeCallbacks(retry); web.loadUrl(start()); } }
    }

    @Override
    protected void onPause() { if (web != null) web.onPause(); super.onPause(); }

    /** window.FPApp in the page. homeCams: where the cameras' computer is. ⚙ > Exit Family Planner closes the app (open it again from the TV's apps). */
    public static class Bridge {
        private final Activity a;
        Bridge(Activity a) { this.a = a; }
        @JavascriptInterface public void homeCams(String host, String code) { HomeCams.set(host, code); }
        @JavascriptInterface public void exit() { a.runOnUiThread(new Runnable() { public void run() { a.finish(); } }); }
    }
}
