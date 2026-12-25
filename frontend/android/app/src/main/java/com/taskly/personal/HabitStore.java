package com.taskly.personal;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** Habit snapshot, queued widget actions and running timers for the habit widget. */
final class HabitStore {
    static final String PREFS = "taskly_habits";
    private static final String K_HABITS = "habits";
    private static final String K_OPS = "pending_ops";
    private static long opCounter = 0;

    private HabitStore() {}

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONArray read(SharedPreferences p, String key) {
        try { return new JSONArray(p.getString(key, "[]")); }
        catch (Exception e) { return new JSONArray(); }
    }

    // ---- dates ----------------------------------------------------------------

    static String dateStr(Calendar c) {
        return String.format(Locale.US, "%04d-%02d-%02d",
            c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    static String today() { return dateStr(Calendar.getInstance()); }

    // ---- habits ---------------------------------------------------------------

    static synchronized JSONArray habits(Context c) { return read(prefs(c), K_HABITS); }

    static synchronized JSONObject habitById(Context c, String id) {
        JSONArray all = habits(c);
        for (int i = 0; i < all.length(); i++) {
            JSONObject h = all.optJSONObject(i);
            if (h != null && id.equals(h.optString("id"))) return h;
        }
        return null;
    }

    static synchronized JSONObject selectedHabit(Context c, int widgetId) {
        String id = prefs(c).getString("habit_" + widgetId, "");
        return id.isEmpty() ? null : habitById(c, id);
    }

    static synchronized void selectHabit(Context c, int widgetId, String habitId) {
        prefs(c).edit().putString("habit_" + widgetId, habitId).apply();
    }

    static synchronized void forgetWidget(Context c, int widgetId) {
        prefs(c).edit().remove("habit_" + widgetId).apply();
    }

    static double target(JSONObject habit) {
        if ("check".equals(habit.optString("type", "check"))) return 1;
        return Math.max("timer".equals(habit.optString("type")) ? 1.0 / 60 : 1, habit.optDouble("target", 1));
    }

    // ---- values (snapshot + queued actions) ---------------------------------

    static double applyOp(String kind, double v, String type, double target, double delta) {
        if ("toggle".equals(kind)) {
            if ("check".equals(type)) return v >= 1 ? 0 : 1;
            return v > 0 ? 0 : target;
        }
        if ("step".equals(kind)) return Math.min("count".equals(type) ? target : Double.MAX_VALUE, Math.max(0, Math.round((v + delta) * 100.0) / 100.0));
        return v;
    }

    static double valueFor(JSONObject habit, String date, List<JSONObject> ops) {
        JSONObject logs = habit.optJSONObject("logs");
        double v = logs == null ? 0 : logs.optDouble(date, 0);
        String type = habit.optString("type", "check");
        double target = target(habit);
        for (JSONObject op : ops) {
            if (date.equals(op.optString("date"))) {
                v = applyOp(op.optString("kind"), v, type, target, op.optDouble("delta", 0));
            }
        }
        return v;
    }

    static boolean completed(JSONObject habit, String date, List<JSONObject> ops) {
        return valueFor(habit, date, ops) >= target(habit);
    }

    /** Same rule as computeHabitStreaks().current in the app. */
    static int currentStreak(JSONObject habit, List<JSONObject> ops) {
        Calendar cursor = Calendar.getInstance();
        boolean todayDone = completed(habit, dateStr(cursor), ops);
        if (!todayDone) {
            cursor.add(Calendar.DAY_OF_YEAR, -1);
            if (!completed(habit, dateStr(cursor), ops)) return 0;
        }
        int streak = 0;
        for (int i = 0; i < 730; i++) {
            if (completed(habit, dateStr(cursor), ops)) {
                streak++;
                cursor.add(Calendar.DAY_OF_YEAR, -1);
            } else break;
        }
        return streak;
    }

    // ---- queued actions ------------------------------------------------------

    static synchronized List<JSONObject> opsFor(Context c, String habitId) {
        List<JSONObject> out = new ArrayList<>();
        JSONArray ops = read(prefs(c), K_OPS);
        for (int i = 0; i < ops.length(); i++) {
            JSONObject op = ops.optJSONObject(i);
            if (op != null && habitId.equals(op.optString("habitId"))) out.add(op);
        }
        return out;
    }

    static synchronized JSONArray pendingOps(Context c) { return read(prefs(c), K_OPS); }

    static synchronized void queueOp(Context c, String habitId, String date, String kind, double delta) {
        SharedPreferences p = prefs(c);
        JSONArray ops = read(p, K_OPS);
        try {
            JSONObject op = new JSONObject();
            op.put("id", System.currentTimeMillis() + "-" + (opCounter++));
            op.put("habitId", habitId);
            op.put("date", date);
            op.put("kind", kind);
            op.put("delta", delta);
            ops.put(op);
        } catch (Exception ignored) { return; }
        p.edit().putString(K_OPS, ops.toString()).apply();
    }

    static synchronized void saveSnapshot(Context c, JSONArray habits, JSONArray ackOps) {
        SharedPreferences p = prefs(c);
        SharedPreferences.Editor e = p.edit();
        e.putString(K_HABITS, habits.toString());
        if (ackOps != null && ackOps.length() > 0) {
            JSONArray cur = read(p, K_OPS);
            JSONArray next = new JSONArray();
            for (int i = 0; i < cur.length(); i++) {
                JSONObject op = cur.optJSONObject(i);
                if (op == null) continue;
                boolean acked = false;
                for (int k = 0; k < ackOps.length(); k++) {
                    if (op.optString("id").equals(ackOps.optString(k))) { acked = true; break; }
                }
                if (!acked) next.put(op);
            }
            e.putString(K_OPS, next.toString());
        }
        e.apply();
    }

    // ---- timers (survive app close / reboot: only the start time is stored) --

    static synchronized long timerStart(Context c, String habitId) {
        return prefs(c).getLong("timer_" + habitId, 0L);
    }

    static synchronized void startTimer(Context c, String habitId) {
        prefs(c).edit().putLong("timer_" + habitId, System.currentTimeMillis()).apply();
    }

    static synchronized void clearTimer(Context c, String habitId) {
        prefs(c).edit().remove("timer_" + habitId).apply();
    }
}
