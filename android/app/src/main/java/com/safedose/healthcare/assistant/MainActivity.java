package com.safedose.healthcare.assistant;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(EmergencyMonitorPlugin.class);
        registerPlugin(CapacitorReminderPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
