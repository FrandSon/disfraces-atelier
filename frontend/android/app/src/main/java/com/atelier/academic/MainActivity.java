package com.atelier.academic;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AtelierNativePlugin.class);
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            private boolean deciding;
            @Override
            public void handleOnBackPressed() {
                if (deciding) return;
                WebView webView = getBridge().getWebView();
                if (webView == null) { fallback(); return; }
                deciding = true;
                // Constant local script, no data or generated JavaScript. A
                // top-layer dialog can cancel Back to protect drafts/proofs.
                webView.evaluateJavascript("window.dispatchEvent(new Event('atelier:device-back',{cancelable:true}))", result -> {
                    deciding = false;
                    if ("false".equals(result)) return;
                    if (webView.canGoBack()) webView.goBack();
                    else fallback();
                });
            }
            private void fallback() {
                setEnabled(false);
                try { getOnBackPressedDispatcher().onBackPressed(); }
                finally { setEnabled(true); }
            }
        });
    }
}
