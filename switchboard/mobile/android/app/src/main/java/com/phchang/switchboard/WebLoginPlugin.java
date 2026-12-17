package com.phchang.switchboard;

import android.app.Dialog;
import android.graphics.Color;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONTokener;

// Signs in to a service on the phone itself: shows the service's own login page
// (SSO included) full screen and watches for the login to appear, then closes
// and hands it back to the page. The phone's version of the Mac app's sign-in
// window.
//
//   mode "cookie":  waits for a cookie (Mattermost's MMAUTHTOKEN session)
//   mode "discord": waits for Discord's web app to store its token
//
// `ignore` is the login the phone already has: if the page still holds that one
// (an expired session), it is not handed back, so the user gets a fresh login.
@CapacitorPlugin(name = "WebLogin")
public class WebLoginPlugin extends Plugin {

    // Discord's web app hides window.localStorage once it starts, but a fresh
    // iframe on the same origin still reaches the same storage.
    private static final String DISCORD_TOKEN_JS =
        "(function(){try{var f=document.createElement('iframe');f.style.display='none';" +
        "document.documentElement.appendChild(f);var t=f.contentWindow.localStorage.getItem('token');" +
        "f.remove();if(t){try{t=JSON.parse(t)}catch(e){}}return t||''}catch(e){return ''}})()";

    private Dialog dialog;

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url", "");
        String mode = call.getString("mode", "cookie");
        String title = call.getString("title", "Sign in");
        String cookieUrl = call.getString("cookieUrl", url);
        String cookieName = call.getString("cookieName", "");
        String ignore = call.getString("ignore", "");
        if (!url.startsWith("https://")) {
            call.reject("The address must start with https://");
            return;
        }
        if (mode.equals("cookie") && cookieName.isEmpty()) {
            call.reject("No cookie name given");
            return;
        }
        getActivity().runOnUiThread(() -> show(call, url, mode, title, cookieUrl, cookieName, ignore));
    }

    // Forgets a service's login on the phone (used by Disconnect), so the next
    // sign-in starts from the login page instead of reusing the old session.
    @PluginMethod
    public void forget(PluginCall call) {
        String origin = call.getString("origin", "");
        String cookieName = call.getString("cookieName", "");
        getActivity().runOnUiThread(() -> {
            if (!origin.isEmpty()) {
                WebStorage.getInstance().deleteOrigin(origin);
                if (!cookieName.isEmpty()) expireCookie(origin, cookieName);
            }
            call.resolve();
        });
    }

    private static void expireCookie(String url, String name) {
        CookieManager cookies = CookieManager.getInstance();
        cookies.setCookie(url, name + "=; Max-Age=0; Path=/");
        cookies.flush();
    }

    private void show(PluginCall call, String url, String mode, String title, String cookieUrl, String cookieName, String ignore) {
        if (dialog != null) dialog.dismiss();

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);

        WebView web = new WebView(getContext());
        cookies.setAcceptThirdPartyCookies(web, true); // SSO pages bounce through other sites
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setSupportMultipleWindows(false);
        // Some login pages (Google's especially) refuse anything that says it is
        // an in-app WebView, so look like the phone's Chrome.
        s.setUserAgentString(s.getUserAgentString().replace("; wv", "").replace(" Version/4.0", ""));
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String scheme = request.getUrl().getScheme();
                // Stay on the web: no jumping out to the Discord app or the Play Store.
                return !("https".equals(scheme) || "http".equals(scheme));
            }
        });

        TextView heading = new TextView(getContext());
        heading.setText(title);
        heading.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        heading.setTextColor(Color.BLACK);
        Button cancel = new Button(getContext());
        cancel.setText("Cancel");
        LinearLayout bar = new LinearLayout(getContext());
        bar.setGravity(Gravity.CENTER_VERTICAL);
        int pad = Math.round(12 * getContext().getResources().getDisplayMetrics().density);
        bar.setPadding(pad, pad / 2, pad / 2, pad / 2);
        bar.setBackgroundColor(Color.rgb(242, 242, 247));
        bar.addView(heading, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        bar.addView(cancel);

        LinearLayout root = new LinearLayout(getContext());
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);
        root.setFitsSystemWindows(true);
        root.addView(bar, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));

        Dialog d = new Dialog(getContext(), android.R.style.Theme_DeviceDefault_Light_NoActionBar);
        d.setContentView(root);
        dialog = d;

        Handler handler = new Handler(Looper.getMainLooper());
        boolean[] finished = { false };
        Runnable[] poll = new Runnable[1];

        Runnable close = () -> {
            handler.removeCallbacks(poll[0]);
            d.dismiss();
            web.destroy();
            if (dialog == d) dialog = null;
        };
        java.util.function.Consumer<String> succeed = value -> {
            if (finished[0]) return;
            finished[0] = true;
            close.run();
            JSObject ret = new JSObject();
            ret.put("value", value);
            call.resolve(ret);
        };

        poll[0] = () -> {
            if (finished[0]) return;
            if (mode.equals("discord")) {
                web.evaluateJavascript(DISCORD_TOKEN_JS, result -> {
                    String token = decode(result);
                    if (token.length() > 20 && !token.equals(ignore)) succeed.accept(token);
                });
            } else {
                String value = cookieValue(cookies.getCookie(cookieUrl), cookieName);
                if (!value.isEmpty() && !value.equals(ignore)) succeed.accept(value);
            }
            handler.postDelayed(poll[0], 1000);
        };

        cancel.setOnClickListener(v -> d.cancel());
        d.setOnKeyListener((dlg, keyCode, event) -> {
            if (keyCode == KeyEvent.KEYCODE_BACK && event.getAction() == KeyEvent.ACTION_UP && web.canGoBack()) {
                web.goBack();
                return true;
            }
            return false;
        });
        d.setOnCancelListener(dlg -> {
            if (finished[0]) return;
            finished[0] = true;
            close.run();
            call.reject("Sign-in was closed before it finished");
        });

        // Start from the login page, not an old session.
        if (mode.equals("discord")) {
            Uri u = Uri.parse(url);
            WebStorage.getInstance().deleteOrigin(u.getScheme() + "://" + u.getHost());
        } else {
            expireCookie(cookieUrl, cookieName);
        }

        d.show();
        web.loadUrl(url);
        handler.postDelayed(poll[0], 1000);
    }

    private static String decode(String jsResult) {
        try {
            Object v = new JSONTokener(jsResult).nextValue();
            return v instanceof String ? ((String) v).trim() : "";
        } catch (Exception e) {
            return "";
        }
    }

    private static String cookieValue(String header, String name) {
        if (header == null) return "";
        for (String part : header.split(";")) {
            String p = part.trim();
            if (p.startsWith(name + "=")) return p.substring(name.length() + 1);
        }
        return "";
    }
}
