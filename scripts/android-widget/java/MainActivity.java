package rs.mojetrke.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

// Moje trke: registruje naš mali dodatak za widget na početnom ekranu (scripts/android-widget).
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TrkeWidgetPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
