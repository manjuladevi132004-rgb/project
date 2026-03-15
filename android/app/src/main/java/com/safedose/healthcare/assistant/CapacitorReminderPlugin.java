package com.safedose.healthcare.assistant;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@CapacitorPlugin(name = "CapacitorReminder")
public class CapacitorReminderPlugin extends Plugin {
    private static final Map<String, String> LANGUAGE_CODE_MAP = buildLanguageCodeMap();

    @PluginMethod
    public void scheduleReminder(PluginCall call) {
        String medicineName = call.getString("medicineName", "").trim();
        String imagePath = call.getString("imagePath", "");
        String dosage = call.getString("dosage", "");
        String voiceInstruction = call.getString("voiceInstruction", "");
        String translatedInstruction = call.getString("translatedInstruction", "");
        String translatedText = call.getString("translatedMessage", call.getString("translatedText", ""));
        long triggerTimeMillis = call.getLong("triggerTimeMillis", 0L);
        String rawLanguage = call.getString(
                "languageCode",
                call.getString("preferredLanguage", call.getString("language", "en"))
        );
        String languageCode = resolveLanguageCode(rawLanguage);
        String reminderId = call.getString("reminderId", UUID.randomUUID().toString());
        String caretakerFcmToken = call.getString("caretakerFcmToken", "");
        String fcmServerKey = call.getString("fcmServerKey", "");

        if (medicineName.isEmpty()) {
            call.reject("medicineName is required");
            return;
        }
        if (triggerTimeMillis <= 0L) {
            call.reject("triggerTimeMillis is required");
            return;
        }
        String finalText = TranslationHelper.resolveTranslatedText(
                getContext(),
                medicineName,
                translatedText,
                languageCode
        );

        AlarmScheduler.ReminderPayload payload = new AlarmScheduler.ReminderPayload();
        payload.setReminderId(reminderId);
        payload.setMedicineName(medicineName);
        payload.setImagePath(imagePath);
        payload.setDosage(dosage);
        payload.setVoiceInstruction(voiceInstruction);
        payload.setTranslatedInstruction(translatedInstruction);
        payload.setTranslatedMessage(finalText);
        payload.setLanguageCode(languageCode);
        payload.setTriggerTimeMillis(triggerTimeMillis);
        payload.setCaretakerFcmToken(caretakerFcmToken);
        payload.setFcmServerKey(fcmServerKey);

        AlarmScheduler.scheduleReminder(getContext(), payload);

        JSObject ret = new JSObject();
        ret.put("reminderId", reminderId);
        ret.put("scheduled", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelReminder(PluginCall call) {
        String reminderId = call.getString("reminderId", "");
        if (reminderId.trim().isEmpty()) {
            call.reject("reminderId is required");
            return;
        }
        AlarmScheduler.cancelReminder(getContext(), reminderId);
        call.resolve();
    }

    @PluginMethod
    public void cancelAllReminders(PluginCall call) {
        AlarmScheduler.cancelAllReminders(getContext());
        call.resolve();
    }

    private static Map<String, String> buildLanguageCodeMap() {
        Map<String, String> map = new HashMap<>();
        map.put("english", "en");
        map.put("en", "en");
        map.put("en-in", "en");
        map.put("tamil", "ta");
        map.put("ta", "ta");
        map.put("ta-in", "ta");
        map.put("hindi", "hi");
        map.put("hi", "hi");
        map.put("hi-in", "hi");
        map.put("telugu", "te");
        map.put("te", "te");
        map.put("te-in", "te");
        map.put("malayalam", "ml");
        map.put("ml", "ml");
        map.put("ml-in", "ml");
        map.put("kannada", "kn");
        map.put("kn", "kn");
        map.put("kn-in", "kn");
        map.put("bengali", "bn");
        map.put("bn", "bn");
        map.put("bn-in", "bn");
        map.put("marathi", "mr");
        map.put("mr", "mr");
        map.put("mr-in", "mr");
        return map;
    }

    private static String resolveLanguageCode(String selectedLanguage) {
        if (selectedLanguage == null || selectedLanguage.trim().isEmpty()) {
            return "en";
        }
        String normalized = selectedLanguage.trim().toLowerCase(Locale.US).replace('_', '-');
        String mapped = LANGUAGE_CODE_MAP.get(normalized);
        if (mapped != null) {
            return mapped;
        }
        int dash = normalized.indexOf('-');
        if (dash > 0) {
            String base = normalized.substring(0, dash);
            mapped = LANGUAGE_CODE_MAP.get(base);
            if (mapped != null) {
                return mapped;
            }
        }
        return "en";
    }
}
