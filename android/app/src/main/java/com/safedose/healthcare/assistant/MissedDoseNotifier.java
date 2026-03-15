package com.safedose.healthcare.assistant;

import android.util.Log;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MissedDoseNotifier {
    private MissedDoseNotifier() {}

    private static final String TAG = "MissedDoseNotifier";
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private static final String FCM_LEGACY_ENDPOINT = "https://fcm.googleapis.com/fcm/send";

    public static void notifyCaretaker(android.content.Context context, AlarmScheduler.ReminderPayload payload) {
        String token = payload.getCaretakerFcmToken();
        String serverKey = payload.getFcmServerKey();
        if (token == null || token.trim().isEmpty() || serverKey == null || serverKey.trim().isEmpty()) {
            Log.e(TAG, "Caretaker token or FCM server key missing.");
            return;
        }
        EXECUTOR.execute(() -> {
            HttpURLConnection connection = null;
            try {
                JSONObject root = new JSONObject();
                root.put("to", token);
                root.put("priority", "high");

                JSONObject notification = new JSONObject();
                notification.put("title", "Missed Dose Alert");
                notification.put("body", "Elderly did not respond to medicine reminder.");
                root.put("notification", notification);

                JSONObject data = new JSONObject();
                data.put("type", "missed_dose_alert");
                data.put("reminderId", payload.getReminderId());
                data.put("medicineName", payload.getMedicineName());
                root.put("data", data);

                URL url = new URL(FCM_LEGACY_ENDPOINT);
                connection = (HttpURLConnection) url.openConnection();
                connection.setRequestMethod("POST");
                connection.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                connection.setRequestProperty("Authorization", "key=" + serverKey);
                connection.setDoOutput(true);
                connection.setConnectTimeout(10000);
                connection.setReadTimeout(10000);

                byte[] body = root.toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = connection.getOutputStream()) {
                    os.write(body);
                    os.flush();
                }
                int code = connection.getResponseCode();
                if (code < 200 || code >= 300) {
                    Log.e(TAG, "FCM request failed. HTTP " + code);
                }
            } catch (Exception ex) {
                Log.e(TAG, "Failed to send missed dose alert", ex);
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
            }
        });
    }
}
