package com.taskly.personal;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/** Shared storage + helpers for the home-screen widget (lists, tasks, queued actions). */
final class WidgetStore {
    static final String PREFS = "taskly_widget";
    static final String TEMP_PREFIX = "pending-";

    private static final String K_LISTS = "lists";
    private static final String K_TASKS = "tasks";
    private static final String K_TOGGLES = "pending_toggles";
    private static final String K_ADDS = "pending_adds";

    private WidgetStore() {}

    private static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONArray read(SharedPreferences p, String key) {
        try { return new JSONArray(p.getString(key, "[]")); }
        catch (Exception e) { return new JSONArray(); }
    }

    private static boolean contains(JSONArray array, String value) {
        for (int i = 0; i < array.length(); i++) {
            if (value.equals(array.optString(i))) return true;
        }
        return false;
    }

    // ---- lists / selection -------------------------------------------------

    static synchronized JSONArray lists(Context c) {
        return read(prefs(c), K_LISTS);
    }

    /** The list this widget instance shows (falls back to the first list). */
    static synchronized JSONObject selectedList(Context c, int widgetId) {
        SharedPreferences p = prefs(c);
        JSONArray lists = read(p, K_LISTS);
        String wanted = p.getString("list_id_" + widgetId, "");
        JSONObject first = null;
        for (int i = 0; i < lists.length(); i++) {
            JSONObject list = lists.optJSONObject(i);
            if (list == null) continue;
            if (first == null) first = list;
            if (list.optString("id").equals(wanted)) return list;
        }
        return first;
    }

    static synchronized void selectList(Context c, int widgetId, String listId) {
        prefs(c).edit().putString("list_id_" + widgetId, listId).apply();
    }

    static synchronized void forgetWidget(Context c, int widgetId) {
        prefs(c).edit().remove("list_id_" + widgetId).apply();
    }

    // ---- tasks shown in the widget ----------------------------------------

    /** Open tasks of the selected list, minus ones just ticked, plus ones just added. */
    static synchronized List<JSONObject> visibleTasks(Context c, int widgetId) {
        List<JSONObject> out = new ArrayList<>();
        JSONObject list = selectedList(c, widgetId);
        if (list == null) return out;
        String listId = list.optString("id");
        SharedPreferences p = prefs(c);

        Set<String> hidden = new HashSet<>();
        JSONArray toggles = read(p, K_TOGGLES);
        for (int i = 0; i < toggles.length(); i++) hidden.add(toggles.optString(i));

        JSONArray tasks = read(p, K_TASKS);
        for (int i = 0; i < tasks.length(); i++) {
            JSONObject t = tasks.optJSONObject(i);
            if (t == null) continue;
            if (listId.equals(t.optString("listId")) && !hidden.contains(t.optString("id"))) out.add(t);
        }

        JSONArray adds = read(p, K_ADDS);
        for (int i = 0; i < adds.length(); i++) {
            JSONObject a = adds.optJSONObject(i);
            if (a == null || !listId.equals(a.optString("listId"))) continue;
            try {
                JSONObject t = new JSONObject();
                t.put("id", a.optString("tempId"));
                t.put("title", a.optString("title"));
                out.add(t);
            } catch (Exception ignored) { }
        }
        return out;
    }

    // ---- queued actions (applied by the app next time it is alive) ----------

    static synchronized void queueToggle(Context c, String taskId) {
        SharedPreferences p = prefs(c);
        if (taskId.startsWith(TEMP_PREFIX)) {      // ticking a task that was only added from the widget
            removeAdd(p, taskId);
            return;
        }
        JSONArray toggles = read(p, K_TOGGLES);
        if (contains(toggles, taskId)) return;
        toggles.put(taskId);
        p.edit().putString(K_TOGGLES, toggles.toString()).apply();
    }

    static synchronized void queueAdd(Context c, String listId, String title) {
        SharedPreferences p = prefs(c);
        JSONArray adds = read(p, K_ADDS);
        try {
            JSONObject a = new JSONObject();
            a.put("tempId", TEMP_PREFIX + System.nanoTime());
            a.put("listId", listId);
            a.put("title", title);
            adds.put(a);
        } catch (Exception ignored) { return; }
        p.edit().putString(K_ADDS, adds.toString()).apply();
    }

    private static void removeAdd(SharedPreferences p, String tempId) {
        JSONArray adds = read(p, K_ADDS);
        JSONArray next = new JSONArray();
        for (int i = 0; i < adds.length(); i++) {
            JSONObject a = adds.optJSONObject(i);
            if (a != null && !tempId.equals(a.optString("tempId"))) next.put(a);
        }
        p.edit().putString(K_ADDS, next.toString()).apply();
    }

    static synchronized JSONArray pendingToggles(Context c) { return read(prefs(c), K_TOGGLES); }
    static synchronized JSONArray pendingAdds(Context c) { return read(prefs(c), K_ADDS); }

    /** Stores the app's fresh snapshot and, in the same step, clears actions the app has applied. */
    static synchronized void saveSnapshot(Context c, JSONArray lists, JSONArray tasks,
                                          JSONArray ackToggles, JSONArray ackAdds) {
        SharedPreferences p = prefs(c);
        SharedPreferences.Editor e = p.edit();
        e.putString(K_LISTS, lists.toString()).putString(K_TASKS, tasks.toString());

        if (ackToggles != null && ackToggles.length() > 0) {
            JSONArray cur = read(p, K_TOGGLES);
            JSONArray next = new JSONArray();
            for (int i = 0; i < cur.length(); i++) {
                if (!contains(ackToggles, cur.optString(i))) next.put(cur.optString(i));
            }
            e.putString(K_TOGGLES, next.toString());
        }
        if (ackAdds != null && ackAdds.length() > 0) {
            JSONArray cur = read(p, K_ADDS);
            JSONArray next = new JSONArray();
            for (int i = 0; i < cur.length(); i++) {
                JSONObject a = cur.optJSONObject(i);
                if (a != null && !contains(ackAdds, a.optString("tempId"))) next.put(a);
            }
            e.putString(K_ADDS, next.toString());
        }
        e.apply();
    }
}
