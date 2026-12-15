package com.anishapaturi.kittybites;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.anishapaturi.kittybites.widgets.WidgetRefreshWorker;
import com.anishapaturi.kittybites.widgets.WidgetSnapshotRepository;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KittyWidgetsPlugin.class);
        super.onCreate(savedInstanceState);
        captureDeepLink(getIntent());
        WidgetRefreshWorker.Companion.schedule(this);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        captureDeepLink(intent);
    }

    private void captureDeepLink(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        String url = data != null ? data.toString() : intent.getStringExtra("kitty_widget_deep_link");
        if (url != null && !url.isEmpty()) {
            WidgetSnapshotRepository.INSTANCE.setPendingDeepLink(this, url);
        }
    }
}
