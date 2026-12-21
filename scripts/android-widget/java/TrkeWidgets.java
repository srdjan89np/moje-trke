package rs.mojetrke.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import org.json.JSONObject;

// Widgeti na početnom ekranu. Podatke šalje aplikacija (TrkeWidgetPlugin);
// broj dana do starta widget računa sam, pa je tačan i kad se aplikacija ne otvara.
public final class TrkeWidgets {
    static final String PREFS = "trke_widget";

    private TrkeWidgets() {
    }

    static JSONObject data(Context c) {
        try {
            String s = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("data", "");
            return (s == null || s.isEmpty()) ? new JSONObject() : new JSONObject(s);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    static boolean sr(JSONObject d) {
        return !"en".equals(d.optString("lang", "sr"));
    }

    static long days(JSONObject d) {
        try {
            return ChronoUnit.DAYS.between(LocalDate.now(), LocalDate.parse(d.optString("date", "")));
        } catch (Exception e) {
            return -1;
        }
    }

    static String dayWord(boolean sr, long n) {
        if (!sr) return n == 1 ? "DAY" : "DAYS";
        long a = n % 10, b = n % 100;
        return (a == 1 && b != 11) ? "DAN" : "DANA";
    }

    static PendingIntent open(Context c) {
        Intent i = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (i == null) i = new Intent(c, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    // Veliki widget (4×2): sledeća trka, mesto i km, prognoza i odbrojavanje.
    static RemoteViews next(Context c) {
        JSONObject d = data(c);
        boolean sr = sr(d);
        long n = days(d);
        String name = d.optString("name", "");
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.trke_widget_next);
        v.setTextViewText(R.id.w_lbl, sr ? "SLEDEĆA TRKA" : "NEXT RACE");
        if (n >= 0 && !name.isEmpty()) {
            v.setTextViewText(R.id.w_name, name);
            v.setTextViewText(R.id.w_meta, d.optString("meta", ""));
            String wx = n <= 7 ? d.optString("wx", "") : "";
            v.setTextViewText(R.id.w_wx, wx);
            v.setViewVisibility(R.id.w_wx, wx.isEmpty() ? View.GONE : View.VISIBLE);
            v.setTextViewText(R.id.w_days, n == 0 ? "🏁" : String.valueOf(n));
            v.setTextViewText(R.id.w_dl, n == 0 ? (sr ? "DANAS" : "TODAY") : dayWord(sr, n));
            v.setViewVisibility(R.id.w_box, View.VISIBLE);
        } else {
            v.setTextViewText(R.id.w_name, sr ? "Nema prijavljene trke" : "No race entered yet");
            v.setTextViewText(R.id.w_meta, sr ? "Dodirni i izaberi sledeću trku" : "Tap to pick your next race");
            v.setViewVisibility(R.id.w_wx, View.GONE);
            v.setViewVisibility(R.id.w_box, View.GONE);
        }
        v.setOnClickPendingIntent(R.id.w_root, open(c));
        return v;
    }

    // Mali widget (2×2): samo odbrojavanje do sledeće trke.
    static RemoteViews count(Context c) {
        JSONObject d = data(c);
        boolean sr = sr(d);
        long n = days(d);
        String name = d.optString("name", "");
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.trke_widget_count);
        v.setTextViewText(R.id.w_lbl, "Moje trke");
        if (n >= 0 && !name.isEmpty()) {
            v.setTextViewText(R.id.w_days, n == 0 ? "🏁" : String.valueOf(n));
            String when;
            if (n == 0) when = sr ? "Danas!" : "Today!";
            else if (n == 1) when = sr ? "Sutra" : "Tomorrow";
            else when = sr ? "Za " + n + " " + dayWord(true, n).toLowerCase() : "In " + n + " days";
            v.setTextViewText(R.id.w_dl, when);
            v.setTextViewText(R.id.w_name, name);
        } else {
            v.setTextViewText(R.id.w_days, "—");
            v.setTextViewText(R.id.w_dl, sr ? "Nema prijavljene trke" : "No race entered");
            v.setTextViewText(R.id.w_name, sr ? "Dodirni za izbor" : "Tap to pick one");
        }
        v.setOnClickPendingIntent(R.id.w_root, open(c));
        return v;
    }

    // Mali widget (2×2): godišnji cilj u kilometrima.
    static RemoteViews goal(Context c) {
        JSONObject d = data(c);
        boolean sr = sr(d);
        JSONObject g = d.optJSONObject("goal");
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.trke_widget_goal);
        if (g != null) {
            int y = g.optInt("y", 0);
            int pct = Math.max(0, Math.min(100, g.optInt("pct", 0)));
            v.setTextViewText(R.id.w_lbl, sr ? "CILJ " + y : y + " GOAL");
            v.setTextViewText(R.id.w_val, g.optString("v", ""));
            v.setProgressBar(R.id.w_bar, 100, pct, false);
            v.setTextViewText(R.id.w_pct, pct + "%");
        } else {
            v.setTextViewText(R.id.w_lbl, sr ? "GODIŠNJI CILJ" : "YEARLY GOAL");
            v.setTextViewText(R.id.w_val, sr ? "Postavi cilj" : "Set a goal");
            v.setProgressBar(R.id.w_bar, 100, 0, false);
            v.setTextViewText(R.id.w_pct, sr ? "u aplikaciji" : "in the app");
        }
        v.setOnClickPendingIntent(R.id.w_root, open(c));
        return v;
    }

    static void updateAll(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        for (int id : m.getAppWidgetIds(new ComponentName(c, TrkeWidgetNext.class))) m.updateAppWidget(id, next(c));
        for (int id : m.getAppWidgetIds(new ComponentName(c, TrkeWidgetCount.class))) m.updateAppWidget(id, count(c));
        for (int id : m.getAppWidgetIds(new ComponentName(c, TrkeWidgetGoal.class))) m.updateAppWidget(id, goal(c));
    }
}
