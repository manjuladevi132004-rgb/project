import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

async function requestNotificationPermission(): Promise<void> {
  try {
    const current = await LocalNotifications.checkPermissions();
    if (current.display !== "granted") {
      await LocalNotifications.requestPermissions();
    }
  } catch (err) {
    console.warn("Notification permission request failed:", err);
  }
}

async function requestMicrophonePermission(): Promise<void> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    !navigator.mediaDevices.getUserMedia
  ) {
    return;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach(track => track.stop());
  } catch (err) {
    console.warn("Microphone permission request failed:", err);
  }
}

export async function initializeAppPermissions(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  await requestNotificationPermission();
  await requestMicrophonePermission();
}
