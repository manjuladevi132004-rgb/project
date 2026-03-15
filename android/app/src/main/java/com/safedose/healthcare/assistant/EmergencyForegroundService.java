package com.safedose.healthcare.assistant;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.IBinder;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import com.google.firebase.firestore.FirebaseFirestore;
import java.util.HashMap;
import java.util.Map;

public class EmergencyForegroundService extends Service implements SensorEventListener {

    private static final String TAG = "EmergencyService";
    private static final String PREFS_NAME = "safedose_emergency_prefs";
    private static final String KEY_USER_ID = "userId";
    private static final String KEY_CARETAKER_ID = "caretakerId";
    private static final String KEY_MESSAGE = "message";

    private static final String MONITOR_CHANNEL_ID = "safedose_emergency_monitor";
    private static final String ALERT_CHANNEL_ID = "safedose_emergency_alert_high";
    private static final int MONITOR_NOTIFICATION_ID = 1001;
    private static final int ALERT_NOTIFICATION_ID = 1002;

    // Conservative defaults to reduce battery use and false positives.
    private static final float SHAKE_THRESHOLD = 14.5f;
    private static final long MIN_SHAKE_INTERVAL_MS = 10000L;

    private SensorManager sensorManager;
    private Sensor accelerometer;
    private long lastShakeAtMs = 0L;
    public static boolean isConfigured(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String userId = prefs.getString(KEY_USER_ID, "");
        String caretakerId = prefs.getString(KEY_CARETAKER_ID, "");
        return userId != null && !userId.isEmpty() && caretakerId != null && !caretakerId.isEmpty();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannels();
        startForeground(MONITOR_NOTIFICATION_ID, buildMonitorNotification());
        registerShakeListener();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (accelerometer == null) {
            registerShakeListener();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        if (sensorManager != null) {
            sensorManager.unregisterListener(this);
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // no-op
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (event.sensor == null || event.sensor.getType() != Sensor.TYPE_ACCELEROMETER) {
            return;
        }

        float x = event.values[0];
        float y = event.values[1];
        float z = event.values[2];
        float magnitude = (float) Math.sqrt((x * x) + (y * y) + (z * z));
        float delta = Math.abs(magnitude - SensorManager.GRAVITY_EARTH);
        if (delta < SHAKE_THRESHOLD) return;

        long now = System.currentTimeMillis();
        if (now - lastShakeAtMs < MIN_SHAKE_INTERVAL_MS) return;
        lastShakeAtMs = now;
        handleShakeDetected();
    }

    private void registerShakeListener() {
        sensorManager = (SensorManager) getSystemService(SENSOR_SERVICE);
        if (sensorManager == null) {
            Log.e(TAG, "SensorManager unavailable");
            return;
        }
        accelerometer = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        if (accelerometer == null) {
            Log.e(TAG, "Accelerometer not available");
            return;
        }
        sensorManager.registerListener(this, accelerometer, SensorManager.SENSOR_DELAY_NORMAL);
    }

    private Notification buildMonitorNotification() {
        return new NotificationCompat.Builder(this, MONITOR_CHANNEL_ID)
                .setContentTitle("SafeDose Emergency Monitoring")
                .setContentText("Shake detection is active")
                .setSmallIcon(R.mipmap.ic_launcher)
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .build();
    }

    private void createNotificationChannels() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;

        NotificationChannel monitorChannel = new NotificationChannel(
                MONITOR_CHANNEL_ID,
                "SafeDose Emergency Monitor",
                NotificationManager.IMPORTANCE_LOW
        );
        monitorChannel.setDescription("Foreground monitoring for emergency shake detection");

        NotificationChannel alertChannel = new NotificationChannel(
                ALERT_CHANNEL_ID,
                "SafeDose Emergency Alerts",
                NotificationManager.IMPORTANCE_HIGH
        );
        alertChannel.setDescription("High priority emergency alerts");
        alertChannel.enableVibration(true);

        manager.createNotificationChannel(monitorChannel);
        manager.createNotificationChannel(alertChannel);
    }

    private void handleShakeDetected() {
        showImmediateEmergencyNotification();
        sendEmergencyToFirestore();
    }

    private void showImmediateEmergencyNotification() {
        Notification notification = new NotificationCompat.Builder(this, ALERT_CHANNEL_ID)
                .setContentTitle("🚨 Emergency Alert")
                .setContentText("Emergency help needed")
                .setSmallIcon(R.mipmap.ic_launcher)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setAutoCancel(true)
                .build();

        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager != null) {
            manager.notify(ALERT_NOTIFICATION_ID, notification);
        }
    }

    private void sendEmergencyToFirestore() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        String userId = prefs.getString(KEY_USER_ID, "");
        String caretakerId = prefs.getString(KEY_CARETAKER_ID, "");
        String message = prefs.getString(KEY_MESSAGE, "Emergency help needed");

        if (userId == null || userId.isEmpty() || caretakerId == null || caretakerId.isEmpty()) {
            Log.w(TAG, "Emergency not sent: missing userId/caretakerId configuration");
            return;
        }

        Map<String, Object> emergencyData = new HashMap<>();
        emergencyData.put("userId", userId);
        emergencyData.put("caretakerId", caretakerId);
        emergencyData.put("message", message);
        emergencyData.put("timestamp", System.currentTimeMillis());
        emergencyData.put("status", "pending");

        FirebaseFirestore db = FirebaseFirestore.getInstance();
        db.collection("emergencies")
                .add(emergencyData)
                .addOnSuccessListener(ref -> Log.i(TAG, "Emergency written from shake detection"))
                .addOnFailureListener(err -> Log.e(TAG, "Failed to write emergency to Firestore", err));
    }
}
