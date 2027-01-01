package io.github.outlandishdal.familyplanner;

import android.net.Uri;
import android.webkit.WebResourceResponse;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Pattern;

/**
 * Pictures from the family's own cameras. The page asks for homecam/&lt;camera&gt; on its own site; the app answers that
 * itself by asking Wyze Bridge on the home network (or over a private network such as Tailscale, 100.64.0.0/10), so the
 * https page loads no http.
 * homecam/ with no camera only says whether that computer answers. Private IPv4 addresses only.
 */
final class HomeCams {
    static final String PREFIX = MainActivity.URL + "homecam/";
    private static final Pattern HOST = Pattern.compile("(10\\.\\d{1,3}|192\\.168|172\\.(1[6-9]|2\\d|3[01])|100\\.(6[4-9]|[7-9]\\d|1[01]\\d|12[0-7]))\\.\\d{1,3}\\.\\d{1,3}:\\d{1,5}");
    private static final Pattern NAME = Pattern.compile("[^/?#%\\\\\\p{Cntrl}]{1,80}");
    private static final int MAX = 8 * 1024 * 1024;
    private static volatile String[] at = {"", ""};   // host:port, view code

    private HomeCams() { }

    static void set(String host, String code) {
        boolean ok = host != null && HOST.matcher(host).matches();
        at = new String[] {ok ? host : "", code == null ? "" : code.replaceAll("[^\\x21-\\x7e]", "")};
    }

    /** Runs on a WebView worker thread, so it may wait for the network. */
    static WebResourceResponse answer(Uri u) {
        String[] a = at;
        String cam = u.getLastPathSegment();
        boolean check = u.getPath().endsWith("/homecam/");
        if (a[0].length() == 0 || (!check && !NAME.matcher(cam).matches())) return fail();
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL("http://" + a[0] + (check ? "/api/health" : "/api/snapshot/" + Uri.encode(cam))).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(4000);
            c.setReadTimeout(15000);   // the bridge waits up to 10 s for a camera
            if (!check && a[1].length() > 0) c.setRequestProperty("Authorization", "Bearer " + a[1]);
            if (c.getResponseCode() != 200) return fail();
            if (check) return new WebResourceResponse("text/plain", "utf-8", new ByteArrayInputStream(new byte[] {'o', 'k'}));
            String type = c.getContentType();
            if (type == null || !type.startsWith("image/jpeg")) return fail();
            InputStream in = c.getInputStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[16384];
            for (int n; (n = in.read(b)) > 0; ) { out.write(b, 0, n); if (out.size() > MAX) return fail(); }
            WebResourceResponse r = new WebResourceResponse("image/jpeg", null, new ByteArrayInputStream(out.toByteArray()));
            r.setResponseHeaders(java.util.Collections.singletonMap("Cache-Control", "no-store"));
            return r;
        } catch (Exception e) {
            return fail();
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private static WebResourceResponse fail() {
        return new WebResourceResponse("text/plain", "utf-8", 503, "Not available", java.util.Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
}
