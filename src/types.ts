
export type Shape = 'circle' | 'square' | 'oval' | 'capsule' | 'triangle' | 'heart' | 'other';
export type Color = 'white' | 'blue' | 'red' | 'green' | 'yellow' | 'orange' | 'pink' | 'purple' | 'brown';
export type Timing = 'before' | 'after';
export type Language = 'en' | 'ta' | 'hi' | 'te' | 'ml' | 'kn' | 'bn' | 'mr' | 'bilingual';
export type VisionLevel = 'normal' | 'low';
export type HearingLevel = 'normal' | 'low';

export type DeviceMode = 'caretaker' | 'elderly' | null;

export interface User {
  id: string;
  name: string;
  email: string;
  password?: string;
  role: 'caretaker';
}

export interface ElderlyProfile {
  id: string;
  caretakerId: string;
  name: string;
  age: number;
  gender: 'male' | 'female' | 'other';
  phoneNumber?: string;
  height?: number;
  weight?: number;
  photo?: string;
  language: Language;
  visionLevel: VisionLevel;
  hearingLevel: HearingLevel;
  pairingPin: string;
  pairedDeviceId?: string;
  accessibilityEnabled: boolean;
  isPlaceholder?: boolean;
}

export interface Medicine {
  id: string;
  elderlyId: string;
  caretakerId?: string;
  name: string;
  color: Color;
  shape: Shape;
  image?: string;
  prescriptionImage?: string;
  dosage: string;
  dosageTimes: string[];
  foodTiming: Timing;
  durationDays: number;
  totalQuantity: number;
  remainingQuantity: number;
  expiryDate: string;
  addedDate: string;
  voiceInstruction?: string;
  translatedInstruction?: string; // New field for auto-translated reminders
  language?: Language; // Preferred language for this specific medicine
}

export interface DoseLog {
  id: string;
  elderlyId: string;
  medicineId: string;
  doseDate: string; // YYYY-MM-DD
  scheduledTime: string; // HH:mm
  takenTime?: string;
  status: 'pending' | 'taken' | 'missed' | 'delayed';
  followUpsCount: number;
  lastReminderSentAt?: string;
}

export interface PairingRequest {
  deviceId: string;
  code: string;
  expiresAt: number;
}

export interface AppState {
  profiles: ElderlyProfile[];
  medicines: Medicine[];
  logs: DoseLog[];
  currentUser: User | null;
  pairedElderlyId: string | null;
  deviceMode: DeviceMode;
  isEmergency: boolean;
  thisDeviceId: string;
  pairingRequests: PairingRequest[];
  deviceMappings: Record<string, string>;
}
