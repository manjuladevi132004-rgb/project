package com.safedose.healthcare.assistant;

import android.content.Context;
import android.content.Intent;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "EmergencyMonitor")
public class EmergencyMonitorPlugin extends Plugin {

    private static final String PREFS_NAME = "safedose_emergency_prefs";
    private static final String KEY_USER_ID = "userId";
    private static final String KEY_CARETAKER_ID = "caretakerId";
    private static final String KEY_MESSAGE = "message";

    @PluginMethod
    public void configure(PluginCall call) {
        String userId = call.getString("userId", "");
        String caretakerId = call.getString("caretakerId", "");
        String message = call.getString("message", "Emergency help needed");

        if (userId.isEmpty() || caretakerId.isEmpty()) {
            call.reject("userId and caretakerId are required");
            return;
        }

        Context context = getContext();
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_USER_ID, userId)
                .putString(KEY_CARETAKER_ID, caretakerId)
                .putString(KEY_MESSAGE, message)
                .apply();

        call.resolve();
    }

    @PluginMethod
    public void startMonitoring(PluginCall call) {
        Context context = getContext();
        Intent serviceIntent = new Intent(context, EmergencyForegroundService.class);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(serviceIntent);
        } else {
            context.startService(serviceIntent);
        }
        call.resolve();
    }

    @PluginMethod
    public void stopMonitoring(PluginCall call) {
        Context context = getContext();
        Intent serviceIntent = new Intent(context, EmergencyForegroundService.class);
        context.stopService(serviceIntent);
        call.resolve();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("configured", EmergencyForegroundService.isConfigured(getContext()));
        call.resolve(ret);
    }
}
