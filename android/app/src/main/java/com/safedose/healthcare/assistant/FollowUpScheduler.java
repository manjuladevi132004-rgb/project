package com.safedose.healthcare.assistant;

import android.app.AlarmManager;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

public final class FollowUpScheduler {
    private FollowUpScheduler() {}

    private static final long FOLLOW_UP_1_DELAY_MS = 10L * 60L * 1000L;
    private static final long FOLLOW_UP_2_DELAY_MS = 15L * 60L * 1000L;
    private static final long RESPONSE_TIMEOUT_MS = 2L * 60L * 1000L;
    private static final long SNOOZE_DELAY_MS = 10L * 60L * 1000L;

    public static void scheduleResponseTimeout(Context context, String reminderId, int stage) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            return;
        }
        PendingIntent timeoutIntent = buildTimeoutPendingIntent(
                context,
                reminderId,
                stage,
                PendingIntent.FLAG_UPDATE_CURRENT
        );
        long triggerAt = System.currentTimeMillis() + RESPONSE_TIMEOUT_MS;
        alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, timeoutIntent);
    }

    public static void cancelTimeout(Context context, String reminderId, int stage) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) {
            return;
        }
        PendingIntent timeoutIntent = buildTimeoutPendingIntent(context, reminderId, stage, PendingIntent.FLAG_NO_CREATE);
        if (timeoutIntent != null) {
            alarmManager.cancel(timeoutIntent);
            timeoutIntent.cancel();
        }
    }

    public static void cancelAllTimeouts(Context context, String reminderId) {
        cancelTimeout(context, reminderId, AlarmScheduler.STAGE_PRIMARY);
        cancelTimeout(context, reminderId, AlarmScheduler.STAGE_FOLLOWUP_1);
        cancelTimeout(context, reminderId, AlarmScheduler.STAGE_FOLLOWUP_2);
    }

    public static void handleNoResponse(Context context, String reminderId, int stage) {
        AlarmScheduler.ReminderPayload payload = AlarmScheduler.getReminder(context, reminderId);
        if (payload == null || payload.isResponded()) {
            return;
        }
        if (stage == AlarmScheduler.STAGE_PRIMARY) {
            AlarmScheduler.scheduleStage(
                    context,
                    reminderId,
                    AlarmScheduler.STAGE_FOLLOWUP_1,
                    System.currentTimeMillis() + FOLLOW_UP_1_DELAY_MS
            );
            return;
        }
        if (stage == AlarmScheduler.STAGE_FOLLOWUP_1) {
            AlarmScheduler.scheduleStage(
                    context,
                    reminderId,
                    AlarmScheduler.STAGE_FOLLOWUP_2,
                    System.currentTimeMillis() + FOLLOW_UP_2_DELAY_MS
            );
            return;
        }
        MissedDoseNotifier.notifyCaretaker(context, payload);
        AlarmScheduler.cancelReminder(context, reminderId);
    }

    public static void handleSnooze(Context context, String reminderId, int stage) {
        AlarmScheduler.ReminderPayload payload = AlarmScheduler.getReminder(context, reminderId);
        if (payload == null || payload.isResponded()) {
            return;
        }
        cancelTimeout(context, reminderId, stage);
        AlarmScheduler.scheduleStage(
                context,
                reminderId,
                stage,
                System.currentTimeMillis() + SNOOZE_DELAY_MS
        );
    }

    public static void handleUserResponse(Context context, String reminderId, boolean taken) {
        AlarmScheduler.markResponded(context, reminderId, taken);
        AlarmScheduler.cancelAllStageAlarms(context, reminderId);
        cancelAllTimeouts(context, reminderId);
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.cancel(Math.abs(reminderId.hashCode()));
        }
    }

    static PendingIntent buildTimeoutPendingIntent(Context context, String reminderId, int stage, int flags) {
        Intent intent = new Intent(context, AlarmReceiver.class);
        intent.setAction(AlarmReceiver.ACTION_RESPONSE_TIMEOUT);
        intent.putExtra(AlarmScheduler.EXTRA_REMINDER_ID, reminderId);
        intent.putExtra(AlarmScheduler.EXTRA_STAGE, stage);
        int requestCode = Math.abs((reminderId + "_timeout_" + stage).hashCode());
        return PendingIntent.getBroadcast(context, requestCode, intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }
}
