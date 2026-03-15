package com.safedose.healthcare.assistant;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.speech.tts.TextToSpeech;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

import java.util.Locale;

public class AlarmForegroundService extends Service {
    private static final String ACTION_ALARM_ACCEPT =
        "com.safedose.healthcare.assistant.ACTION_ALARM_ACCEPT";

private static final String ACTION_ALARM_SNOOZE =
        "com.safedose.healthcare.assistant.ACTION_ALARM_SNOOZE";
    public static final String ACTION_START_ALARM = "com.safedose.healthcare.assistant.ACTION_START_ALARM";

    public static final String CHANNEL_ID = "medicine_reminder_alarm_channel";
    private static final String CHANNEL_NAME = "Medicine Reminder Alarms";

    private TextToSpeech textToSpeech;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || !ACTION_START_ALARM.equals(intent.getAction())) {
            stopSelfResult(startId);
            return START_NOT_STICKY;
        }

        String reminderId = intent.getStringExtra(AlarmScheduler.EXTRA_REMINDER_ID);
        int stage = intent.getIntExtra(AlarmScheduler.EXTRA_STAGE, AlarmScheduler.STAGE_PRIMARY);
        if (reminderId == null || reminderId.trim().isEmpty()) {
            stopSelfResult(startId);
            return START_NOT_STICKY;
        }

        AlarmScheduler.ReminderPayload payload = AlarmScheduler.getReminder(this, reminderId);
        if (payload == null || payload.isResponded()) {
            stopSelfResult(startId);
            return START_NOT_STICKY;
        }

        createAlarmChannel();
        startForeground(notificationIdFor(reminderId), buildNotification(payload, stage));
        speakReminder(payload);
        FollowUpScheduler.scheduleResponseTimeout(this, reminderId, stage);
        return START_NOT_STICKY;
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        if (textToSpeech != null) {
            textToSpeech.stop();
            textToSpeech.shutdown();
            textToSpeech = null;
        }
        super.onDestroy();
    }

    private Notification buildNotification(AlarmScheduler.ReminderPayload payload, int stage) {
        Intent fullScreenIntent = new Intent(this, FullScreenAlarmActivity.class);
        fullScreenIntent.putExtra(AlarmScheduler.EXTRA_REMINDER_ID, payload.getReminderId());
        fullScreenIntent.putExtra(AlarmScheduler.EXTRA_STAGE, stage);
        fullScreenIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);

        PendingIntent fullScreenPendingIntent = PendingIntent.getActivity(
                this,
                0,
                fullScreenIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent dismissIntent = new Intent(this, AlarmReceiver.class);
        dismissIntent.setAction("com.safedose.healthcare.assistant.ACTION_ALARM_DISMISSED");
        dismissIntent.putExtra(AlarmScheduler.EXTRA_REMINDER_ID, payload.getReminderId());
        dismissIntent.putExtra(AlarmScheduler.EXTRA_STAGE, stage);

        PendingIntent dismissPendingIntent = PendingIntent.getBroadcast(
                this,
                Math.abs((payload.getReminderId() + "_dismiss").hashCode()),
                dismissIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent acceptIntent = new Intent(this, AlarmReceiver.class);
       acceptIntent.setAction("com.safedose.healthcare.assistant.ACTION_ALARM_ACCEPT");
        acceptIntent.putExtra(AlarmScheduler.EXTRA_REMINDER_ID, payload.getReminderId());
        acceptIntent.putExtra(AlarmScheduler.EXTRA_STAGE, stage);
        PendingIntent acceptPendingIntent = PendingIntent.getBroadcast(
                this,
                Math.abs((payload.getReminderId() + "_accept").hashCode()),
                acceptIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent snoozeIntent = new Intent(this, AlarmReceiver.class);
       snoozeIntent.setAction("com.safedose.healthcare.assistant.ACTION_ALARM_SNOOZE");
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_REMINDER_ID, payload.getReminderId());
        snoozeIntent.putExtra(AlarmScheduler.EXTRA_STAGE, stage);
        PendingIntent snoozePendingIntent = PendingIntent.getBroadcast(
                this,
                Math.abs((payload.getReminderId() + "_snooze").hashCode()),
                snoozeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String message = resolveSpeechText(payload);
        String dosage = payload.getDosage() == null ? "" : payload.getDosage().trim();
        String contentText = dosage.isEmpty() ? message : message + " (" + dosage + ")";

        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("Medicine Reminder")
                .setContentText(contentText)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOngoing(true)
                .setAutoCancel(false)
                .setOnlyAlertOnce(true)
                .setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
                .setFullScreenIntent(fullScreenPendingIntent, true)
                .setContentIntent(fullScreenPendingIntent)
                .addAction(android.R.drawable.checkbox_on_background, "Accept", acceptPendingIntent)
                .addAction(android.R.drawable.ic_lock_idle_alarm, "Snooze", snoozePendingIntent)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Dismiss", dismissPendingIntent)
                .build();
    }

    private void createAlarmChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (manager == null) {
            return;
        }
        NotificationChannel existing = manager.getNotificationChannel(CHANNEL_ID);
        if (existing != null) {
            manager.deleteNotificationChannel(CHANNEL_ID);
        }
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                CHANNEL_NAME,
                NotificationManager.IMPORTANCE_HIGH
        );
        Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        AudioAttributes audioAttributes = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
        channel.setDescription("Alarm reminders for medicine doses");
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        channel.enableVibration(true);
        channel.enableLights(true);
        channel.setSound(alarmUri, audioAttributes);
        manager.createNotificationChannel(channel);
    }

    private void speakReminder(AlarmScheduler.ReminderPayload payload) {
        textToSpeech = new TextToSpeech(getApplicationContext(), status -> {
            if (status != TextToSpeech.SUCCESS || textToSpeech == null) {
                return;
            }
            Locale locale = TranslationHelper.localeForLanguage(payload.getLanguageCode());
            int available = textToSpeech.isLanguageAvailable(locale);
            if (available != TextToSpeech.LANG_MISSING_DATA && available != TextToSpeech.LANG_NOT_SUPPORTED) {
                textToSpeech.setLanguage(locale);
            }
            textToSpeech.setSpeechRate(0.9f);
            String message = resolveSpeechText(payload);
            textToSpeech.speak(message, TextToSpeech.QUEUE_FLUSH, null, payload.getReminderId());
        });
    }

    private String resolveSpeechText(AlarmScheduler.ReminderPayload payload) {
        String translated = payload.getTranslatedInstruction();
        if (translated != null && !translated.trim().isEmpty()) {
            return translated;
        }
        String voiceInstruction = payload.getVoiceInstruction();
        if (voiceInstruction != null && !voiceInstruction.trim().isEmpty()) {
            return voiceInstruction;
        }
        String translatedMessage = payload.getTranslatedMessage();
        if (translatedMessage != null && !translatedMessage.trim().isEmpty()) {
            return translatedMessage;
        }
        return payload.getMedicineName();
    }

    private int notificationIdFor(String reminderId) {
        return Math.abs(reminderId.hashCode());
    }
}
