package com.taskly.personal;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.os.Bundle;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.Toast;
import org.json.JSONObject;

/** The "+" button: small quick-add dialog shown over the home screen. */
public class TaskWidgetAddActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        int widgetId = getIntent().getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        JSONObject list = WidgetStore.selectedList(this, widgetId);
        if (list == null) { finish(); return; }
        final String listId = list.optString("id");

        float d = getResources().getDisplayMetrics().density;
        final EditText input = new EditText(this);
        input.setHint("Add a task");
        input.setSingleLine(true);
        input.setImeOptions(EditorInfo.IME_ACTION_DONE);
        FrameLayout box = new FrameLayout(this);
        int pad = (int) (24 * d);
        box.setPadding(pad, (int) (8 * d), pad, 0);
        box.addView(input);

        final AlertDialog dialog = new AlertDialog.Builder(this, AlertDialog.THEME_DEVICE_DEFAULT_DARK)
            .setTitle("New task in " + list.optString("name", "My Tasks"))
            .setView(box)
            .setPositiveButton("Add", (dlg, w) -> save(listId, input))
            .setNegativeButton("Cancel", null)
            .setOnDismissListener(dlg -> finish())
            .create();

        input.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_DONE) {
                save(listId, input);
                dialog.dismiss();
                return true;
            }
            return false;
        });
        dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE);
        dialog.show();
        input.requestFocus();
    }

    private void save(String listId, EditText input) {
        String title = input.getText().toString().trim();
        if (title.isEmpty()) return;
        WidgetStore.queueAdd(this, listId, title);
        TaskWidgetProvider.refreshAll(this);
        Toast.makeText(this, "Task added", Toast.LENGTH_SHORT).show();
    }
}
