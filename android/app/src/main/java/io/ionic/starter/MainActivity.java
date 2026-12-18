package io.ionic.starter;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugins that live in this app must be registered before super.onCreate().
        registerPlugin(TextRecognitionPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
