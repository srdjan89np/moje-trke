package rs.mojetrke.app;

import android.content.Context;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Aplikacija (JavaScript) šalje podatke za widget: sledeća trka, prognoza, godišnji cilj (JSON tekst).
@CapacitorPlugin(name = "TrkeWidget")
public class TrkeWidgetPlugin extends Plugin {
    @PluginMethod
    public void set(PluginCall call) {
        String data = call.getString("data", "");
        Context c = getContext();
        c.getSharedPreferences(TrkeWidgets.PREFS, Context.MODE_PRIVATE)
            .edit().putString("data", data == null ? "" : data).apply();
        try {
            TrkeWidgets.updateAll(c);
        } catch (Exception ignored) {
        }
        call.resolve();
    }
}
