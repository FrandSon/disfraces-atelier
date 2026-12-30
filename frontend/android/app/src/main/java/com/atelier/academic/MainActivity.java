package com.atelier.academic;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AtelierNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
