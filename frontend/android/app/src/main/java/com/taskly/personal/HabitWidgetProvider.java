package com.taskly.personal;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.widget.RemoteViews;
import java.util.Calendar;
import java.util.List;
import org.json.JSONObject;

public class HabitWidgetProvider extends AppWidgetProvider {
    static final String ACTION_PRIMARY = "com.taskly.personal.HABIT_PRIMARY";
    static final String ACTION_MINUS = "com.taskly.personal.HABIT_MINUS";
    static final String EXTRA_HABIT_ID = "habit_id";

    private static final int DIM = 0xFF2B2A30;
    private static final int WHITE = 0xFFFFFFFF;
    private static final int GREY = 0xFFB0B0B8;

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        String habitId = intent.getStringExtra(EXTRA_HABIT_ID);
        if (ACTION_PRIMARY.equals(action) && habitId != null) {
            handlePrimary(context, habitId);
            return;
        }
        if (ACTION_MINUS.equals(action) && habitId != null) {
            HabitStore.queueOp(context, habitId, HabitStore.today(), "step", -1);
            refreshAll(context);
            return;
        }
        super.onReceive(context, intent);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) updateWidget(context, manager, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        updateWidget(context, manager, id);
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        for (int id : ids) HabitStore.forgetWidget(context, id);
    }

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, HabitWidgetProvider.class));
        for (int id : ids) updateWidget(context, manager, id);
    }

    // ---- actions --------------------------------------------------------------

    private static void handlePrimary(Context ctx, String habitId) {
        JSONObject habit = HabitStore.habitById(ctx, habitId);
        if (habit == null) return;
        String type = habit.optString("type", "check");
        String today = HabitStore.today();

        if ("check".equals(type)) {
            HabitStore.queueOp(ctx, habitId, today, "toggle", 0);
        } else if ("count".equals(type)) {
            HabitStore.queueOp(ctx, habitId, today, "step", 1);
        } else {                                              // timer: start / stop & save
            long start = HabitStore.timerStart(ctx, habitId);
            if (start > 0) {
                double seconds = Math.max(0, (System.currentTimeMillis() - start) / 1000.0);
                double minutes = Math.round(seconds / 60.0 * 100.0) / 100.0;
                HabitStore.clearTimer(ctx, habitId);
                if (minutes > 0) HabitStore.queueOp(ctx, habitId, today, "step", minutes);
            } else {
                HabitStore.startTimer(ctx, habitId);
            }
        }
        refreshAll(ctx);
    }

    // ---- drawing --------------------------------------------------------------

    private static PendingIntent broadcast(Context ctx, String action, int widgetId, String habitId, int salt) {
        Intent i = new Intent(ctx, HabitWidgetProvider.class).setAction(action);
        i.setData(Uri.parse("taskly://habit/" + widgetId + "/" + action));
        i.putExtra(EXTRA_HABIT_ID, habitId);
        return PendingIntent.getBroadcast(ctx, widgetId * 10 + salt, i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent openApp(Context ctx, int widgetId) {
        Intent launch = new Intent(ctx, MainActivity.class);
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        return PendingIntent.getActivity(ctx, widgetId * 10 + 3 + 200000, launch,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent chooseHabit(Context ctx, int widgetId) {
        Intent i = new Intent(ctx, HabitWidgetConfigActivity.class);
        i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        return PendingIntent.getActivity(ctx, widgetId * 10 + 4 + 200000, i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void updateWidget(Context ctx, AppWidgetManager manager, int widgetId) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.habit_widget);
        JSONObject habit = HabitStore.selectedHabit(ctx, widgetId);

        if (habit == null) {                                   // not chosen yet / habit deleted
            v.setTextViewText(R.id.habit_name, "Choose a habit");
            v.setTextViewText(R.id.habit_streak, "Tap to pick one");
            v.setViewVisibility(R.id.habit_button, View.GONE);
            v.setViewVisibility(R.id.habit_minus, View.GONE);
            v.setViewVisibility(R.id.habit_clock, View.GONE);
            v.setViewVisibility(R.id.habit_sub, View.GONE);
            v.setImageViewBitmap(R.id.habit_grid, null);
            v.setInt(R.id.habit_border, "setColorFilter", 0xAA8AB4F8);
            v.setOnClickPendingIntent(R.id.habit_root, chooseHabit(ctx, widgetId));
            manager.updateAppWidget(widgetId, v);
            return;
        }

        String habitId = habit.optString("id");
        String type = habit.optString("type", "check");
        int color = parseColor(habit.optString("color", "#4da3e0"));
        double target = HabitStore.target(habit);
        String today = HabitStore.today();
        List<JSONObject> ops = HabitStore.opsFor(ctx, habitId);
        double value = HabitStore.valueFor(habit, today, ops);
        boolean done = value >= target;
        long timerStart = "timer".equals(type) ? HabitStore.timerStart(ctx, habitId) : 0;
        boolean running = timerStart > 0;
        int streak = HabitStore.currentStreak(habit, ops);

        // Text
        v.setTextViewText(R.id.habit_name, habit.optString("name", "Habit"));
        v.setTextViewText(R.id.habit_streak, "Streak: " + streak);
        v.setViewVisibility(R.id.habit_button, View.VISIBLE);
        v.setInt(R.id.habit_border, "setColorFilter", (color & 0x00FFFFFF) | 0xAA000000);

        String unit = habit.optString("unit", "");
        if ("count".equals(type)) {
            v.setViewVisibility(R.id.habit_sub, View.VISIBLE);
            v.setTextViewText(R.id.habit_sub, num(value) + " / " + num(target) + (unit.isEmpty() ? "" : " " + unit));
        } else if ("timer".equals(type)) {
            v.setViewVisibility(R.id.habit_sub, View.VISIBLE);
            v.setTextViewText(R.id.habit_sub, logged(value) + " / " + logged(target));
        } else {
            v.setViewVisibility(R.id.habit_sub, View.GONE);
        }

        // Live stopwatch (ticks by itself, even with the app closed)
        if (running) {
            long base = SystemClock.elapsedRealtime() - (System.currentTimeMillis() - timerStart);
            v.setChronometer(R.id.habit_clock, base, null, true);
            v.setTextColor(R.id.habit_clock, color);
            v.setViewVisibility(R.id.habit_clock, View.VISIBLE);
        } else {
            v.setChronometer(R.id.habit_clock, SystemClock.elapsedRealtime(), null, false);
            v.setViewVisibility(R.id.habit_clock, View.GONE);
        }

        // Big button: look depends on habit type + state
        int bg, iconRes, iconTint;
        if (running) { bg = color; iconRes = R.drawable.ic_habit_pause; iconTint = WHITE; }
        else if (done) { bg = color; iconRes = R.drawable.ic_habit_check; iconTint = WHITE; }
        else if ("count".equals(type)) { bg = DIM; iconRes = R.drawable.ic_habit_plus; iconTint = color; }
        else if ("timer".equals(type)) { bg = DIM; iconRes = R.drawable.ic_habit_play; iconTint = color; }
        else { bg = DIM; iconRes = R.drawable.ic_habit_check; iconTint = GREY; }
        v.setInt(R.id.habit_button_bg, "setColorFilter", bg);
        v.setImageViewResource(R.id.habit_button_icon, iconRes);
        v.setInt(R.id.habit_button_icon, "setColorFilter", iconTint);

        boolean opensApp = !"check".equals(type) && done && !running;   // finished count/timer: don't undo by accident
        v.setOnClickPendingIntent(R.id.habit_button,
            opensApp ? openApp(ctx, widgetId) : broadcast(ctx, ACTION_PRIMARY, widgetId, habitId, 1));

        // "−" only for count habits with something logged
        if ("count".equals(type) && value > 0) {
            v.setViewVisibility(R.id.habit_minus, View.VISIBLE);
            v.setOnClickPendingIntent(R.id.habit_minus, broadcast(ctx, ACTION_MINUS, widgetId, habitId, 2));
        } else {
            v.setViewVisibility(R.id.habit_minus, View.GONE);
        }

        v.setOnClickPendingIntent(R.id.habit_root, openApp(ctx, widgetId));

        // Dot grid sized to BOTH width and height so it fills a compact 2x1 widget
        Bundle options = manager.getAppWidgetOptions(widgetId);
        int widthDp = options == null ? 110 : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 110);
        int heightDp = options == null ? 70 : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 70);
        float density = Math.min(ctx.getResources().getDisplayMetrics().density, 2.5f);
        float gridH = Math.max(28f, heightDp - 70f);            // 24 padding + 40 header + 6 gap
        float cellDp = Math.max(4f, Math.min(10f, gridH / 7f));
        int cols = Math.max(6, Math.min(30, (int) ((widthDp - 24f) / cellDp)));
        v.setImageViewBitmap(R.id.habit_grid,
            renderGrid(habit, ops, cols, Math.round(cellDp * density), color));

        manager.updateAppWidget(widgetId, v);
    }

    /** Sunday->Saturday columns ending on this week, like buildHeatmapColumns() in the app. */
    private static Bitmap renderGrid(JSONObject habit, List<JSONObject> ops, int cols, int cell, int color) {
        Bitmap bmp = Bitmap.createBitmap(cols * cell, 7 * cell, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        float radius = cell * 0.38f;

        Calendar now = Calendar.getInstance();
        String todayStr = HabitStore.dateStr(now);
        Calendar weekEnd = (Calendar) now.clone();
        weekEnd.add(Calendar.DAY_OF_YEAR, 7 - now.get(Calendar.DAY_OF_WEEK));   // Saturday of this week
        Calendar start = (Calendar) weekEnd.clone();
        start.add(Calendar.DAY_OF_YEAR, -(cols * 7 - 1));

        double target = HabitStore.target(habit);
        for (int col = 0; col < cols; col++) {
            for (int row = 0; row < 7; row++) {
                Calendar day = (Calendar) start.clone();
                day.add(Calendar.DAY_OF_YEAR, col * 7 + row);
                String date = HabitStore.dateStr(day);
                if (date.compareTo(todayStr) > 0) continue;                      // future: hidden

                double ratio = Math.min(1, HabitStore.valueFor(habit, date, ops) / target);
                paint.setColor(blend(DIM, color, level(ratio)));
                float cx = col * cell + cell / 2f;
                float cy = row * cell + cell / 2f;
                canvas.drawCircle(cx, cy, radius, paint);
                if (date.equals(todayStr)) {                                      // white dot = today
                    paint.setColor(WHITE);
                    canvas.drawCircle(cx, cy, cell * 0.15f, paint);
                }
            }
        }
        return bmp;
    }

    /** getHeatLevel() -> blend strength. */
    private static float level(double ratio) {
        if (ratio <= 0) return 0f;
        if (ratio < 0.35) return 0.35f;
        if (ratio < 0.7) return 0.6f;
        if (ratio < 1) return 0.8f;
        return 1f;
    }

    private static int blend(int from, int to, float t) {
        int r = Math.round(Color.red(from) + (Color.red(to) - Color.red(from)) * t);
        int g = Math.round(Color.green(from) + (Color.green(to) - Color.green(from)) * t);
        int b = Math.round(Color.blue(from) + (Color.blue(to) - Color.blue(from)) * t);
        return Color.rgb(r, g, b);
    }

    private static int parseColor(String hex) {
        try { return Color.parseColor(hex); } catch (Exception e) { return 0xFF4DA3E0; }
    }

    private static String num(double v) {
        if (v == Math.floor(v)) return String.valueOf((long) v);
        return String.valueOf(Math.round(v * 10) / 10.0);
    }

    /** Same wording as formatLoggedMinutes() in the app. */
    private static String logged(double minutes) {
        long total = Math.max(0, Math.round(minutes * 60));
        if (total == 0) return "0m";
        if (total < 60) return total + "s";
        long hours = total / 3600;
        long mins = (total % 3600) / 60;
        long secs = total % 60;
        if (hours > 0) return mins > 0 ? hours + "h " + mins + "m" : hours + "h";
        if (secs > 0 && mins < 10) return mins + "m " + secs + "s";
        return mins + "m";
    }
}
