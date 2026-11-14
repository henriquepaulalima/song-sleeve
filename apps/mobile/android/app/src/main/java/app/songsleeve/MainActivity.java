package app.songsleeve;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CorePlugin.class);
        registerPlugin(PlayerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
