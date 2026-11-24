package com.afi.stokdapur;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.io.File;

public class MainActivity extends BridgeActivity {

    // The recipe photo picker (<input type="file" accept="image/*">) opens gallery only in a stock WebView.
    // This offers the camera in the same chooser. No CAMERA permission is declared on purpose:
    // without it, the camera app can be asked for a photo with no permission prompt.
    private ValueCallback<Uri[]> pending;
    private Uri photo;
    private ActivityResultLauncher<Intent> picker;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        picker = registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), (r) -> {
            Uri[] result = null;
            if (r.getResultCode() == Activity.RESULT_OK) {
                Uri picked = r.getData() == null ? null : r.getData().getData();
                Uri uri = picked != null ? picked : photo;
                if (uri != null) result = new Uri[] { uri };
            }
            if (pending != null) pending.onReceiveValue(result);
            pending = null;
        });
        bridge.getWebView().setWebChromeClient(new BridgeWebChromeClient(bridge) {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (params.isCaptureEnabled() || !String.join(",", params.getAcceptTypes()).contains("image")) {
                    return super.onShowFileChooser(view, callback, params);
                }
                if (pending != null) pending.onReceiveValue(null);
                pending = callback;
                Intent chooser = Intent.createChooser(params.createIntent(), null);
                try {
                    // ponytail: one temp file per pick, left in the cache folder for Android to clear
                    File file = File.createTempFile("photo_", ".jpg", getCacheDir());
                    photo = FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".fileprovider", file);
                    Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo);
                    camera.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[] { camera });
                } catch (Exception e) {
                    photo = null; // no camera option, gallery still works
                }
                picker.launch(chooser);
                return true;
            }
        });
    }
}
