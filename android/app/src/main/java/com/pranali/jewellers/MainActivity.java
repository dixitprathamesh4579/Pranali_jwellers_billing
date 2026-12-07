package com.pranali.jewellers;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.util.Locale;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Prevent screenshots and sensitive data leakage in Android Recents thumbnails
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        );

        EdgeToEdge.enable(this);

        // Disable WebView remote debugging in release builds
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();
            WebSettings settings = webView.getSettings();

            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(true);
            settings.setAllowFileAccessFromFileURLs(false);
            settings.setAllowUniversalAccessFromFileURLs(false);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            settings.setSafeBrowsingEnabled(true);
            settings.setGeolocationEnabled(false);
            settings.setSaveFormData(false);

            webView.setWebViewClient(new BridgeWebViewClient(getBridge()) {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri url = request != null ? request.getUrl() : null;
                    if (url == null) {
                        return true;
                    }

                    String scheme = url.getScheme() != null
                        ? url.getScheme().toLowerCase(Locale.ROOT)
                        : "";
                    String host = url.getHost() != null
                        ? url.getHost().toLowerCase(Locale.ROOT)
                        : "";

                    if ("https".equals(scheme)) {
                        if ("localhost".equals(host)) {
                            return super.shouldOverrideUrlLoading(view, request);
                        }
                        launchExternalIntent(new Intent(Intent.ACTION_VIEW, url));
                        return true;
                    }

                    if ("tel".equals(scheme)) {
                        launchExternalIntent(new Intent(Intent.ACTION_DIAL, url));
                        return true;
                    }

                    if ("mailto".equals(scheme) || "whatsapp".equals(scheme) || "upi".equals(scheme)) {
                        launchExternalIntent(new Intent(Intent.ACTION_VIEW, url));
                        return true;
                    }

                    // Block http://, file://, javascript:, and unknown schemes
                    return true;
                }
            });
        }
    }

    private void launchExternalIntent(Intent intent) {
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (ActivityNotFoundException ignored) {
            // No handler app installed on device
        }
    }
}
