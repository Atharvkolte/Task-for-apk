package com.taskly.personal;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class TaskWidgetProvider extends AppWidgetProvider {
    static final String ACTION_ITEM = "com.taskly.personal.WIDGET_ITEM";
    static final String EXTRA_TASK_ID = "task_id";
    static final String EXTRA_OPEN_APP = "open_app";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (ACTION_ITEM.equals(intent.getAction())) {
            if (intent.getBooleanExtra(EXTRA_OPEN_APP, false)) {
                openApp(context);
            } else {
                String taskId = intent.getStringExtra(EXTRA_TASK_ID);
                if (taskId != null && !taskId.isEmpty()) {
                    WidgetStore.queueToggle(context, taskId);   // complete it right from the widget
                    refreshAll(context);
                }
            }
            return;
        }
        super.onReceive(context, intent);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) updateWidget(context, manager, id);
        manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        for (int id : ids) WidgetStore.forgetWidget(context, id);
    }

    /** Redraw every widget instance (header + task list). */
    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, TaskWidgetProvider.class));
        if (ids == null || ids.length == 0) return;
        for (int id : ids) updateWidget(context, manager, id);
        manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    private static void openApp(Context context) {
        Intent launch = new Intent(context, MainActivity.class);
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        try { context.startActivity(launch); } catch (Exception ignored) { }
    }

    private static PendingIntent activityIntent(Context ctx, Class<?> cls, int widgetId, int requestCode) {
        Intent i = new Intent(ctx, cls);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        return PendingIntent.getActivity(ctx, requestCode, i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void updateWidget(Context ctx, AppWidgetManager manager, int id) {
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.task_widget);
        JSONObject list = WidgetStore.selectedList(ctx, id);

        views.setTextViewText(R.id.widget_title, list == null ? "My Tasks" : list.optString("name", "My Tasks"));
        views.setTextViewText(R.id.widget_empty, list == null
            ? "No lists yet\nOpen Taskly to get started"
            : "A fresh start\nAnything to add?");

        // Scrollable task list
        Intent service = new Intent(ctx, TaskWidgetService.class);
        service.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        service.setData(Uri.parse(service.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.widget_list, service);
        views.setEmptyView(R.id.widget_list, R.id.widget_empty);

        // One template for all rows; each row fills in its own task id
        Intent template = new Intent(ctx, TaskWidgetProvider.class).setAction(ACTION_ITEM);
        PendingIntent templatePi = PendingIntent.getBroadcast(ctx, id, template,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
        views.setPendingIntentTemplate(R.id.widget_list, templatePi);

        // Header: list switcher + quick add
        views.setOnClickPendingIntent(R.id.widget_list_picker,
            activityIntent(ctx, TaskWidgetListPickerActivity.class, id, id + 50000));

        PendingIntent addPi;
        if (list == null) {
            Intent open = new Intent(ctx, MainActivity.class);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            addPi = PendingIntent.getActivity(ctx, id + 70000, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        } else {
            addPi = activityIntent(ctx, TaskWidgetAddActivity.class, id, id + 60000);
        }
        views.setOnClickPendingIntent(R.id.widget_add, addPi);
        views.setOnClickPendingIntent(R.id.widget_empty, addPi);

        manager.updateAppWidget(id, views);
    }
}
