import {
  clearEmergencyPairingRequest,
  generatePin,
  linkElderlyToDevice,
  listenForEmergencyPairingRequests,
  markPinAsPaired,
  requestEmergencyViaPairing,
  syncPairedPayloadForElderly,
  validatePin
} from "../services/pinService";
import {
  configureNativeEmergencyMonitoring,
  startNativeEmergencyMonitoring,
  stopNativeEmergencyMonitoring
} from "../services/emergencyNativeService";
import { LocalNotifications } from "@capacitor/local-notifications";
import { doc, setDoc, deleteDoc, updateDoc, getDoc } from "firebase/firestore";
import { addDoc, serverTimestamp } from "firebase/firestore";
import { collection, query, where, onSnapshot, getDocs } from "firebase/firestore";
import { db } from "../firebase";
import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { Medicine, DoseLog, AppState, User, ElderlyProfile, DeviceMode, PairingRequest } from '../types';
import { Preferences } from "@capacitor/preferences";

interface SafeDoseContextType extends AppState {
  login: (email: string, password: string) => boolean;
  signUp: (name: string, email: string, password: string) => void;
  logout: () => void;
  setDeviceMode: (mode: DeviceMode) => void;
  setPairedElderlyId: (elderlyId: string | null) => void;
  unpairDevice: () => void;
  createProfile: (profile: Omit<ElderlyProfile, 'id' | 'caretakerId' | 'pairingPin'>) => void;
  deleteProfile: (id: string) => void;
  addMedicine: (med: Medicine) => void;
  updateMedicine: (med: Medicine) => void;
  deleteMedicine: (id: string) => void;
  refillMedicine: (id: string, newQuantity: number, restockDate: string, newExpiry: string) => void;
  logDose: (medId: string, status: 'taken' | 'missed' | 'pending' | 'delayed') => void;
  triggerEmergency: () => void;
  cancelEmergency: () => void;
  requestPairingCode: () => Promise<string>;
  submitPairingCode: (profileId: string, code: string) => Promise<string | null>;
  getAdherenceStats: (profileId: string, days?: number) => { taken: number; missed: number; total: number; percentage: number };
}

const SafeDoseContext = createContext<SafeDoseContextType | undefined>(undefined);

const VERSION = 'v20_stable';

export const SafeDoseProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const sentMissedAlertIdsRef = useRef<Set<string>>(new Set());
  const processedEmergencyRequestIdsRef = useRef<Set<string>>(new Set());
  const lastApprovalSignatureRef = useRef<Record<string, string>>({});
  const [state, setState] = useState<AppState>(() => {
    const saved = localStorage.getItem(`safedose_${VERSION}_state`);
    const fallback: AppState = {
      profiles: [],
      medicines: [],
      logs: [],
      currentUser: null,
      pairedElderlyId: null,
      deviceMode: null,
      isEmergency: false,
      thisDeviceId: "",
      pairingRequests: [],
      deviceMappings: {}
    };
    let initial: AppState = fallback;
    if (saved) {
      try {
        initial = { ...fallback, ...JSON.parse(saved) };
      } catch {
        initial = fallback;
      }
    }
    if (!initial.thisDeviceId) initial.thisDeviceId = crypto.randomUUID();
    return initial;
  });

  const getDeviceId = async (): Promise<string> => {
  const { value } = await Preferences.get({ key: "deviceId" });

  if (value) return value;

  const newId = crypto.randomUUID();
  await Preferences.set({ key: "deviceId", value: newId });
  return newId;
};

  useEffect(() => {
  const remoteMapping = state.deviceMappings[state.thisDeviceId];

  // ✅ ONLY ELDERLY DEVICE SHOULD AUTO-SWITCH
  if (
    state.deviceMode === 'elderly' &&
    remoteMapping &&
    state.pairedElderlyId !== remoteMapping
  ) {
    setState(p => ({
      ...p,
      pairedElderlyId: remoteMapping
    }));
  }
}, [state.deviceMappings]);
  
  // 🔥 ELDERLY DEVICE: LISTEN FOR FIREBASE PAIRING CONFIRMATION VIA PAIRING PINS
  useEffect(() => {
    if (state.deviceMode !== "elderly") return;

    const q1 = query(
      collection(db, "pairingPins"),
      where("deviceId", "==", state.thisDeviceId),
      where("paired", "==", true)
    );
    const q2 = query(
      collection(db, "pairingpins"),
      where("deviceId", "==", state.thisDeviceId),
      where("paired", "==", true)
    );

    const unsubscribe1 = onSnapshot(q1, (snapshot) => {
      if (!snapshot.empty) {
        const doc = snapshot.docs[0];
        const data = doc.data() as any;
        const elderlyId = data.pairedElderlyId;
        if (elderlyId && !state.pairedElderlyId) {
          console.log("Pairing detected via pairingPins, elderlyId:", elderlyId);
          setState(prev => ({ ...prev, pairedElderlyId: elderlyId }));
          Preferences.set({ key: "elderlyId", value: elderlyId }).catch((err) => {
            console.error("Failed to store elderlyId in preferences", err);
          });
        }
      }
    });

    const unsubscribe2 = onSnapshot(q2, (snapshot) => {
      if (!snapshot.empty) {
        const doc = snapshot.docs[0];
        const data = doc.data() as any;
        const elderlyId = data.pairedElderlyId;
        if (elderlyId && !state.pairedElderlyId) {
          console.log("Pairing detected via pairingpins, elderlyId:", elderlyId);
          setState(prev => ({ ...prev, pairedElderlyId: elderlyId }));
          Preferences.set({ key: "elderlyId", value: elderlyId }).catch((err) => {
            console.error("Failed to store elderlyId in preferences", err);
          });
        }
      }
    });

    return () => {
      unsubscribe1();
      unsubscribe2();
    };
  }, [state.deviceMode, state.thisDeviceId, state.pairedElderlyId]);

  // Android native foreground service for shake-based emergency trigger.
  useEffect(() => {
    let cancelled = false;

    const syncNativeEmergencyMonitoring = async () => {
      try {
        if (state.deviceMode !== "elderly" || !state.pairedElderlyId) {
          await stopNativeEmergencyMonitoring();
          return;
        }

        const pairedProfile = state.profiles.find((p) => p.id === state.pairedElderlyId);
        const caretakerId = pairedProfile?.caretakerId || "";
        if (!caretakerId) return;

        await configureNativeEmergencyMonitoring({
          userId: state.pairedElderlyId,
          caretakerId,
          message: "Emergency help needed"
        });
        if (!cancelled) {
          await startNativeEmergencyMonitoring();
        }
      } catch (err) {
        console.error("Failed to sync native emergency monitoring", err);
      }
    };

    syncNativeEmergencyMonitoring();
    return () => {
      cancelled = true;
    };
  }, [state.deviceMode, state.pairedElderlyId, state.profiles]);

  useEffect(() => {
  if (!state.pairedElderlyId) return;

  const q = query(
    collection(db, "medicines"),
    where("elderlyId", "==", state.pairedElderlyId)
  );

  const unsub = onSnapshot(q, snap => {
    // guard against weird undefined snapshots
    const meds = (snap.docs || []).map(d => ({ id: d.id, ...d.data() }));
    setState(p => {
      // Do not clobber fallback meds on elderly device with empty snapshots.
      if (
        p.deviceMode === "elderly" &&
        meds.length === 0 &&
        p.medicines.some(m => m.elderlyId === state.pairedElderlyId)
      ) {
        return p;
      }
      const preservedMedicines = p.medicines.filter(m => m.elderlyId !== state.pairedElderlyId);
      return { ...p, medicines: [...preservedMedicines, ...(meds as any)] };
    });
  });

  return () => unsub();
}, [state.pairedElderlyId]);

  // Adherence Engine with Escalation (5 & 10 min)
  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date();
      const dateStr = now.toLocaleDateString('sv-SE'); // Use local date to avoid UTC offset issues
      const hours = String(now.getHours()).padStart(2, '0');
      const minutes = String(now.getMinutes()).padStart(2, '0');
      const timeStr = `${hours}:${minutes}`;
      
      setState(prev => {
        let newLogs = [...prev.logs];
        let stateChanged = false;
        const medicinesForScheduling =
          prev.deviceMode === "elderly" && prev.pairedElderlyId
            ? prev.medicines.filter(med => med.elderlyId === prev.pairedElderlyId)
            : prev.medicines;

        medicinesForScheduling.forEach(med => {
          if (!med) return;
          if (!med?.id) return;
          if (!med?.elderlyId) return;
          if (!med.dosageTimes || med.dosageTimes.length === 0) return;
          (med.dosageTimes || []).forEach(time => {
            if (!time) return;
            if (typeof time !== "string") return;
            if (!time.includes(":")) return;
            const logId = `${med.id}_${dateStr}_${time}`;
            const alreadyExists = newLogs.some(l => l.id === logId);
            
            if (!alreadyExists && time <= timeStr) {
              newLogs.push({
                id: logId,
                elderlyId: med.elderlyId,
                medicineId: med.id,
                doseDate: dateStr,
                scheduledTime: time,
                status: 'pending',
                followUpsCount: 0,
                lastReminderSentAt: now.toISOString()
              });
              stateChanged = true;
            }
          });
        });

        newLogs = newLogs.map(log => {
          if (log.status !== 'pending' && log.status !== 'delayed') return log;
          
          const logTime = new Date(`${log.doseDate}T${log.scheduledTime}`);
          const diffMins = Math.floor((now.getTime() - logTime.getTime()) / 60000);

          // 15 mins passed -> Missed
          if (diffMins >= 15 && log.status !== 'missed') {
            stateChanged = true;
            return { ...log, status: 'missed', followUpsCount: 3 };
          }
          
          // 10 mins passed -> Escalation 2
          if (diffMins >= 10 && log.followUpsCount < 2) {
            stateChanged = true;
            return { ...log, status: 'delayed', followUpsCount: 2, lastReminderSentAt: now.toISOString() };
          }

          // 5 mins passed -> Escalation 1
          if (diffMins >= 5 && log.followUpsCount < 1) {
            stateChanged = true;
            return { ...log, status: 'delayed', followUpsCount: 1, lastReminderSentAt: now.toISOString() };
          }

          return log;
        });

        return stateChanged ? { ...prev, logs: newLogs } : prev;
      });
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const sendMissedAlerts = async () => {
      const missed = state.logs.filter(l => l.status === "missed");
      for (const log of missed) {
        if (sentMissedAlertIdsRef.current.has(log.id)) continue;
        sentMissedAlertIdsRef.current.add(log.id);
        try {
          await addDoc(collection(db, "alerts"), {
            elderlyId: log.elderlyId,
            type: "missed_dose",
            medicineId: log.medicineId,
            scheduledTime: log.scheduledTime,
            doseDate: log.doseDate,
            createdAt: serverTimestamp(),
            status: "active",
            read: false
          });
        } catch (err) {
          console.error("Failed to write missed_dose alert directly", err);
          await requestEmergencyViaPairing(state.thisDeviceId, log.elderlyId);
        }
      }
    };

    sendMissedAlerts().catch(err => console.error("Missed alert flow failed", err));
  }, [state.logs, state.thisDeviceId]);

  const getAdherenceStats = (profileId: string, days: number = 7) => {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);
    const profileLogs = state.logs.filter(l => l.elderlyId === profileId && new Date(l.doseDate) >= cutoffDate && l.status !== 'pending');
    const taken = profileLogs.filter(l => l.status === 'taken').length;
    const total = profileLogs.length;
    const percentage = total === 0 ? 100 : Math.round((taken / total) * 100);
    return { taken, missed: total - taken, total, percentage };
  };

  const login = (email: string, password: string) => {
    const users = JSON.parse(localStorage.getItem('sd_users_db') || '[]');
    const user = users.find((u: User) => u.email.toLowerCase() === email.toLowerCase());
    if (user && user.password === password) { 
      const sessionUser = { ...user };
      delete sessionUser.password;
      setState(p => ({ ...p, currentUser: sessionUser }));
      return true;
    }
    return false;
  };

  const signUp = (name: string, email: string, password: string) => {
    const newUser: User = { id: crypto.randomUUID(), name, email: email.toLowerCase(), password, role: 'caretaker' };
    const users = JSON.parse(localStorage.getItem('sd_users_db') || '[]');
    if (users.some((u: User) => u.email === email.toLowerCase())) throw new Error("User already exists.");
    users.push(newUser);
    localStorage.setItem('sd_users_db', JSON.stringify(users));
    const sessionUser = { ...newUser };
    delete sessionUser.password;
    setState(p => ({ ...p, currentUser: sessionUser }));
  };

  const setDeviceMode = (mode: DeviceMode) => setState(p => ({ ...p, deviceMode: mode }));
  const setPairedElderlyId = (elderlyId: string | null) => {
    if (elderlyId) {
      Preferences.set({ key: "elderlyId", value: elderlyId }).catch((err) => {
        console.error("Failed to store elderly id in preferences", err);
      });
    } else {
      Preferences.remove({ key: "elderlyId" }).catch((err) => {
        console.error("Failed to clear elderly id in preferences", err);
      });
    }
    setState(prev => ({ ...prev, pairedElderlyId: elderlyId }));
  };
  const unpairDevice = () => setState(p => {
    const newMappings = { ...p.deviceMappings };
    delete newMappings[p.thisDeviceId];
    Preferences.remove({ key: "elderlyId" }).catch((err) => {
      console.error("Failed to clear elderlyId while unpairing", err);
    });
    return { ...p, pairedElderlyId: null, deviceMode: null, deviceMappings: newMappings };
  });
  const logout = () => setState(p => ({ ...p, currentUser: null }));

  const createProfile = (profileData: any) => {
    // caretaker can still create placeholder profiles before a device has been paired.
    // the document id is arbitrary until pairing occurs; the profile will be migrated later.
    if (!state.currentUser) return;
    const newProfile: ElderlyProfile = {
      ...profileData,
      id: `ELD-${Math.floor(1000 + Math.random() * 9000)}`,
      caretakerId: state.currentUser.id,
      pairingPin: Math.floor(1000 + Math.random() * 9000).toString(),
    };
    setDoc(doc(db, "elderlies", newProfile.id), {
      ...newProfile,
      pairedDeviceId: null,
      isPlaceholder: true,
      createdAt: serverTimestamp()
    }).catch((err) => {
      console.error("Failed to create elderly profile in Firestore", err);
    });
    setState(p => ({ ...p, profiles: [...p.profiles, newProfile] }));
  };

  const deleteProfile = (id: string) => {
    deleteDoc(doc(db, "elderlies", id)).catch((err) => {
      console.error("Failed to delete elderly profile in Firestore", err);
    });
    setState(p => ({
      ...p,
      profiles: p.profiles.filter(pr => pr.id !== id),
      medicines: p.medicines.filter(m => m.elderlyId !== id),
      logs: p.logs.filter(l => l.elderlyId !== id),
      deviceMappings: Object.fromEntries(Object.entries(p.deviceMappings).filter(([_, pid]) => pid !== id))
    }));
  };

  const sanitizeFirestorePayload = <T extends Record<string, any>>(data: T): T => {
    const clean: any = {}

    Object.entries(data).forEach(([key,value])=>{
      if(value !== undefined && value !== null){
        clean[key] = value
      }
    })

    return clean as T
  };

  const toPairingMedicineSnapshot = (m: any) => sanitizeFirestorePayload({
    id: m.id,
    elderlyId: m.elderlyId,
    name: m.name,
    color: m.color,
    shape: m.shape,
    // Keep pairing payload small; large base64 images can break updates.
    ...(typeof m.image === "string" && m.image.length < 120000 ? { image: m.image } : {}),
    dosage: m.dosage,
    dosageTimes: m.dosageTimes,
    foodTiming: m.foodTiming,
    durationDays: m.durationDays,
    totalQuantity: m.totalQuantity,
    remainingQuantity: m.remainingQuantity,
    expiryDate: m.expiryDate,
    addedDate: m.addedDate,
    voiceInstruction: m.voiceInstruction,
    translatedInstruction: m.translatedInstruction,
    language: m.language
  });

  const addMedicine = async (med: Medicine) => {

  try {

    const finalElderlyId = med.elderlyId || state.pairedElderlyId;

    if (!finalElderlyId) {
      console.error("Cannot save medicine: elderlyId missing");
      alert("No elderly profile selected.");
      return;
    }

    const medicineId = med.id || crypto.randomUUID();

    const payload = sanitizeFirestorePayload({
      ...med,
      id: medicineId,
      elderlyId: finalElderlyId,
      caretakerId: state.currentUser?.id || null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    await setDoc(doc(db, "medicines", medicineId), payload);

    setState(p => ({
      ...p,
      medicines: [...p.medicines, { ...med, id: medicineId, elderlyId: finalElderlyId }]
    }));

    console.log("Medicine saved successfully");

  } catch (err: any) {

    console.error("Failed to add medicine in Firestore", err);

    alert(
      "Unable to save medicine.\n\nError:\n" +
      (err?.message || JSON.stringify(err))
    );

  }

};

  const updateMedicine = (med: Medicine) => {
    const payload = sanitizeFirestorePayload({
      ...med,
      caretakerId: state.currentUser?.id || null,
      updatedAt: serverTimestamp()
    });

    try {
      setDoc(doc(db, "medicines", med.id), payload).catch((err) => {
        console.error("Failed to update medicine in Firestore", err);
      });
    } catch (err) {
      console.error("Failed to update medicine in Firestore", err);
    }

    setState(p => ({ ...p, medicines: p.medicines.map(m => m.id === med.id ? med : m) }));
  };

  const deleteMedicine = (id: string) => {
    deleteDoc(doc(db, "medicines", id)).catch((err) => {
      console.error("Failed to delete medicine in Firestore", err);
    });
    setState(p => ({ ...p, medicines: p.medicines.filter(m => m.id !== id) }));
  };
  
  const refillMedicine = (id: string, newQty: number, date: string, exp: string) => {
    setState(p => ({
      ...p,
      medicines: p.medicines.map(m => m.id === id ? { ...m, remainingQuantity: newQty, totalQuantity: newQty, expiryDate: exp, addedDate: date } : m)
    }));
  };

  const logDose = (medId: string, status: 'taken' | 'missed' | 'pending' | 'delayed') => {
    setState(p => {
      const updatedMedicines = p.medicines.map(m => {
        if (m.id === medId && status === 'taken') return { ...m, remainingQuantity: Math.max(0, m.remainingQuantity - 1) };
        return m;
      });
      const updatedLogs = p.logs.map(l => {
        const isEligible = l.medicineId === medId && (l.status === 'pending' || l.status === 'delayed' || l.status === 'missed');
        if (isEligible) {
          return { ...l, status, takenTime: status === 'taken' ? new Date().toISOString() : undefined };
        }
        return l;
      });
      return { ...p, medicines: updatedMedicines, logs: updatedLogs };
    });
  };

  const triggerEmergency = async () => {
    setState(p => ({ ...p, isEmergency: true }));

    if (!state.pairedElderlyId) {
      console.log("No paired caretaker found");
      return;
    }

    try {
      await requestEmergencyViaPairing(state.thisDeviceId, state.pairedElderlyId);
    } catch (err) {
      console.error("Failed to trigger emergency alert", err);
    }
  };
  const cancelEmergency = () => setState(p => ({ ...p, isEmergency: false }));

 const requestPairingCode = async (): Promise<string> => {
  try {
    const deviceId = state.thisDeviceId || await getDeviceId();
    if (!deviceId) return "ERROR";

    if (state.thisDeviceId !== deviceId) {
      setState(prev => ({ ...prev, thisDeviceId: deviceId }));
    }

    let pin = await generatePin(deviceId); // saves PIN to Firebase
    if (pin === "ERROR") {
      // Retry once for transient Firestore/network failures.
      pin = await generatePin(deviceId);
    }
    return pin;
  } catch (err) {
    console.error('Failed to generate pairing PIN', err);
    return "ERROR";
  }
};


// helper used during pairing to migrate existing documents from an old profile id
// to the new device-oriented elderly id. we update medicines & alerts only; logs
// are kept in-memory.
const migrateElderlyId = async (oldId: string, newId: string) => {
  if (!oldId || !newId || oldId === newId) return;
  try {
    // medicines
    const medsQ = query(collection(db, "medicines"), where("elderlyId", "==", oldId));
    const medsSnap = await getDocs(medsQ);
    for (const m of medsSnap.docs) {
      await updateDoc(doc(db, "medicines", m.id), { elderlyId: newId });
    }
  } catch (err) {
    console.error("Failed to migrate medicines to new elderlyId", err);
  }
  try {
    // alerts
    const alertsQ = query(collection(db, "alerts"), where("elderlyId", "==", oldId));
    const alertsSnap = await getDocs(alertsQ);
    for (const a of alertsSnap.docs) {
      await updateDoc(doc(db, "alerts", a.id), { elderlyId: newId });
    }
  } catch (err) {
    console.error("Failed to migrate alerts to new elderlyId", err);
  }
  // remove the legacy profile document so the caretaker dashboard does not
  // show duplicate entries. data has already been merged above.
  try {
    await deleteDoc(doc(db, "elderlies", oldId));
  } catch (err) {
    console.error("Failed to delete old elderly profile during migration", err);
  }
};

const submitPairingCode = async (
  profileId: string,
  code: string
): Promise<string | null> => {
  try {
    // Step 1: validate pin and derive the device identifier that will serve as
    // the permanent elderlyId everywhere in the database.
 const validatedPin = await validatePin(code);

if (!validatedPin || typeof validatedPin !== "object") {
  return null;
}

const elderlyDeviceId = validatedPin.deviceId;
    // pull any existing profile data that the caretaker may have created ahead
    // of pairing so that we can merge it into the new, device‑based document.
    const profile = state.profiles.find((p) => p.id === profileId);
    const caretakerId = state.currentUser?.id || profile?.caretakerId || "";

    // always create/merge the elderlies doc under the deviceId key rather than
    // the arbitrary profileId. this is the core of the "elderlyId = deviceId"
    // requirement. record whether the operation succeeded so we can decide if the
    // pairing was successful.
    let docCreated = false;
    try {
      await setDoc(
        doc(db, "elderlies", elderlyDeviceId),
        sanitizeFirestorePayload({
          caretakerId,
          pairedDeviceId: elderlyDeviceId,
          pairedAt: serverTimestamp(),
          ...(profile ? {
            name: profile.name,
            language: profile.language,
            age: profile.age,
            gender: profile.gender,
            visionLevel: profile.visionLevel,
            hearingLevel: profile.hearingLevel,
            accessibilityEnabled: profile.accessibilityEnabled,
            phoneNumber: profile.phoneNumber,
            height: profile.height,
            weight: profile.weight,
            photo: profile.photo
          } : {}),
          updatedAt: serverTimestamp(),
          createdAt: serverTimestamp()
        }),
        { merge: true }
      );
      docCreated = true;
    } catch (err) {
      console.error("Failed to create/merge elderly document", err);
    }

    // if there was an existing placeholder profile with a different ID we need
    // to migrate any medicines / alerts associated with it so the elderly app
    // will still see them after pairing.
    if (profileId && profileId !== elderlyDeviceId) {
      await migrateElderlyId(profileId, elderlyDeviceId);
    }

    // for pairing payload we still build the snapshot from the old profile id
    // (since that is what the caretaker UI is holding) – nothing breaks if the
    // value is the same as elderlyDeviceId.
    let profileMedicines = state.medicines
      .filter(m => m.elderlyId === profileId)
      .map(toPairingMedicineSnapshot);

    if (profileMedicines.length === 0) {
      try {
        const medsQ = query(
          collection(db, "medicines"),
          where("elderlyId", "==", profileId)
        );
        const medsSnap = await getDocs(medsQ);
        profileMedicines = medsSnap.docs.map(docSnap => {
          const m = docSnap.data() as any;
          return toPairingMedicineSnapshot({ ...m, id: docSnap.id });
        });
      } catch (err) {
        console.error("Failed to fetch medicines for pairing payload", err);
      }
    }

    // create pairing approval / mark pin etc. we keep the original logic but
    // always pass elderlyDeviceId instead of profileId.
    let approvalSent = false;
    try {
      await addDoc(collection(db, "pairingApprovals"), sanitizeFirestorePayload({
        deviceId: elderlyDeviceId,
        pairedElderlyId: elderlyDeviceId,
        createdAt: serverTimestamp(),
        createdAtMs: Date.now(),
        ...(profile
          ? {
              pairedProfile: sanitizeFirestorePayload({
                ...profile,
                id: elderlyDeviceId
              })
            }
          : {}),
        pairedMedicines: profileMedicines
      }));
      approvalSent = true;
    } catch (err) {
      console.error("Failed to create pairing approval", err);
    }

    let markedPin = false;
    try {
      await markPinAsPaired(
        validatedPin.pinDocId,
        validatedPin.collectionName,
        elderlyDeviceId,
        sanitizeFirestorePayload({
          ...(profile
            ? {
                pairedProfile: sanitizeFirestorePayload({
                  ...profile,
                  id: elderlyDeviceId
                })
              }
            : {}),
          pairedMedicines: profileMedicines
        })
      );
      markedPin = true;
    } catch (err) {
      console.error("Failed to mark PIN paired with elderly id", err);
      try {
        await markPinAsPaired(validatedPin.pinDocId, validatedPin.collectionName, elderlyDeviceId);
        markedPin = true;
      } catch (innerErr) {
        console.error("Failed to mark PIN paired (minimal)", innerErr);
      }
    }

    if (markedPin) {
      try {
        await syncPairedPayloadForElderly(elderlyDeviceId, sanitizeFirestorePayload({
          ...(profile
            ? {
                pairedProfile: sanitizeFirestorePayload({
                  ...profile,
                  id: elderlyDeviceId
                })
              }
            : {}),
          pairedMedicines: profileMedicines
        }));
      } catch (err) {
        console.error("Failed to sync paired payload after pairing", err);
      }
    }

    const pairingSucceeded = docCreated && markedPin;
    if (pairingSucceeded) {
      // update local state - drop any stale profile id and replace with the
      // device-based id. also migrate any locally cached medicines to the new
      // id so the dashboard remains consistent immediately.
      setState(prev => {
        const filtered = prev.profiles.filter(p => p.id !== profileId);
        const nextProfile = profile
          ? { ...profile, id: elderlyDeviceId, pairedDeviceId: elderlyDeviceId }
          : { id: elderlyDeviceId, caretakerId, pairedDeviceId: elderlyDeviceId } as any;
        const migratedLogs = prev.logs.map(l =>
          l.elderlyId === profileId ? { ...l, elderlyId: elderlyDeviceId } : l
        );
        const migratedMeds = prev.medicines.map(m =>
          m.elderlyId === profileId ? { ...m, elderlyId: elderlyDeviceId } : m
        );
        return {
          ...prev,
          pairedElderlyId: elderlyDeviceId,
          profiles: [...filtered, nextProfile],
          logs: migratedLogs,
          medicines: migratedMeds
        };
      });
      return elderlyDeviceId;
    }
    return null;
  } catch (err) {
    console.error("Failed to complete pairing flow", err);
    return null;
  }
};

  useEffect(() => {
  if (!state.currentUser) return;
  if (state.deviceMode !== "caretaker") return;
  const pairedElderlyId = state.pairedElderlyId;
  if (!pairedElderlyId) return;

  try {
    const q = query(
      collection(db, "alerts"),
      where("elderlyId", "==", pairedElderlyId),
      where("status", "==", "active")
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        snapshot.docChanges().forEach(async (change) => {
          if (change.type !== "added") return;

          const alert = change.doc.data() as any;
          if (alert?.type !== "emergency") return;

          const profileName = state.profiles.find(p => p.id === pairedElderlyId)?.name || "Elderly";
          try {
            await LocalNotifications.schedule({
              notifications: [
                {
                  id: Math.floor(Date.now() % 2147483647),
                  title: "SafeDose Emergency Alert",
                  body: `Emergency alert from ${profileName}`
                }
              ]
            });
          } catch (notifyErr) {
            console.error("SafeDose Firebase error", notifyErr);
          }
          window.alert(`Emergency alert from ${profileName}`);
        });
      },
      (error) => {
        console.error("SafeDose Firebase error", error);
      }
    );

    return () => unsubscribe();
  } catch (error) {
    console.error("SafeDose Firebase error", error);
  }
}, [state.currentUser, state.deviceMode, state.pairedElderlyId, state.profiles]);

  // Caretaker fallback: handle emergency requests sent via create-only channel.
  useEffect(() => {
    if (!state.currentUser || state.deviceMode !== "caretaker") return;

    const q = query(collection(db, "emergencyRequests"), where("status", "==", "new"));
    const unsubscribe = onSnapshot(q, snapshot => {
      snapshot.docChanges().forEach(async (change) => {
        if (change.type !== "added") return;
        if (processedEmergencyRequestIdsRef.current.has(change.doc.id)) return;
        processedEmergencyRequestIdsRef.current.add(change.doc.id);

        const data = change.doc.data() as any;
        const elderlyId = typeof data.elderlyId === "string" ? data.elderlyId : "";
        if (!elderlyId) return;

        try {
          await addDoc(collection(db, "alerts"), {
            elderlyId,
            type: "emergency",
            createdAt: serverTimestamp(),
            status: "active",
            read: false
          });
        } catch (err) {
          console.error("Failed to convert emergency request to alert", err);
          return;
        }

        try {
          await setDoc(
            doc(db, "emergencyRequests", change.doc.id),
            { status: "handled", handledAt: serverTimestamp() },
            { merge: true }
          );
        } catch (err) {
          console.error("Failed to mark emergency request handled", err);
        }
      });
    });

    return () => unsubscribe();
  }, [state.currentUser, state.deviceMode]);

  // Caretaker relay: convert emergency requests from pairingPins into alerts collection.
  useEffect(() => {
    if (!state.currentUser || state.deviceMode !== "caretaker") return;

    const unsubscribe = listenForEmergencyPairingRequests(async ({ collectionName, docId, elderlyId }) => {
      try {
        await addDoc(collection(db, "alerts"), {
          elderlyId,
          type: "emergency",
          createdAt: serverTimestamp(),
          status: "active",
          read: false
        });
        await clearEmergencyPairingRequest(collectionName, docId);
      } catch (err) {
        console.error("Failed to relay emergency pairing request", err);
      }
    });

    return () => unsubscribe();
  }, [state.currentUser, state.deviceMode]);

  // Keep fallback pairing payload updated so elderly device receives profile/language/med updates after pairing.
  useEffect(() => {
    if (!state.currentUser || state.deviceMode !== "caretaker") return;

    const run = async () => {
      for (const profile of state.profiles) {
        const meds = state.medicines
          .filter(m => m.elderlyId === profile.id)
          .map(toPairingMedicineSnapshot);

        const payload = {
          pairedProfile: {
            id: profile.id,
            name: profile.name,
            language: profile.language,
            age: profile.age,
            gender: profile.gender,
            visionLevel: profile.visionLevel,
            hearingLevel: profile.hearingLevel,
            accessibilityEnabled: profile.accessibilityEnabled
          },
          pairedMedicines: meds
        };

        const signature = JSON.stringify(payload);
        if (lastApprovalSignatureRef.current[profile.id] === signature) continue;
        lastApprovalSignatureRef.current[profile.id] = signature;

        // Update existing paired docs if allowed.
        await syncPairedPayloadForElderly(profile.id, payload);

        // Create-only latest approval snapshot so elderly can read updates even if updates are blocked.
        try {
          const pairedDocs = await Promise.all([
            getDocs(query(collection(db, "pairingPins"), where("pairedElderlyId", "==", profile.id), where("paired", "==", true))),
            getDocs(query(collection(db, "pairingpins"), where("pairedElderlyId", "==", profile.id), where("paired", "==", true)))
          ]);

          const latestPaired = pairedDocs
            .flatMap(s => s.docs.map(d => d.data() as any))
            .sort((a, b) => (Number(b.createdAtMs) || 0) - (Number(a.createdAtMs) || 0))[0];

          if (latestPaired?.deviceId) {
            await addDoc(collection(db, "pairingApprovals"), {
              deviceId: latestPaired.deviceId,
              pairedElderlyId: profile.id,
              createdAt: serverTimestamp(),
              createdAtMs: Date.now(),
              ...payload
            });
          }
        } catch (err) {
          console.error("Failed to publish pairing approval snapshot", err);
        }
      }
    };

    run().catch(err => console.error("Failed to sync paired payloads", err));
  }, [state.currentUser, state.deviceMode, state.profiles, state.medicines]);

  useEffect(() => {
  if (!state.currentUser || state.deviceMode !== "caretaker") return;

  const profilesQ = query(
    collection(db, "elderlies"),
    where("caretakerId", "==", state.currentUser.id)
  );

  const medicinesQ = query(
    collection(db, "medicines"),
    where("caretakerId", "==", state.currentUser.id)
  );

  const unsubProfiles = onSnapshot(profilesQ, snapshot => {
    const remoteProfiles = snapshot.docs
      .map(docSnap => ({
        id: docSnap.id,
        ...(docSnap.data() as Omit<ElderlyProfile, "id">)
      }))
      .filter(p => !p.isPlaceholder || p.pairedDeviceId);
    setState(prev => {
      const remoteIds = new Set(remoteProfiles.map(p => p.id));
      const localOnly = prev.profiles.filter(p => !remoteIds.has(p.id));
      return { ...prev, profiles: [...remoteProfiles, ...localOnly] };
    });
  });

  const unsubMedicines = onSnapshot(medicinesQ, snapshot => {
    const remoteMedicines = snapshot.docs.map(docSnap => ({
      id: docSnap.id,
      ...(docSnap.data() as Omit<Medicine, "id">)
    }));
    setState(prev => {
      const remoteIds = new Set(remoteMedicines.map(m => m.id));
      const localOnly = prev.medicines.filter(m => !remoteIds.has(m.id));
      return { ...prev, medicines: [...remoteMedicines, ...localOnly] };
    });
  });

  return () => {
    unsubProfiles();
    unsubMedicines();
  };
}, [state.currentUser, state.deviceMode]);

// restore deviceId into state on mount
  useEffect(() => {
    (async () => {
      const id = await getDeviceId();
      setState(p => ({
        ...p,
        thisDeviceId: id
      }));

      // also recover paired elderly id from preferences if state does not
      // already have one. this keeps the elderly device working across reloads
      const stored = await Preferences.get({ key: "elderlyId" });
      if (stored.value) {
        setState(prev => prev.pairedElderlyId ? prev : { ...prev, pairedElderlyId: stored.value });
      }
  })();
}, []);

  useEffect(() => {
    (async () => {
      const { value } = await Preferences.get({ key: "elderlyId" });
      if (!value) return;
      setState((prev) => ({
        ...prev,
        deviceMode: prev.deviceMode || "elderly",
        pairedElderlyId: prev.pairedElderlyId || value
      }));
    })().catch((err) => {
      console.error("Failed to restore elderly pairing from preferences", err);
    });
  }, []);

  useEffect(() => {
    localStorage.setItem(`safedose_${VERSION}_state`, JSON.stringify(state));
  }, [state]);


  return (
    <SafeDoseContext.Provider value={{
      ...state,
      login, signUp, logout, setDeviceMode, setPairedElderlyId, unpairDevice, createProfile, deleteProfile, 
      addMedicine, updateMedicine, deleteMedicine, refillMedicine, logDose, triggerEmergency, 
      cancelEmergency, requestPairingCode, submitPairingCode, getAdherenceStats
    }}>
      {children}
    </SafeDoseContext.Provider>
  );
};

export const useSafeDose = () => {
  const context = useContext(SafeDoseContext);
  if (!context) throw new Error('useSafeDose missing');
  return context;
};
