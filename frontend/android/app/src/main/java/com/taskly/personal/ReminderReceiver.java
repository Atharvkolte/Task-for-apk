package com.taskly.personal;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.util.Log;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class ReminderReceiver extends BroadcastReceiver {
    static final String CHANNEL = "taskly_reminders";
    private static final int FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            reconcile(context, null);
        } catch (JSONException | SecurityException ex) {
            Log.w("Taskly", "Unable to restore reminders");
        }
    }

    // One inexact wakeup for the nearest instant. Always re-read the current
    // snapshot so a stale broadcast cannot resurrect a deleted task.
    static synchronized void reconcile(Context context, JSONArray replacement) throws JSONException {
        SharedPreferences prefs = context.getSharedPreferences("taskly_reminders", Context.MODE_PRIVATE);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        PendingIntent wake = PendingIntent.getBroadcast(context, 0, new Intent(context, ReminderReceiver.class), FLAGS);
        alarms.cancel(wake);
        JSONArray items = replacement != null ? replacement : new JSONArray(prefs.getString("pending", "[]"));
        if (replacement != null) {
            JSONArray previous = new JSONArray(prefs.getString("active", "[]"));
            java.util.HashSet<String> current = new java.util.HashSet<>();
            for (int i=0; i<items.length(); i++) current.add(items.getJSONObject(i).getString("key"));
            for (int i=0; i<previous.length(); i++) {
                String key = previous.getString(i);
                if (!current.contains(key)) manager.cancel(key, 1);
            }
            prefs.edit().putString("active", new JSONArray(current).toString()).apply();
        }
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "Task reminders", NotificationManager.IMPORTANCE_DEFAULT));
        boolean enabled = manager.areNotificationsEnabled()
            && manager.getNotificationChannel(CHANNEL).getImportance() != NotificationManager.IMPORTANCE_NONE;
        JSONArray pending = new JSONArray();
        long now = System.currentTimeMillis();
        long next = Long.MAX_VALUE;
        for (int i=0; i<items.length(); i++) {
            JSONObject task = items.getJSONObject(i);
            String key = task.getString("key");
            long at = task.getLong("at");
            if (prefs.contains("sent:" + key)) continue;
            if (at > now) {
                pending.put(task);
                next = Math.min(at, next);
            } else if (enabled) {
                PendingIntent open = PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class), FLAGS);
                Notification notification = new Notification.Builder(context, CHANNEL)
                    .setSmallIcon(android.R.drawable.ic_popup_reminder)
                    .setContentTitle("Task reminder").setContentText(task.getString("title"))
                    .setVisibility(Notification.VISIBILITY_PRIVATE)
                    .setAutoCancel(true).setOnlyAlertOnce(true).setContentIntent(open).build();
                manager.notify(key, 1, notification);
                prefs.edit().putBoolean("sent:" + key, true).apply();
            } else pending.put(task);
        }
        prefs.edit().putString("pending", pending.toString()).apply();
        if (enabled && next != Long.MAX_VALUE) {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, wake);
        }
    }
}
