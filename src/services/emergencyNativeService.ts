import { Capacitor, registerPlugin } from "@capacitor/core";

type EmergencyMonitorPlugin = {
  configure(options: {
    userId: string;
    caretakerId: string;
    message?: string;
  }): Promise<void>;
  startMonitoring(): Promise<void>;
  stopMonitoring(): Promise<void>;
};

const EmergencyMonitor = registerPlugin<EmergencyMonitorPlugin>("EmergencyMonitor");

function isAndroidNative(): boolean {
  return Capacitor.getPlatform() === "android";
}

export async function configureNativeEmergencyMonitoring(options: {
  userId: string;
  caretakerId: string;
  message?: string;
}): Promise<void> {
  if (!isAndroidNative()) return;
  await EmergencyMonitor.configure(options);
}

export async function startNativeEmergencyMonitoring(): Promise<void> {
  if (!isAndroidNative()) return;
  await EmergencyMonitor.startMonitoring();
}

export async function stopNativeEmergencyMonitoring(): Promise<void> {
  if (!isAndroidNative()) return;
  await EmergencyMonitor.stopMonitoring();
}
