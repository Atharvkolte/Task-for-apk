package com.taskly.personal;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "WorkspaceExport")
public class WorkspaceExportPlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("type", "application/json"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "taskly-workspace.json"));
        startActivityForResult(call, intent, "writeFile");
    }

    @PluginMethod
    public void printNote(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            android.print.PrintManager manager = (android.print.PrintManager)
                getActivity().getSystemService(android.content.Context.PRINT_SERVICE);
            String name = call.getString("name", "Taskly note");
            if (manager == null) { call.reject("Printing unavailable."); return; }
            manager.print(name, getBridge().getWebView().createPrintDocumentAdapter(name), null);
            call.resolve();
        });
    }

    @ActivityCallback
    private void writeFile(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() == null ? null : result.getData().getData();
        String json = call.getString("json");
        if (result.getResultCode() != Activity.RESULT_OK || uri == null || json == null) {
            call.reject("Export cancelled.");
            return;
        }
        getBridge().execute(() -> {
            try (OutputStream stream = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                if (stream == null) throw new IOException();
                stream.write(call.getBoolean("binary", false)
                    ? android.util.Base64.decode(json, android.util.Base64.DEFAULT)
                    : json.getBytes(StandardCharsets.UTF_8));
            } catch (IOException | SecurityException | IllegalArgumentException ex) {
                call.reject("Export failed. Check storage and try again.");
                return;
            }
            call.resolve();
        });
    }
}
