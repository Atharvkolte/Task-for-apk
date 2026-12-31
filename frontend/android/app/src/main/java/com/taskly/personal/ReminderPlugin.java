package com.taskly.personal;

import android.Manifest;
import android.app.NotificationManager;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(name = "TasklyReminders", permissions = {
    @Permission(alias = "alerts", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class ReminderPlugin extends Plugin {
    @PluginMethod
    public void permission(PluginCall call) {
        NotificationManager manager = getContext().getSystemService(NotificationManager.class);
        android.app.NotificationChannel channel = manager.getNotificationChannel(ReminderReceiver.CHANNEL);
        boolean enabled = manager.areNotificationsEnabled()
            && (channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE);
        JSObject result = new JSObject();
        result.put("state", enabled ? "granted" : "denied");
        call.resolve(result);
    }

    @PluginMethod
    public void allow(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("alerts") != PermissionState.GRANTED) {
            requestPermissionForAlias("alerts", call, "afterPermission");
        } else permission(call);
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        permission(call);
    }

    @PluginMethod
    public void replace(PluginCall call) {
        try {
            ReminderReceiver.reconcile(getContext(), call.getArray("items"));
            call.resolve();
        } catch (Exception ex) {
            call.reject("Could not schedule reminders");
        }
    }
}
