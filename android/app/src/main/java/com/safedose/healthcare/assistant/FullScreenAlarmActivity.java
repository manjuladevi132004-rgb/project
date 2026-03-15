package com.safedose.healthcare.assistant;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import java.io.File;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Locale;

public class FullScreenAlarmActivity extends AppCompatActivity {
    public static final String ACTION_CLOSE_ALARM_UI = "com.safedose.healthcare.assistant.ACTION_CLOSE_ALARM_UI";

    private static final int REQUEST_RECORD_AUDIO = 1001;

    private TextToSpeech textToSpeech;
    private SpeechRecognizer speechRecognizer;
    private AlarmScheduler.ReminderPayload payload;
    private int stage;

    private final BroadcastReceiver closeReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null || !ACTION_CLOSE_ALARM_UI.equals(intent.getAction())) {
                return;
            }
            String reminderId = intent.getStringExtra(AlarmScheduler.EXTRA_REMINDER_ID);
            if (payload != null && payload.getReminderId().equals(reminderId)) {
                finishAlarmScreen();
            }
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prepareLockscreenBehavior();

        Intent intent = getIntent();
        String reminderId = intent.getStringExtra(AlarmScheduler.EXTRA_REMINDER_ID);
        stage = intent.getIntExtra(AlarmScheduler.EXTRA_STAGE, AlarmScheduler.STAGE_PRIMARY);
        if (reminderId == null || reminderId.trim().isEmpty()) {
            finish();
            return;
        }
        payload = AlarmScheduler.getReminder(this, reminderId);
        if (payload == null || payload.isResponded()) {
            finish();
            return;
        }

        setContentView(createContentView());
        initTextToSpeech();
    }

    @Override
    protected void onStart() {
        super.onStart();
        registerReceiver(closeReceiver, new IntentFilter(ACTION_CLOSE_ALARM_UI));
    }

    @Override
    protected void onStop() {
        super.onStop();
        try {
            unregisterReceiver(closeReceiver);
        } catch (IllegalArgumentException ignored) {}
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (speechRecognizer != null) {
            speechRecognizer.destroy();
            speechRecognizer = null;
        }
        if (textToSpeech != null) {
            textToSpeech.stop();
            textToSpeech.shutdown();
            textToSpeech = null;
        }
    }

    private void prepareLockscreenBehavior() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        }
        getWindow().addFlags(
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                        | WindowManager.LayoutParams.FLAG_ALLOW_LOCK_WHILE_SCREEN_ON
                        | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                        | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
                        | WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
        );
    }

    private View createContentView() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(48, 60, 48, 60);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackgroundColor(0xFFF7F8FA);

        ImageView imageView = new ImageView(this);
        LinearLayout.LayoutParams imageParams = new LinearLayout.LayoutParams(360, 360);
        imageParams.bottomMargin = 36;
        imageView.setLayoutParams(imageParams);
        imageView.setScaleType(ImageView.ScaleType.CENTER_CROP);
        bindMedicineImage(imageView, payload.getImagePath());
        root.addView(imageView);

        TextView title = new TextView(this);
        String displayMessage = payload.getTranslatedMessage();
        if (displayMessage == null || displayMessage.trim().isEmpty()) {
            displayMessage = payload.getMedicineName();
        }
        title.setText(displayMessage);
        title.setTextSize(28f);
        title.setTextColor(0xFF111111);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        titleParams.bottomMargin = 40;
        title.setLayoutParams(titleParams);
        root.addView(title);

        Button takenButton = new Button(this);
        takenButton.setText("TAKEN");
        takenButton.setAllCaps(true);
        takenButton.setTextSize(18f);
        takenButton.setOnClickListener(v -> handleResponse(true));
        LinearLayout.LayoutParams takenParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        takenParams.bottomMargin = 24;
        takenButton.setLayoutParams(takenParams);
        root.addView(takenButton);

        Button notTakenButton = new Button(this);
        notTakenButton.setText("NOT TAKEN");
        notTakenButton.setAllCaps(true);
        notTakenButton.setTextSize(18f);
        notTakenButton.setOnClickListener(v -> handleResponse(false));
        LinearLayout.LayoutParams notTakenParams = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
        );
        notTakenParams.bottomMargin = 36;
        notTakenButton.setLayoutParams(notTakenParams);
        root.addView(notTakenButton);

        ImageButton micButton = new ImageButton(this);
        micButton.setImageResource(android.R.drawable.ic_btn_speak_now);
        micButton.setBackgroundColor(0x00000000);
        micButton.setContentDescription("Voice response");
        micButton.setOnClickListener(v -> startVoiceRecognition());
        root.addView(micButton);

        return root;
    }

    private void bindMedicineImage(ImageView imageView, String imagePath) {
        if (imagePath == null || imagePath.trim().isEmpty()) {
            imageView.setImageResource(android.R.drawable.ic_menu_report_image);
            return;
        }
        try {
            if (imagePath.startsWith("content://")) {
                Uri uri = Uri.parse(imagePath);
                try (InputStream in = getContentResolver().openInputStream(uri)) {
                    if (in != null) {
                        Bitmap bitmap = BitmapFactory.decodeStream(in);
                        imageView.setImageBitmap(bitmap);
                        return;
                    }
                }
            } else if (imagePath.startsWith("file://")) {
                imageView.setImageURI(Uri.parse(imagePath));
                return;
            } else {
                File file = new File(imagePath);
                if (file.exists()) {
                    Bitmap bitmap = BitmapFactory.decodeFile(file.getAbsolutePath());
                    if (bitmap != null) {
                        imageView.setImageBitmap(bitmap);
                        return;
                    }
                }
            }
        } catch (Exception ignored) {}
        imageView.setImageResource(android.R.drawable.ic_menu_report_image);
    }

    private void initTextToSpeech() {
        textToSpeech = new TextToSpeech(this, status -> {
            if (status != TextToSpeech.SUCCESS) {
                return;
            }
            Locale locale = TranslationHelper.localeForLanguage(payload.getPreferredLanguage());
            int availability = textToSpeech.isLanguageAvailable(locale);
            if (availability == TextToSpeech.LANG_MISSING_DATA || availability == TextToSpeech.LANG_NOT_SUPPORTED) {
                Toast.makeText(this, "TTS language data missing", Toast.LENGTH_SHORT).show();
                return;
            }
            textToSpeech.setLanguage(locale);
            textToSpeech.setSpeechRate(0.9f);
            String speakText = payload.getTranslatedMessage();
            if (speakText == null || speakText.trim().isEmpty()) {
                speakText = payload.getMedicineName();
            }
            textToSpeech.speak(speakText, TextToSpeech.QUEUE_FLUSH, null, payload.getReminderId());
        });
    }

    private void startVoiceRecognition() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            Toast.makeText(this, "Speech recognition not available", Toast.LENGTH_SHORT).show();
            return;
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_RECORD_AUDIO);
            return;
        }
        if (speechRecognizer == null) {
            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
            speechRecognizer.setRecognitionListener(new RecognitionListener() {
                @Override
                public void onReadyForSpeech(Bundle params) {}

                @Override
                public void onBeginningOfSpeech() {}

                @Override
                public void onRmsChanged(float rmsdB) {}

                @Override
                public void onBufferReceived(byte[] buffer) {}

                @Override
                public void onEndOfSpeech() {}

                @Override
                public void onError(int error) {}

                @Override
                public void onResults(Bundle results) {
                    ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (matches == null || matches.isEmpty()) {
                        return;
                    }
                    for (String phrase : matches) {
                        if (phrase == null) {
                            continue;
                        }
                        String normalized = phrase.toLowerCase(Locale.US);
                        if (normalized.contains("not taken")) {
                            handleResponse(false);
                            return;
                        }
                        if (normalized.contains("taken")) {
                            handleResponse(true);
                            return;
                        }
                    }
                }

                @Override
                public void onPartialResults(Bundle partialResults) {}

                @Override
                public void onEvent(int eventType, Bundle params) {}
            });
        }
        Intent recognizerIntent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        recognizerIntent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        recognizerIntent.putExtra(
                RecognizerIntent.EXTRA_LANGUAGE,
                TranslationHelper.localeForLanguage(payload.getPreferredLanguage()).toLanguageTag()
        );
        recognizerIntent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);
        speechRecognizer.startListening(recognizerIntent);
    }

    private void handleResponse(boolean taken) {
        if (payload == null) {
            finishAlarmScreen();
            return;
        }
        FollowUpScheduler.handleUserResponse(this, payload.getReminderId(), taken);
        AlarmScheduler.removeReminder(this, payload.getReminderId());
        finishAlarmScreen();
    }

    private void finishAlarmScreen() {
        if (textToSpeech != null) {
            textToSpeech.stop();
        }
        if (speechRecognizer != null) {
            speechRecognizer.cancel();
        }
        finish();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_RECORD_AUDIO && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            startVoiceRecognition();
        }
    }
}
