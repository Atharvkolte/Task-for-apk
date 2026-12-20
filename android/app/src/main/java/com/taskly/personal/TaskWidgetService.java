package com.taskly.personal;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;

public class TaskWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        int widgetId = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        return new Factory(getApplicationContext(), widgetId);
    }

    private static class Factory implements RemoteViewsFactory {
        private final Context context;
        private final int widgetId;
        private List<JSONObject> items = new ArrayList<>();

        Factory(Context context, int widgetId) {
            this.context = context;
            this.widgetId = widgetId;
        }

        @Override public void onCreate() { }
        @Override public void onDataSetChanged() { items = WidgetStore.visibleTasks(context, widgetId); }
        @Override public void onDestroy() { items.clear(); }
        @Override public int getCount() { return items.size(); }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= items.size()) return null;
            JSONObject task = items.get(position);

            RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.task_widget_row);
            row.setTextViewText(R.id.widget_task_title, task.optString("title", "Task"));

            Intent toggle = new Intent();
            toggle.putExtra(TaskWidgetProvider.EXTRA_TASK_ID, task.optString("id"));
            row.setOnClickFillInIntent(R.id.widget_task_toggle, toggle);

            Intent open = new Intent();
            open.putExtra(TaskWidgetProvider.EXTRA_OPEN_APP, true);
            row.setOnClickFillInIntent(R.id.widget_task_title, open);
            return row;
        }

        @Override public RemoteViews getLoadingView() { return null; }
        @Override public int getViewTypeCount() { return 1; }
        @Override public long getItemId(int position) { return position; }
        @Override public boolean hasStableIds() { return false; }
    }
}
