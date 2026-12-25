package com.taskly.personal;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import org.json.JSONArray;
import org.json.JSONObject;

/** Shown when you add the widget (and when you tap an unconfigured one): pick which habit it tracks. */
public class HabitWidgetConfigActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        final int widgetId = getIntent().getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        final Intent result = new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        setResult(RESULT_CANCELED, result);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return; }

        JSONArray habits = HabitStore.habits(this);
        if (habits.length() == 0) {
            new AlertDialog.Builder(this, AlertDialog.THEME_DEVICE_DEFAULT_DARK)
                .setTitle("Choose habit")
                .setMessage("Open Taskly once so your habits can load, then add the widget again.")
                .setPositiveButton("Open Taskly", (d, w) ->
                    startActivity(getPackageManager().getLaunchIntentForPackage(getPackageName())))
                .setOnDismissListener(d -> finish())
                .show();
            return;
        }

        final String[] labels = new String[habits.length()];
        final String[] ids = new String[habits.length()];
        JSONObject current = HabitStore.selectedHabit(this, widgetId);
        String currentId = current == null ? "" : current.optString("id");
        int checked = -1;
        for (int i = 0; i < habits.length(); i++) {
            JSONObject h = habits.optJSONObject(i);
            ids[i] = h == null ? "" : h.optString("id");
            labels[i] = h == null ? "Habit" : (h.optString("emoji", "") + "  " + h.optString("name", "Habit")).trim();
            if (ids[i].equals(currentId)) checked = i;
        }

        new AlertDialog.Builder(this, AlertDialog.THEME_DEVICE_DEFAULT_DARK)
            .setTitle("Choose habit")
            .setSingleChoiceItems(labels, checked, (dialog, which) -> {
                HabitStore.selectHabit(this, widgetId, ids[which]);
                setResult(RESULT_OK, result);
                HabitWidgetProvider.refreshAll(this);
                dialog.dismiss();
            })
            .setOnDismissListener(d -> finish())
            .show();
    }
}
