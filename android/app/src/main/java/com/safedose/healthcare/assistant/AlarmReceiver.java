package com.safedose.healthcare.assistant;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;

public class AlarmReceiver extends BroadcastReceiver {

    public static final String ACTION_TRIGGER_REMINDER = "com.safedose.healthcare.assistant.ACTION_TRIGGER_REMINDER";
    public static final String ACTION_RESPONSE_TIMEOUT = "com.safedose.healthcare.assistant.ACTION_RESPONSE_TIMEOUT";
    public static final String ACTION_ALARM_DISMISSED = "com.safedose.healthcare.assistant.ACTION_ALARM_DISMISSED";

    public static final String ACTION_ALARM_ACCEPT = "com.safedose.healthcare.assistant.ACTION_ALARM_ACCEPT";
    public static final String ACTION_ALARM_SNOOZE = "com.safedose.healthcare.assistant.ACTION_ALARM_SNOOZE";

    public static final String CHANNEL_ID = "medicine_reminder_alarm_channel";
    private static final String CHANNEL_NAME = "Medicine Reminder Alarms";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) {
            return;
        }
        String action = intent.getAction();
        String reminderId = intent.getStringExtra(AlarmScheduler.EXTRA_REMINDER_ID);
        int stage = intent.getIntExtra(AlarmScheduler.EXTRA_STAGE, AlarmScheduler.STAGE_PRIMARY);
        if (reminderId == null || reminderId.trim().isEmpty()) {
            return;
        }

        if (ACTION_TRIGGER_REMINDER.equals(action)) {
            handleTrigger(context, reminderId, stage);
            return;
        }
        if (ACTION_RESPONSE_TIMEOUT.equals(action)) {
            handleTimeout(context, reminderId, stage);
            return;
        }
        if (ACTION_ALARM_DISMISSED.equals(action)) {
            FollowUpScheduler.handleUserResponse(context, reminderId, false);
        }
    }

    private void handleTrigger(Context context, String reminderId, int stage) {
        AlarmScheduler.ReminderPayload payload = AlarmScheduler.getReminder(context, reminderId);
        if (payload == null || payload.isResponded()) {
            return;
        }
        createAlarmChannel(context);
        showFullScreenNotification(context, payload, stage);
        FollowUpScheduler.scheduleResponseTimeout(context, reminderId, stage);
    }

    private void handleTimeout(Context context, String reminderId, int stage) {
        if (AlarmScheduler.isResponded(context, reminderId)) {
            return;
        }
        Intent closeIntent = new Intent(FullScreenAlarmActivity.ACTION_CLOSE_ALARM_UI);
        closeIntent.setPackage(context.getPackageName());
        closeIntent.putExtra(AlarmScheduler.EXTRA_REMINDER_ID, reminderId);
        context.sendBroadcast(closeIntent);
        FollowUpScheduler.handleNoResponse(context, reminderId, stage);
    }

    private void launchFullScreenAlarm(Context context, AlarmScheduler.ReminderPayload payload, int stage) {
        Intent intent = new Intent(context, FullScreenAlarmActivity.class);
        intent.putExtra(AlarmScheduler.EXTRA_REMINDER_ID, payload.getReminderId());
        intent.putExtra(AlarmScheduler.EXTRA_STAGE, stage);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        context.startActivity(intent);
    }

    private void showFullScreenNotification(Context context, AlarmScheduler.ReminderPayload payload, int stage) {
        NotificationManager notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (notificationManager == null) {
            return;
        }

        Intent fullScreenIntent = new Intent(context, FullScreenAlarmActivity.class);
        fullScreenIntent.putExtra(AlarmScheduler.EXTRA_REMINDER_ID, payload.getReminderId());
        fullScreenIntent.putExtra(AlarmScheduler.EXTRA_STAGE, stage);
        fullScreenIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent fullScreenPendingIntent = PendingIntent.getActivity(
                context,
                Math.abs((payload.getReminderId() + "_fullscreen").hashCode()),
                fullScreenIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent dismissIntent = new Intent(context, AlarmReceiver.class);
        dismissIntent.setAction(ACTION_ALARM_DISMISSED);
        dismissIntent.putExtra(AlarmScheduler.EXTRA_REMINDER_ID, payload.getReminderId());
        dismissIntent.putExtra(AlarmScheduler.EXTRA_STAGE, stage);
        PendingIntent dismissPendingIntent = PendingIntent.getBroadcast(
                context,
                Math.abs((payload.getReminderId() + "_dismiss").hashCode()),
                dismissIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (alarmUri == null) {
            alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        }

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("Medicine Reminder")
                .setContentText(payload.getMedicineName())
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setOngoing(true)
                .setAutoCancel(false)
                .setSound(alarmUri)
                .setFullScreenIntent(fullScreenPendingIntent, true)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Dismiss", dismissPendingIntent);

        notificationManager.notify(Math.abs(payload.getReminderId().hashCode()), builder.build());
    }

    private void createAlarmChannel(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) {
            return;
        }
        NotificationChannel existing = manager.getNotificationChannel(CHANNEL_ID);
        if (existing != null) {
            return;
        }
        Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (alarmUri == null) {
            alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        }
        AudioAttributes attributes = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
        NotificationChannel channel = new NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Alarm reminders for medicine doses");
        channel.enableVibration(true);
        channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        channel.setSound(alarmUri, attributes);
        manager.createNotificationChannel(channel);
    }
}
