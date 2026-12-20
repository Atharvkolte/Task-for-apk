package com.taskly.personal;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.os.Bundle;
import org.json.JSONArray;
import org.json.JSONObject;

/** The "My Tasks ▾" dropdown: pick which list this widget shows. */
public class TaskWidgetListPickerActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        final int widgetId = getIntent().getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return; }

        JSONArray lists = WidgetStore.lists(this);
        if (lists.length() == 0) {
            new AlertDialog.Builder(this, AlertDialog.THEME_DEVICE_DEFAULT_DARK)
                .setTitle("Choose task list")
                .setMessage("Open Taskly once to load your task lists.")
                .setPositiveButton("Open Taskly", (d, w) -> {
                    startActivity(getPackageManager().getLaunchIntentForPackage(getPackageName()));
                })
                .setOnDismissListener(d -> finish())
                .show();
            return;
        }

        final String[] names = new String[lists.length()];
        final String[] ids = new String[lists.length()];
        JSONObject current = WidgetStore.selectedList(this, widgetId);
        String currentId = current == null ? "" : current.optString("id");
        int checked = 0;
        for (int i = 0; i < lists.length(); i++) {
            JSONObject list = lists.optJSONObject(i);
            names[i] = list == null ? "List" : list.optString("name", "List");
            ids[i] = list == null ? "" : list.optString("id");
            if (ids[i].equals(currentId)) checked = i;
        }

        new AlertDialog.Builder(this, AlertDialog.THEME_DEVICE_DEFAULT_DARK)
            .setTitle("Choose task list")
            .setSingleChoiceItems(names, checked, (dialog, which) -> {
                WidgetStore.selectList(this, widgetId, ids[which]);
                TaskWidgetProvider.refreshAll(this);
                dialog.dismiss();
            })
            .setOnDismissListener(d -> finish())
            .show();
    }
}
