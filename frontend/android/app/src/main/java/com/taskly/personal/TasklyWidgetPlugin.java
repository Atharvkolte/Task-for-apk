package com.taskly.personal;

import android.content.Context;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;

@CapacitorPlugin(name = "TasklyWidget")
public class TasklyWidgetPlugin extends Plugin {

    // ---------------- Task widget ----------------

    /** App -> widget: push lists + open tasks; also acknowledge widget actions already applied. */
    @PluginMethod
    public void setTasks(PluginCall call) {
        JSONArray lists = call.getArray("lists");
        JSONArray tasks = call.getArray("tasks");
        JSONArray ackToggles = call.getArray("ackToggles");
        JSONArray ackAdds = call.getArray("ackAdds");
        if (lists == null) lists = new JSONArray();
        if (tasks == null) tasks = new JSONArray();

        Context context = getContext();
        WidgetStore.saveSnapshot(context, lists, tasks, ackToggles, ackAdds);
        TaskWidgetProvider.refreshAll(context);
        call.resolve(new JSObject());
    }

    /** Widget -> app: tasks ticked / added on the home screen that the app still has to save. */
    @PluginMethod
    public void getPending(PluginCall call) {
        Context context = getContext();
        JSObject result = new JSObject();
        result.put("toggles", WidgetStore.pendingToggles(context));
        result.put("adds", WidgetStore.pendingAdds(context));
        call.resolve(result);
    }

    // ---------------- Habit widget ----------------

    /** App -> widget: push habits (with logs) and acknowledge widget actions already applied. */
    @PluginMethod
    public void setHabits(PluginCall call) {
        JSONArray habits = call.getArray("habits");
        JSONArray ackOps = call.getArray("ackOps");
        if (habits == null) habits = new JSONArray();

        Context context = getContext();
        HabitStore.saveSnapshot(context, habits, ackOps);
        HabitWidgetProvider.refreshAll(context);
        call.resolve(new JSObject());
    }

    /** Widget -> app: ticks, +1 / -1 and timer minutes done on the home screen. */
    @PluginMethod
    public void getHabitOps(PluginCall call) {
        JSObject result = new JSObject();
        result.put("ops", HabitStore.pendingOps(getContext()));
        call.resolve(result);
    }
}
