package com.safedose.healthcare.assistant;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

public final class AlarmScheduler {
    private AlarmScheduler() {}

    public static final String PREFS_NAME = "safedose_medicine_reminders";
    public static final String KEY_REMINDERS = "reminders";

    public static final String EXTRA_REMINDER_ID = "extra_reminder_id";
    public static final String EXTRA_STAGE = "extra_stage";

    public static final int STAGE_PRIMARY = 0;
    public static final int STAGE_FOLLOWUP_1 = 1;
    public static final int STAGE_FOLLOWUP_2 = 2;

    public static synchronized void scheduleReminder(Context context, ReminderPayload payload) {
        payload.setStage(STAGE_PRIMARY);
        payload.setNextTriggerAt(payload.getTriggerTimeMillis());
        payload.setResponded(false);
        saveReminder(context, payload);
        scheduleInternal(context, payload.getReminderId(), STAGE_PRIMARY, payload.getTriggerTimeMillis());
    }

    public static synchronized void scheduleStage(Context context, String reminderId, int stage, long triggerAtMillis) {
        ReminderPayload payload = getReminder(context, reminderId);
        if (payload == null) {
            return;
        }
        payload.setStage(stage);
        payload.setNextTriggerAt(triggerAtMillis);
        saveReminder(context, payload);
        scheduleInternal(context, reminderId, stage, triggerAtMillis);
    }

    public static synchronized void markResponded(Context context, String reminderId, boolean taken) {
        ReminderPayload payload = getReminder(context, reminderId);
        if (payload == null) {
            return;
        }
        payload.setResponded(true);
        payload.setTaken(taken);
        saveReminder(context, payload);
    }

    public static synchronized boolean isResponded(Context context, String reminderId) {
        ReminderPayload payload = getReminder(context, reminderId);
        return payload != null && payload.isResponded();
    }

    public static synchronized void cancelReminder(Context context, String reminderId) {
        cancelAllStageAlarms(context, reminderId);
        FollowUpScheduler.cancelAllTimeouts(context, reminderId);
        removeReminder(context, reminderId);
    }

    public static synchronized void cancelAllReminders(Context context) {
        List<ReminderPayload> reminders = getAllReminders(context);
        for (ReminderPayload payload : reminders) {
            if (payload == null || payload.getReminderId() == null || payload.getReminderId().trim().isEmpty()) {
                continue;
            }
            cancelAllStageAlarms(context, payload.getReminderId());
            FollowUpScheduler.cancelAllTimeouts(context, payload.getReminderId());
        }
        persistReminderArray(context, new JSONArray());
    }

    public static synchronized void removeReminder(Context context, String reminderId) {
        JSONArray array = getReminderArray(context);
        JSONArray updated = new JSONArray();
        for (int i = 0; i < array.length(); i++) {
            JSONObject item = array.optJSONObject(i);
            if (item == null) {
                continue;
            }
            String id = item.optString("reminderId", "");
            if (!reminderId.equals(id)) {
                updated.put(item);
            }
        }
        persistReminderArray(context, updated);
    }

    public static synchronized ReminderPayload getReminder(Context context, String reminderId) {
        JSONArray array = getReminderArray(context);
        for (int i = 0; i < array.length(); i++) {
            JSONObject item = array.optJSONObject(i);
            if (item == null) {
                continue;
            }
            if (reminderId.equals(item.optString("reminderId", ""))) {
                return ReminderPayload.fromJson(item);
            }
        }
        return null;
    }

    public static synchronized List<ReminderPayload> getAllReminders(Context context) {
        JSONArray array = getReminderArray(context);
        List<ReminderPayload> list = new ArrayList<>();
        for (int i = 0; i < array.length(); i++) {
            JSONObject item = array.optJSONObject(i);
            if (item != null) {
                list.add(ReminderPayload.fromJson(item));
            }
        }
        return list;
    }

    public static synchronized void rescheduleAfterBoot(Context context) {
        long now = System.currentTimeMillis();
        List<ReminderPayload> reminders = getAllReminders(context);
        for (ReminderPayload payload : reminders) {
            if (payload.isResponded()) {
                continue;
            }
            long triggerAt = payload.getNextTriggerAt();
            if (triggerAt <= 0L) {
                triggerAt = payload.getTriggerTimeMillis();
            }
            if (triggerAt < now) {
                triggerAt = now + 5_000L;
            }
            scheduleInternal(context, payload.getReminderId(), payload.getStage(), triggerAt);
        }
    }

    public static void cancelAllStageAlarms(Context context, String reminderId) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            return;
        }
        for (int stage = STAGE_PRIMARY; stage <= STAGE_FOLLOWUP_2; stage++) {
            PendingIntent pi = buildTriggerPendingIntent(context, reminderId, stage, PendingIntent.FLAG_NO_CREATE);
            if (pi != null) {
                alarmManager.cancel(pi);
                pi.cancel();
            }
        }
    }

    private static void scheduleInternal(Context context, String reminderId, int stage, long triggerAtMillis) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            return;
        }
        PendingIntent pendingIntent = buildTriggerPendingIntent(
                context,
                reminderId,
                stage,
                PendingIntent.FLAG_UPDATE_CURRENT
        );
        PowerManager powerManager = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wakeLock = powerManager.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                "SafeDose:AlarmWakeLock"
        );
        wakeLock.acquire(5000);
        try {
            alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent);
        } catch (SecurityException e) {
            e.printStackTrace();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                Intent requestIntent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                requestIntent.setData(Uri.parse("package:" + context.getPackageName()));
                requestIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(requestIntent);
            }
        }
    }

    private static PendingIntent buildTriggerPendingIntent(
            Context context,
            String reminderId,
            int stage,
            int flags
    ) {
        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.setAction(AlarmReceiver.ACTION_TRIGGER_REMINDER);

        intent.putExtra(EXTRA_REMINDER_ID, reminderId);
        intent.putExtra(EXTRA_STAGE, stage);

        int requestCode = Math.abs((reminderId + "_trigger_" + stage).hashCode());

        int finalFlags = flags | PendingIntent.FLAG_IMMUTABLE;

        return PendingIntent.getBroadcast(
                context,
                requestCode,
                intent,
                finalFlags
        );
    }

    private static void saveReminder(Context context, ReminderPayload payload) {
        JSONArray array = getReminderArray(context);
        JSONArray updated = new JSONArray();
        boolean replaced = false;
        for (int i = 0; i < array.length(); i++) {
            JSONObject item = array.optJSONObject(i);
            if (item == null) {
                continue;
            }
            String id = item.optString("reminderId", "");
            if (payload.getReminderId().equals(id)) {
                updated.put(payload.toJson());
                replaced = true;
            } else {
                updated.put(item);
            }
        }
        if (!replaced) {
            updated.put(payload.toJson());
        }
        persistReminderArray(context, updated);
    }

    private static JSONArray getReminderArray(Context context) {
        String raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).getString(KEY_REMINDERS, "[]");
        try {
            return new JSONArray(raw);
        } catch (JSONException ignored) {
            return new JSONArray();
        }
    }

    private static void persistReminderArray(Context context, JSONArray array) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_REMINDERS, array.toString())
                .apply();
    }

    public static final class ReminderPayload {
        private String reminderId;
        private String medicineName;
        private String imagePath;
        private String translatedMessage;
        private String voiceInstruction;
        private String translatedInstruction;
        private String dosage;
        private String languageCode;
        private long triggerTimeMillis;
        private long nextTriggerAt;
        private int stage;
        private boolean responded;
        private boolean taken;
        private String caretakerFcmToken;
        private String fcmServerKey;

        public JSONObject toJson() {
            JSONObject object = new JSONObject();
            try {
                object.put("reminderId", reminderId);
                object.put("medicineName", medicineName);
                object.put("imagePath", imagePath);
                object.put("translatedMessage", translatedMessage);
                object.put("voiceInstruction", voiceInstruction);
                object.put("translatedInstruction", translatedInstruction);
                object.put("dosage", dosage);
                object.put("languageCode", languageCode);
                object.put("translatedText", translatedMessage);
                object.put("preferredLanguage", languageCode);
                object.put("triggerTimeMillis", triggerTimeMillis);
                object.put("nextTriggerAt", nextTriggerAt);
                object.put("stage", stage);
                object.put("responded", responded);
                object.put("taken", taken);
                object.put("caretakerFcmToken", caretakerFcmToken);
                object.put("fcmServerKey", fcmServerKey);
            } catch (JSONException ignored) {}
            return object;
        }

        public static ReminderPayload fromJson(JSONObject object) {
            ReminderPayload payload = new ReminderPayload();
            payload.reminderId = object.optString("reminderId", "");
            payload.medicineName = object.optString("medicineName", "");
            payload.imagePath = object.optString("imagePath", "");
            payload.translatedMessage = object.optString(
                    "translatedMessage",
                    object.optString("translatedText", "")
            );
            payload.voiceInstruction = object.optString("voiceInstruction", "");
            payload.translatedInstruction = object.optString("translatedInstruction", "");
            payload.dosage = object.optString("dosage", "");
            payload.languageCode = object.optString(
                    "languageCode",
                    object.optString("preferredLanguage", "en-IN")
            );
            payload.triggerTimeMillis = object.optLong("triggerTimeMillis", 0L);
            payload.nextTriggerAt = object.optLong("nextTriggerAt", payload.triggerTimeMillis);
            payload.stage = object.optInt("stage", STAGE_PRIMARY);
            payload.responded = object.optBoolean("responded", false);
            payload.taken = object.optBoolean("taken", false);
            payload.caretakerFcmToken = object.optString("caretakerFcmToken", "");
            payload.fcmServerKey = object.optString("fcmServerKey", "");
            return payload;
        }

        public String getReminderId() {
            return reminderId;
        }

        public void setReminderId(String reminderId) {
            this.reminderId = reminderId;
        }

        public String getMedicineName() {
            return medicineName;
        }

        public void setMedicineName(String medicineName) {
            this.medicineName = medicineName;
        }

        public String getImagePath() {
            return imagePath;
        }

        public void setImagePath(String imagePath) {
            this.imagePath = imagePath;
        }

        public String getTranslatedMessage() {
            return translatedMessage;
        }

        public void setTranslatedMessage(String translatedMessage) {
            this.translatedMessage = translatedMessage;
        }

        public String getLanguageCode() {
            return languageCode;
        }

        public void setLanguageCode(String languageCode) {
            this.languageCode = languageCode;
        }

        public String getVoiceInstruction() {
            return voiceInstruction;
        }

        public void setVoiceInstruction(String voiceInstruction) {
            this.voiceInstruction = voiceInstruction;
        }

        public String getTranslatedInstruction() {
            return translatedInstruction;
        }

        public void setTranslatedInstruction(String translatedInstruction) {
            this.translatedInstruction = translatedInstruction;
        }

        public String getDosage() {
            return dosage;
        }

        public void setDosage(String dosage) {
            this.dosage = dosage;
        }

        public String getTranslatedText() {
            return translatedMessage;
        }

        public void setTranslatedText(String translatedText) {
            this.translatedMessage = translatedText;
        }

        public String getPreferredLanguage() {
            return languageCode;
        }

        public void setPreferredLanguage(String preferredLanguage) {
            this.languageCode = preferredLanguage;
        }

        public long getTriggerTimeMillis() {
            return triggerTimeMillis;
        }

        public void setTriggerTimeMillis(long triggerTimeMillis) {
            this.triggerTimeMillis = triggerTimeMillis;
        }

        public long getNextTriggerAt() {
            return nextTriggerAt;
        }

        public void setNextTriggerAt(long nextTriggerAt) {
            this.nextTriggerAt = nextTriggerAt;
        }

        public int getStage() {
            return stage;
        }

        public void setStage(int stage) {
            this.stage = stage;
        }

        public boolean isResponded() {
            return responded;
        }

        public void setResponded(boolean responded) {
            this.responded = responded;
        }

        public boolean isTaken() {
            return taken;
        }

        public void setTaken(boolean taken) {
            this.taken = taken;
        }

        public String getCaretakerFcmToken() {
            return caretakerFcmToken;
        }

        public void setCaretakerFcmToken(String caretakerFcmToken) {
            this.caretakerFcmToken = caretakerFcmToken;
        }

        public String getFcmServerKey() {
            return fcmServerKey;
        }

        public void setFcmServerKey(String fcmServerKey) {
            this.fcmServerKey = fcmServerKey;
        }
    }
}
