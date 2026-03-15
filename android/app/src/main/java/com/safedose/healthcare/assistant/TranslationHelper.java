package com.safedose.healthcare.assistant;

import android.content.Context;

import java.util.Locale;

public final class TranslationHelper {
    private TranslationHelper() {}

    public static String resolveTranslatedText(Context context, String englishText, String translatedText, String preferredLanguage) {
        if (translatedText != null && !translatedText.trim().isEmpty()) {
            cacheTranslatedText(context, englishText, preferredLanguage, translatedText);
            return translatedText;
        }
        String cached = getCachedTranslatedText(context, englishText, preferredLanguage);
        if (cached != null && !cached.trim().isEmpty()) {
            return cached;
        }
        return englishText == null ? "" : englishText;
    }

    public static Locale localeForLanguage(String languageCode) {
        if (languageCode == null || languageCode.trim().isEmpty()) {
            return new Locale("en");
        }
        String normalized = languageCode.trim();
        int dashIndex = normalized.indexOf('-');
        if (dashIndex > 0) {
            normalized = normalized.substring(0, dashIndex);
        }
        int underscoreIndex = normalized.indexOf('_');
        if (underscoreIndex > 0) {
            normalized = normalized.substring(0, underscoreIndex);
        }
        return new Locale(normalized);
    }

    private static void cacheTranslatedText(Context context, String englishText, String languageCode, String translatedText) {
        if (englishText == null || englishText.trim().isEmpty() || languageCode == null || languageCode.trim().isEmpty()) {
            return;
        }
        String key = buildKey(englishText, languageCode);
        context.getSharedPreferences("translation_cache", Context.MODE_PRIVATE)
                .edit()
                .putString(key, translatedText)
                .apply();
    }

    private static String getCachedTranslatedText(Context context, String englishText, String languageCode) {
        if (englishText == null || englishText.trim().isEmpty() || languageCode == null || languageCode.trim().isEmpty()) {
            return "";
        }
        String key = buildKey(englishText, languageCode);
        return context.getSharedPreferences("translation_cache", Context.MODE_PRIVATE).getString(key, "");
    }

    private static String buildKey(String englishText, String languageCode) {
        return languageCode + "_" + englishText.trim().toLowerCase(Locale.US).hashCode();
    }
}
