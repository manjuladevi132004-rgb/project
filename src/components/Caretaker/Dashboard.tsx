
import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useSafeDose } from '../../hooks/useSafeDose';
import { MedicineForm } from './MedicineForm';
import { collection, doc, getDocs, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { db, getFirebaseMessaging } from '../../firebase';
import { getToken } from 'firebase/messaging';
import { LocalNotifications } from '@capacitor/local-notifications';
import { 
  Plus, AlertTriangle, CheckCircle, Package, Home, PieChart, Users, 
  Clock, ArrowRight, Pill, Edit3, Trash2, Calendar, ShieldAlert, 
  X, Activity, Heart, UserPlus, Trash, ChevronRight, Bell, Camera, Smartphone, LogOut, RefreshCw,
  FileText, Download, TrendingUp, Filter, History, Ruler, Weight, Phone
} from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, AreaChart, Area } from 'recharts';
import { Medicine, DoseLog, ElderlyProfile } from '../../types';
import { LANGUAGE_OPTIONS } from '../../constants';

export const CaretakerDashboard: React.FC = () => {
  const { 
    profiles, medicines, logs, logout, deleteProfile, currentUser, 
    submitPairingCode, refillMedicine, getAdherenceStats, thisDeviceId
  } = useSafeDose();
  
  const [showForm, setShowForm] = useState(false);
  const [editingMed, setEditingMed] = useState<Medicine | null>(null);
  const [refillMed, setRefillMed] = useState<Medicine | null>(null);
  const [view, setView] = useState<'profiles' | 'details' | 'alerts' | 'analytics'>('profiles');
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [showProfileForm, setShowProfileForm] = useState(false);
  const [reportRange, setReportRange] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  
  // Pairing & Refill States
  const [pairingProfile, setPairingProfile] = useState<ElderlyProfile | null>(null);
  const [enteredPairingCode, setEnteredPairingCode] = useState('');
  const [pairingError, setPairingError] = useState('');
  const [refillData, setRefillData] = useState({ quantity: 30, restockDate: new Date().toISOString().split('T')[0], expiryDate: '' });
  const [activeProfileMedicines, setActiveProfileMedicines] = useState<Medicine[]>([]);

  const [newProfile, setNewProfile] = useState<Partial<ElderlyProfile>>({ 
    name: '', age: 70, gender: 'male', language: 'en', visionLevel: 'normal', hearingLevel: 'normal', height: 165, weight: 65, phoneNumber: ''
  });
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  // ADDED FOR EMERGENCY LISTENER
  const emergencyAudioRef = useRef<HTMLAudioElement | null>(null);
  const seenEmergencyKeysRef = useRef<Set<string>>(new Set());
  const [isEmergencyAlarmPlaying, setIsEmergencyAlarmPlaying] = useState(false);
  const [activeEmergencyDocId, setActiveEmergencyDocId] = useState<string | null>(null);

  const { createProfile } = useSafeDose();

  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    let cancelled = false;

    const resolvePairedElderlyId = async (): Promise<string | null> => {
      if (activeProfileId) return activeProfileId;
      if (!thisDeviceId) return null;
      try {
        const pairingQ = query(
          collection(db, "pairingPins"),
          where("deviceId", "==", thisDeviceId),
          where("paired", "==", true)
        );
        const pairingSnap = await getDocs(pairingQ);
        const pairedDoc = pairingSnap.docs
          .map(doc => doc.data() as any)
          .find(data => typeof data?.pairedElderlyId === "string" && data.pairedElderlyId.length > 0);
        return pairedDoc?.pairedElderlyId || null;
      } catch (err) {
        console.error("SafeDose Firebase error", err);
        return null;
      }
    };

    const normalizeMedicines = (loaded: Medicine[]) =>
      loaded
        .filter((medicine) => medicine?.id && medicine?.elderlyId)
        .map((medicine) => ({
          ...medicine,
          dosageTimes: Array.isArray(medicine.dosageTimes) ? medicine.dosageTimes : []
        }));

    const run = async () => {
      try {
        const pairedElderlyId = await resolvePairedElderlyId();
        if (cancelled || !pairedElderlyId) {
          setActiveProfileMedicines([]);
          return;
        }

        const q = query(
          collection(db, "medicines"),
          where("elderlyId", "==", pairedElderlyId)
        );

        const snapshot = await getDocs(q);
        const medicines = (snapshot.docs || []).map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Medicine[];
        if (!cancelled) {
          setActiveProfileMedicines(normalizeMedicines(medicines));
        }

        unsubscribe = onSnapshot(
          q,
          (liveSnapshot) => {
            const liveMeds = (liveSnapshot.docs || []).map(doc => ({
              id: doc.id,
              ...doc.data()
            })) as Medicine[];
            setActiveProfileMedicines(normalizeMedicines(liveMeds));
          },
          (err) => {
            console.error("SafeDose Firebase error", err);
          }
        );
      } catch (err) {
        console.error("SafeDose Firebase error", err);
        setActiveProfileMedicines([]);
      }
    };

    run();

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, [activeProfileId, thisDeviceId]);

  // ADDED FOR EMERGENCY LISTENER
  const triggerEmergencyAlert = (docId: string, message?: string) => {
    window.alert(message || "\uD83D\uDEA8 Emergency! Elderly needs help!");
    setActiveEmergencyDocId(docId);

    if (!emergencyAudioRef.current) {
      emergencyAudioRef.current = new Audio("/emergency-alarm.mp3");
      emergencyAudioRef.current.loop = true;
    }

    emergencyAudioRef.current.currentTime = 0;
    emergencyAudioRef.current.play()
      .then(() => setIsEmergencyAlarmPlaying(true))
      .catch((err) => console.error("Audio failed:", err));
  };

  const showEmergencyLocalNotification = async (message?: string) => {
    try {
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2147483647),
            title: "🚨 Emergency Alert",
            body: message || "Emergency help needed",
            channelId: "safedose_emergency_alert_high"
          }
        ]
      });
    } catch (err) {
      console.error("Failed to show local emergency notification", err);
    }
  };

  const clearEmergency = async (docId: string) => {
    try {
      await updateDoc(doc(db, "emergencies", docId), {
        status: "handled",
        handledAt: serverTimestamp()
      });
    } catch (err) {
      console.error("Failed to clear emergency:", err);
    }
  };

  // ADDED FOR EMERGENCY LISTENER
  useEffect(() => {
    if (!currentUser) return;

    console.log("Listening for emergency alerts...");
    const emergencyQuery = query(
      collection(db, "emergencies"),
      where("caretakerId", "==", currentUser.id),
      where("status", "==", "pending")
    );

    const unsubscribe = onSnapshot(
      emergencyQuery,
      (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type !== "added") return;
          const data = change.doc.data() as any;
          const atMs = typeof data.timestamp === "number" ? data.timestamp : 0;
          const emergencyKey = `${change.doc.id}:${atMs || "no-ts"}`;
          if (seenEmergencyKeysRef.current.has(emergencyKey)) return;
          seenEmergencyKeysRef.current.add(emergencyKey);

          console.log("Emergency detected!");
          triggerEmergencyAlert(change.doc.id, data.message);
          showEmergencyLocalNotification(data.message);
        });
      },
      (err) => {
        console.error("Emergency listener failed", err);
      }
    );

    return () => {
      unsubscribe();
      if (emergencyAudioRef.current) {
        emergencyAudioRef.current.pause();
        emergencyAudioRef.current.currentTime = 0;
      }
      setIsEmergencyAlarmPlaying(false);
      setActiveEmergencyDocId(null);
    };
  }, [currentUser]);

  useEffect(() => {
    const setupEmergencyNotificationChannel = async () => {
      try {
        await LocalNotifications.createChannel({
          id: "safedose_emergency_alert_high",
          name: "SafeDose Emergency Alerts",
          description: "High priority emergency alerts",
          importance: 5,
          sound: "default",
          vibration: true,
          visibility: 1
        });
      } catch (err) {
        console.error("Failed to create emergency notification channel", err);
      }
    };
    setupEmergencyNotificationChannel();
  }, []);

  // ADDED FOR EMERGENCY LISTENER
  const stopEmergencyAlarm = async () => {
    if (!emergencyAudioRef.current) return;
    emergencyAudioRef.current.pause();
    emergencyAudioRef.current.currentTime = 0;
    setIsEmergencyAlarmPlaying(false);
    if (activeEmergencyDocId) {
      await clearEmergency(activeEmergencyDocId);
      setActiveEmergencyDocId(null);
    }
  };

  // ADDED FOR FCM TOKEN
  useEffect(() => {
    if (!currentUser) return;

    const registerFcmToken = async () => {
      try {
        if (!("Notification" in window)) {
          console.error("This browser does not support notifications");
          return;
        }

        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          console.warn("Notification permission denied");
          return;
        }

        const messaging = await getFirebaseMessaging();
        if (!messaging) {
          console.error("Firebase Messaging is not supported on this device");
          return;
        }

        const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY;
        if (!vapidKey) {
          console.error("Missing VITE_FIREBASE_VAPID_KEY for FCM token generation");
          return;
        }

        const token = await getToken(messaging, { vapidKey });
        if (!token) {
          console.error("Failed to generate FCM token");
          return;
        }

        console.log("FCM Token generated:", token);

        await setDoc(
          doc(db, "users", currentUser.id),
          {
            fcmToken: token,
            fcmTokenUpdatedAt: serverTimestamp()
          },
          { merge: true }
        );
      } catch (err) {
        console.error("Failed to setup FCM token", err);
      }
    };

    registerFcmToken();
  }, [currentUser]);

  const handleCreateProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profilePhoto) return alert("Please upload an elderly photo.");
    createProfile({ 
      name: newProfile.name!, 
      age: newProfile.age!, 
      gender: newProfile.gender!, 
      phoneNumber: newProfile.phoneNumber,
      height: newProfile.height,
      weight: newProfile.weight,
      language: newProfile.language!, 
      visionLevel: newProfile.visionLevel!, 
      hearingLevel: newProfile.hearingLevel!, 
      photo: profilePhoto, 
      accessibilityEnabled: true 
    });
    setShowProfileForm(false);
    setNewProfile({ name: '', age: 70, gender: 'male', language: 'en', visionLevel: 'normal', hearingLevel: 'normal', height: 165, weight: 65, phoneNumber: '' });
    setProfilePhoto(null);
  };

  const handleRefillSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (refillMed) {
      refillMedicine(refillMed.id, refillData.quantity, refillData.restockDate, refillData.expiryDate);
      setRefillMed(null);
    }
  };

  const handlePairingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pairingProfile && enteredPairingCode) {
      const newId = await submitPairingCode(pairingProfile.id, enteredPairingCode);
      if (newId) {
        // if we were viewing a specific profile, switch to the new device id so
        // the details view doesn't break after migration.
        setActiveProfileId(newId);
        setPairingProfile(null);
        setEnteredPairingCode('');
        setPairingError('');
      } else {
        setPairingError('Invalid or expired pairing code.');
      }
    }
  };

  const downloadReport = (profile: ElderlyProfile) => {
    const stats = getAdherenceStats(profile.id, reportRange === 'weekly' ? 7 : reportRange === 'monthly' ? 30 : 1);
    const profileLogs = logs.filter(l => l.elderlyId === profile.id && l.status !== 'pending');
    
    let csv = "Medicine,Date,Scheduled,Status,TakenAt\n";
    profileLogs.forEach(l => {
      const medName = medicines.find(m => m.id === l.medicineId)?.name || 'Unknown';
      csv += `"${medName}","${l.doseDate}","${l.scheduledTime}","${l.status}","${l.takenTime || '-'}"\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `SafeDose_Report_${profile.name}_${reportRange}.csv`;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);

    // Mobile fallback for environments where download is blocked.
    if (navigator.share && typeof File !== 'undefined') {
      try {
        const file = new File([blob], `SafeDose_Report_${profile.name}_${reportRange}.csv`, { type: 'text/csv' });
        navigator.share({ files: [file], title: 'SafeDose Adherence Report' }).catch(() => {});
      } catch {
        // ignore fallback errors
      }
    }
  };

  const adherenceChartData = useMemo(() => {
    const days = 7;
    const data = [];
    for (let i = days - 1; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const dateStr = date.toISOString().split('T')[0];
      
      const dayLogs = logs.filter(l => l.doseDate === dateStr && l.status !== 'pending');
      const taken = dayLogs.filter(l => l.status === 'taken').length;
      const total = dayLogs.length;
      const percentage = total === 0 ? 100 : Math.round((taken / total) * 100);
      
      data.push({ name: date.toLocaleDateString('en-US', { weekday: 'short' }), adherence: percentage });
    }
    return data;
  }, [logs]);

  // Alert calculations
  const missedDoses = logs.filter(l => l.status === 'missed');
  const lowStockMeds = medicines.filter(m => m.remainingQuantity < 10);
  const nearingExpiryMeds = medicines.filter(m => {
    const today = new Date();
    const expiry = new Date(m.expiryDate);
    const diff = (expiry.getTime() - today.getTime()) / (1000 * 3600 * 24);
    return diff <= 30 && diff >= 0;
  });

  const totalAlerts = missedDoses.length + lowStockMeds.length + nearingExpiryMeds.length;

  const renderProfiles = () => (
    <div className="space-y-8 animate-in fade-in duration-500 pb-32">
      <div className="flex justify-between items-end">
        <div>
          <h1 className="text-4xl font-black text-slate-900 tracking-tight">Care Profiles</h1>
          <p className="text-slate-500 font-bold">Monitor medical compliance and device status.</p>
        </div>
        <button onClick={() => setShowProfileForm(true)} className="bg-[#008080] text-white px-8 py-4 rounded-2xl font-black flex items-center gap-2 shadow-xl shadow-teal-500/20 active:scale-95 transition-all">
          <UserPlus className="w-5 h-5" /> CREATE PROFILE
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
        {profiles.map(p => {
          const stats = getAdherenceStats(p.id, 7);
          return (
            <div key={p.id} className="bg-white p-8 rounded-[48px] shadow-sm border border-slate-100 flex flex-col hover:border-[#008080] transition-all group">
              <div className="flex justify-between items-start mb-6">
                <div className="w-20 h-20 bg-teal-50 rounded-3xl overflow-hidden flex items-center justify-center border-2 border-white shadow-sm">
                  {p.photo ? <img src={p.photo} className="w-full h-full object-cover" /> : <Heart className="w-10 h-10 text-[#008080]" />}
                </div>
                <div className="flex flex-col items-end gap-2">
                   <div className="px-3 py-1 bg-slate-50 rounded-full text-[10px] font-black text-slate-400 uppercase tracking-widest">ID: {p.id}</div>
                   <div className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest ${stats.percentage > 80 ? 'bg-teal-50 text-teal-600' : 'bg-rose-50 text-rose-600'}`}>
                     {stats.percentage}% Adherence
                   </div>
                </div>
              </div>
              
              <h3 className="text-2xl font-black text-slate-800 mb-1">{p.name}</h3>
              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">{p.age} Yrs • {p.gender} • {p.language}</p>
              {p.phoneNumber && (
                <p className="text-[10px] font-black text-[#008080] uppercase tracking-widest mb-2 flex items-center gap-1">
                  <Phone className="w-3 h-3" /> {p.phoneNumber}
                </p>
              )}
              {(p.height || p.weight) && (
                <div className="flex gap-4 text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6">
                  {p.height && <span className="flex items-center gap-1"><Ruler className="w-3 h-3" /> {p.height}cm</span>}
                  {p.weight && <span className="flex items-center gap-1"><Weight className="w-3 h-3" /> {p.weight}kg</span>}
                </div>
              )}
              
              <div className="flex gap-3 mt-auto">
                <button onClick={() => { setActiveProfileId(p.id); setView('details'); }} className="flex-1 bg-slate-50 text-slate-700 py-4 rounded-2xl font-black text-sm hover:bg-[#008080] hover:text-white transition-all flex items-center justify-center gap-2">
                  MEDS <ChevronRight className="w-4 h-4" />
                </button>
                <button onClick={() => { setActiveProfileId(p.id); setView('analytics'); }} className="flex-1 bg-teal-50 text-[#008080] py-4 rounded-2xl font-black text-sm hover:bg-[#008080] hover:text-white transition-all flex items-center justify-center gap-2">
                  STATS <TrendingUp className="w-4 h-4" />
                </button>
                <button onClick={() => setPairingProfile(p)} title="Pair Device" className="p-4 bg-amber-50 text-amber-600 hover:bg-amber-100 rounded-2xl transition-colors">
                  <Smartphone className="w-5 h-5" />
                </button>
                <button onClick={() => deleteProfile(p.id)} className="p-4 bg-rose-50 text-rose-400 hover:text-rose-600 rounded-2xl transition-colors">
                  <Trash className="w-5 h-5" />
                </button>
              </div>
            </div>
          );
        })}
        {profiles.length === 0 && (
          <div className="col-span-full py-24 bg-white/50 border-4 border-dashed border-slate-200 rounded-[50px] text-center">
            <Users className="w-16 h-16 text-slate-300 mx-auto mb-6" />
            <p className="text-slate-400 font-black text-xl mb-2">No Active Profiles</p>
          </div>
        )}
      </div>
    </div>
  );

  const renderAlerts = () => (
    <div className="space-y-8 animate-in fade-in duration-500 pb-32">
      <div className="flex justify-between items-end">
        <div>
          <h1 className="text-4xl font-black text-slate-900 tracking-tight">Active Alerts</h1>
          <p className="text-slate-500 font-bold uppercase tracking-widest text-xs mt-1">Real-time health risk notifications</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8">
        {/* Missed Doses Section */}
        <div className="bg-rose-50 p-10 rounded-[50px] border-2 border-rose-100 space-y-6">
          <div className="flex items-center gap-4">
            <div className="p-4 bg-rose-500 rounded-2xl text-white shadow-lg shadow-rose-500/20"><ShieldAlert className="w-6 h-6" /></div>
            <div>
              <h3 className="text-2xl font-black text-rose-900">Missed Doses</h3>
              <p className="text-rose-600/70 font-bold text-xs uppercase">Doses not confirmed within the safety window</p>
            </div>
          </div>
          {missedDoses.length > 0 ? (
            <div className="space-y-4">
              {missedDoses.map(l => (
                <div key={l.id} className="bg-white p-6 rounded-3xl shadow-sm flex items-center justify-between border border-rose-100">
                  <div>
                    <div className="font-black text-slate-900">{profiles.find(p => p.id === l.elderlyId)?.name}</div>
                    <div className="text-sm font-bold text-rose-600 uppercase tracking-wide">{medicines.find(m => m.id === l.medicineId)?.name}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] font-black text-slate-400 uppercase">Scheduled At</div>
                    <div className="text-lg font-black text-slate-900">{l.doseDate} @ {l.scheduledTime}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-rose-400 font-bold text-center italic py-4">No missed doses recorded today.</p>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Low Stock Alerts */}
          <div className="bg-amber-50 p-8 rounded-[48px] border-2 border-amber-100 space-y-6">
            <div className="flex items-center gap-4">
              <div className="p-4 bg-amber-500 rounded-2xl text-white shadow-lg shadow-amber-500/20"><Package className="w-6 h-6" /></div>
              <h3 className="text-xl font-black text-amber-900">Low Inventory</h3>
            </div>
            {lowStockMeds.length > 0 ? (
              <div className="space-y-4">
                {lowStockMeds.map(m => (
                  <div key={m.id} className="bg-white p-5 rounded-3xl flex items-center justify-between border border-amber-100">
                    <div>
                      <span className="font-black text-slate-900 block">{m.name}</span>
                      <span className="text-[10px] font-black text-rose-500 uppercase">{m.remainingQuantity} pills left</span>
                    </div>
                    <button onClick={() => setRefillMed(m)} className="bg-amber-100 text-amber-700 px-6 py-2 rounded-xl font-black text-[10px] uppercase tracking-widest flex items-center gap-2 hover:bg-amber-200 transition-colors">
                      <RefreshCw className="w-4 h-4" /> REFILL
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-amber-400/70 font-bold text-center italic py-4">All medicine stocks are sufficient.</p>
            )}
          </div>

          {/* Expiry Alerts */}
          <div className="bg-indigo-50 p-8 rounded-[48px] border-2 border-indigo-100 space-y-6">
            <div className="flex items-center gap-4">
              <div className="p-4 bg-indigo-500 rounded-2xl text-white shadow-lg shadow-indigo-500/20"><Calendar className="w-6 h-6" /></div>
              <h3 className="text-xl font-black text-indigo-900">Expiring Soon</h3>
            </div>
            {nearingExpiryMeds.length > 0 ? (
              <div className="space-y-4">
                {nearingExpiryMeds.map(m => (
                  <div key={m.id} className="bg-white p-5 rounded-3xl flex items-center justify-between border border-indigo-100">
                    <div>
                      <span className="font-black text-slate-900 block">{m.name}</span>
                      <span className="text-[10px] font-black text-indigo-500 uppercase tracking-widest">Expires: {m.expiryDate}</span>
                    </div>
                    <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl">
                      <AlertTriangle className="w-5 h-5" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-indigo-400/70 font-bold text-center italic py-4">No medication near expiry date.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  const renderDetails = () => {
    const profile = profiles.find(p => p.id === activeProfileId);
    if (!profile) return null;
    const profileMeds = activeProfileMedicines;

    return (
      <div className="space-y-8 animate-in fade-in duration-500 pb-32">
        <div className="flex justify-between items-end">
          <div>
            <button onClick={() => setView('profiles')} className="text-[#008080] font-black text-xs uppercase tracking-widest flex items-center gap-2 mb-2">
              <ArrowRight className="w-4 h-4 rotate-180" /> Back to Profiles
            </button>
            <h1 className="text-4xl font-black text-slate-900 tracking-tight">{profile.name}'s Medications</h1>
          </div>
          <button onClick={() => setShowForm(true)} className="bg-[#008080] text-white px-8 py-4 rounded-2xl font-black flex items-center gap-2 shadow-xl shadow-teal-500/20 active:scale-95 transition-all">
            <Plus className="w-5 h-5" /> ADD MEDICINE
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6">
          {profileMeds.map(m => (
            <div key={m.id} className="bg-white p-8 rounded-[40px] shadow-sm border border-slate-100 flex items-center gap-8 group hover:border-[#008080] transition-all">
              <div className="w-24 h-24 bg-slate-50 rounded-3xl overflow-hidden flex items-center justify-center border-2 border-white shadow-sm flex-shrink-0">
                {m.image ? <img src={m.image} className="w-full h-full object-cover" /> : <Pill className="w-12 h-12 text-slate-300" />}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-1">
                  <h3 className="text-2xl font-black text-slate-800">{m.name}</h3>
                  <div className={`w-4 h-4 rounded-full`} style={{ backgroundColor: m.color }} />
                </div>
                <div className="flex gap-4 text-xs font-bold text-slate-400 uppercase tracking-widest">
                  <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {(m.dosageTimes || []).join(', ')}</span>
                  <span className="flex items-center gap-1"><Package className="w-3.5 h-3.5" /> {m.remainingQuantity}/{m.totalQuantity} Left</span>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => { setEditingMed(m); setShowForm(true); }} className="px-4 py-3 bg-slate-50 text-slate-600 hover:text-[#008080] rounded-2xl transition-all font-black text-xs tracking-widest flex items-center gap-2"><Edit3 className="w-5 h-5" /> EDIT</button>
                <button onClick={() => setRefillMed(m)} className="p-4 bg-amber-50 text-amber-600 hover:bg-amber-100 rounded-2xl transition-all"><RefreshCw className="w-6 h-6" /></button>
              </div>
            </div>
          ))}
          {profileMeds.length === 0 && (
            <div className="py-24 bg-white/50 border-4 border-dashed border-slate-200 rounded-[50px] text-center">
              <Pill className="w-16 h-16 text-slate-300 mx-auto mb-6" />
              <p className="text-slate-400 font-black text-xl">No Medicines Scheduled</p>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderAnalytics = () => {
    const profile = profiles.find(p => p.id === activeProfileId);
    if (!profile) return null;
    const stats = getAdherenceStats(profile.id, reportRange === 'weekly' ? 7 : reportRange === 'monthly' ? 30 : 1);

    return (
      <div className="space-y-8 animate-in fade-in duration-500 pb-32">
        <div className="flex justify-between items-end">
          <div>
            <button onClick={() => setView('profiles')} className="text-[#008080] font-black text-xs uppercase tracking-widest flex items-center gap-2 mb-2">
              <ArrowRight className="w-4 h-4 rotate-180" /> Back to Profiles
            </button>
            <h1 className="text-4xl font-black text-slate-900 tracking-tight">{profile.name}'s Analytics</h1>
          </div>
          <div className="flex gap-2">
            <select 
              className="bg-white px-6 py-2 rounded-xl border-2 border-slate-200 font-black text-sm outline-none text-slate-900 shadow-sm focus:border-[#008080] transition-colors appearance-none pr-10 relative"
              style={{ backgroundImage: 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' fill=\'none\' viewBox=\'0 0 24 24\' stroke=\'%2394a3b8\'%3E%3Cpath stroke-linecap=\'round\' stroke-linejoin=\'round\' stroke-width=\'2\' d=\'M19 9l-7 7-7-7\'/%3E%3C/svg%3E")', backgroundRepeat: 'no-repeat', backgroundPosition: 'right 12px center', backgroundSize: '16px' }}
              value={reportRange}
              onChange={(e) => setReportRange(e.target.value as any)}
            >
              <option value="daily" className="text-slate-900 bg-white">Today</option>
              <option value="weekly" className="text-slate-900 bg-white">Last 7 Days</option>
              <option value="monthly" className="text-slate-900 bg-white">Last 30 Days</option>
            </select>
            <button onClick={() => downloadReport(profile)} className="bg-slate-900 text-white px-6 py-2 rounded-xl font-black text-xs flex items-center gap-2 hover:bg-slate-800 transition-all">
              <Download className="w-4 h-4" /> CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="bg-white p-10 rounded-[50px] shadow-sm border border-slate-100 flex flex-col items-center text-center">
            <div className="relative w-48 h-48 mb-6">
               <svg className="w-full h-full transform -rotate-90">
                 <circle cx="96" cy="96" r="88" fill="transparent" stroke="#f1f5f9" strokeWidth="16" />
                 <circle cx="96" cy="96" r="88" fill="transparent" stroke="#008080" strokeWidth="16" strokeDasharray={552} strokeDashoffset={552 - (552 * stats.percentage / 100)} strokeLinecap="round" className="transition-all duration-1000" />
               </svg>
               <div className="absolute inset-0 flex flex-col items-center justify-center">
                 <span className="text-5xl font-black text-slate-900">{stats.percentage}%</span>
                 <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">ADHERENCE</span>
               </div>
            </div>
            <div className="grid grid-cols-2 gap-8 w-full">
              <div>
                <div className="text-3xl font-black text-teal-600">{stats.taken}</div>
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Doses Taken</div>
              </div>
              <div>
                <div className="text-3xl font-black text-rose-500">{stats.missed}</div>
                <div className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Doses Missed</div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-2 bg-white p-10 rounded-[50px] shadow-sm border border-slate-100">
            <h3 className="text-xl font-black text-slate-900 mb-8 flex items-center gap-2">
              <Activity className="w-6 h-6 text-[#008080]" /> Adherence Trend
            </h3>
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={adherenceChartData}>
                  <defs>
                    <linearGradient id="colorAdherence" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#008080" stopOpacity={0.1}/>
                      <stop offset="95%" stopColor="#008080" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 900, fill: '#94a3b8' }} dy={10} />
                  <YAxis hide domain={[0, 100]} />
                  <Tooltip 
                    contentStyle={{ borderRadius: '20px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)', fontWeight: 'bold' }}
                  />
                  <Area type="monotone" dataKey="adherence" stroke="#008080" strokeWidth={4} fillOpacity={1} fill="url(#colorAdherence)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen">
      {/* ADDED FOR EMERGENCY LISTENER */}
      {isEmergencyAlarmPlaying && (
        <button
          onClick={stopEmergencyAlarm}
          className="fixed top-6 right-6 z-[300] bg-rose-600 text-white px-6 py-3 rounded-2xl font-black shadow-xl hover:bg-rose-700 transition-colors"
        >
          STOP ALARM
        </button>
      )}

      {view === 'profiles' && renderProfiles()}
      {view === 'details' && renderDetails()}
      {view === 'alerts' && renderAlerts()}
      {view === 'analytics' && renderAnalytics()}

      {/* Pairing Modal */}
      {pairingProfile && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-md z-[200] flex items-center justify-center p-6">
          <div className="bg-white rounded-[50px] w-full max-w-lg p-12 space-y-8 animate-in zoom-in duration-300 shadow-2xl text-slate-900">
            <div className="flex justify-between items-center text-slate-900">
              <div>
                <h2 className="text-3xl font-black">Pairing Device</h2>
                <p className="text-slate-400 font-bold uppercase text-[10px] tracking-widest">Profile: {pairingProfile.name}</p>
              </div>
              <button onClick={() => setPairingProfile(null)} className="p-3 bg-slate-50 rounded-full text-slate-400 hover:text-rose-500 transition-colors"><X className="w-6 h-6" /></button>
            </div>
            <form onSubmit={handlePairingSubmit} className="space-y-6">
              <div className="space-y-3">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-2">Enter Pairing Code</label>
                <input required autoFocus placeholder="X X X X" maxLength={4} className="w-full px-6 py-8 bg-slate-50 text-slate-900 border-2 rounded-[30px] outline-none focus:border-[#008080] font-black text-5xl text-center tracking-[0.5em]" value={enteredPairingCode} onChange={e => setEnteredPairingCode(e.target.value.replace(/\D/g, ''))} />
                {pairingError && <p className="text-rose-500 text-xs font-bold text-center mt-2">{pairingError}</p>}
              </div>
              <button className="w-full bg-[#008080] text-white py-6 rounded-[30px] font-black text-xl hover:bg-teal-700 transition-colors shadow-lg shadow-teal-500/10">AUTHORIZE & PAIR</button>
            </form>
          </div>
        </div>
      )}

      {/* Profile Creation Modal */}
      {showProfileForm && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-md z-[100] flex items-center justify-center p-6">
          <div className="bg-white rounded-[50px] w-full max-w-xl p-10 space-y-8 animate-in zoom-in duration-300 shadow-2xl text-slate-900">
            <div className="flex justify-between items-center text-slate-900">
              <h2 className="text-3xl font-black">New Elderly Profile</h2>
              <button onClick={() => setShowProfileForm(false)} className="p-3 bg-slate-50 rounded-full text-slate-400 hover:text-rose-500 transition-colors"><X className="w-6 h-6" /></button>
            </div>
            <form onSubmit={handleCreateProfile} className="space-y-6">
              <div className="flex flex-col items-center gap-4">
                 <div className="w-32 h-32 bg-slate-50 rounded-[40px] border-4 border-dashed border-slate-200 flex flex-col items-center justify-center relative overflow-hidden group hover:border-[#008080] transition-colors">
                    {profilePhoto ? <img src={profilePhoto} className="w-full h-full object-cover" /> : <Camera className="w-8 h-8 text-slate-300" />}
                    <input type="file" className="absolute inset-0 opacity-0 cursor-pointer" accept="image/*" onChange={(e) => {
                      const file = e.target.files?.[0];
                      if(file){
                        const reader = new FileReader();
                        reader.onload = () => setProfilePhoto(reader.result as string);
                        reader.readAsDataURL(file);
                      }
                    }} />
                 </div>
              </div>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-2">Full Name</label>
                  <input required placeholder="Full Name" className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080] outline-none" value={newProfile.name} onChange={e => setNewProfile({...newProfile, name: e.target.value})} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-2">Phone Number</label>
                  <input placeholder="Phone Number" className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080] outline-none" value={newProfile.phoneNumber} onChange={e => setNewProfile({...newProfile, phoneNumber: e.target.value})} />
                </div>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-2">Age</label>
                  <input required type="number" placeholder="Age" className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080] outline-none" value={newProfile.age} onChange={e => setNewProfile({...newProfile, age: parseInt(e.target.value)})} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-2">Gender</label>
                  <select className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080] outline-none text-slate-900" value={newProfile.gender} onChange={e => setNewProfile({...newProfile, gender: e.target.value as any})}>
                    <option value="male" className="text-slate-900">Male</option>
                    <option value="female" className="text-slate-900">Female</option>
                    <option value="other" className="text-slate-900">Other</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-2">Height (cm)</label>
                  <input required type="number" placeholder="Height" className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080] outline-none" value={newProfile.height} onChange={e => setNewProfile({...newProfile, height: parseInt(e.target.value)})} />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-2">Weight (kg)</label>
                  <input required type="number" placeholder="Weight" className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080] outline-none" value={newProfile.weight} onChange={e => setNewProfile({...newProfile, weight: parseInt(e.target.value)})} />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-2">Primary Language</label>
                <select className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080] outline-none text-slate-900" value={newProfile.language} onChange={e => setNewProfile({...newProfile, language: e.target.value as any})}>
                  {LANGUAGE_OPTIONS.map((option) => (
                    <option key={option.code} value={option.code} className="text-slate-900">{option.label}</option>
                  ))}
                </select>
              </div>

              <button className="w-full bg-[#008080] text-white py-6 rounded-3xl font-black text-xl hover:bg-teal-700 transition-colors shadow-lg shadow-teal-500/10">FINALIZE PROFILE</button>
            </form>
          </div>
        </div>
      )}

      {/* Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-3xl border-t border-slate-100 px-8 py-6 z-40 flex justify-between items-center safe-area-bottom shadow-xl">
        <button onClick={() => setView('profiles')} className={`flex flex-col items-center gap-1 ${view === 'profiles' ? 'text-[#008080]' : 'text-slate-400 hover:text-teal-600 transition-colors'}`}>
          <Users className="w-7 h-7" /><span className="text-[10px] font-black tracking-widest">PROFILES</span>
        </button>
        <button onClick={() => setView('alerts')} className={`flex flex-col items-center gap-1 ${view === 'alerts' ? 'text-[#008080]' : 'text-slate-400 hover:text-teal-600 transition-colors'}`}>
          <div className="relative">
            <Bell className="w-7 h-7" />
            {totalAlerts > 0 && <div className="absolute -top-1 -right-1 w-4 h-4 bg-rose-500 rounded-full border-2 border-white flex items-center justify-center text-[8px] font-bold text-white">{totalAlerts}</div>}
          </div>
          <span className="text-[10px] font-black tracking-widest">ALERTS</span>
        </button>
        <button onClick={logout} className="flex flex-col items-center gap-1 text-slate-400 hover:text-rose-500 transition-colors">
          <LogOut className="w-7 h-7" /><span className="text-[10px] font-black tracking-widest">LOGOUT</span>
        </button>
      </nav>

      {showForm && (
        <MedicineForm 
          onClose={() => { setShowForm(false); setEditingMed(null); }} 
          initialData={editingMed || undefined} 
          activeProfileId={activeProfileId || undefined}
        />
      )}

      {/* Refill Modal */}
      {refillMed && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-md z-[150] flex items-center justify-center p-6">
          <div className="bg-white rounded-[50px] w-full max-w-lg p-10 space-y-8 animate-in zoom-in duration-300 shadow-2xl text-slate-900 text-slate-900">
            <h2 className="text-3xl font-black text-slate-900">Refill Stock</h2>
            <form onSubmit={handleRefillSubmit} className="space-y-6">
               <div className="space-y-2 text-slate-900">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest ml-2">Restock Date</label>
                <input required type="date" className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080] outline-none" value={refillData.restockDate} onChange={e => setRefillData({...refillData, restockDate: e.target.value})} />
              </div>
              <div className="space-y-2 text-slate-900">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest ml-2">Quantity Added</label>
                <input required type="number" placeholder="Quantity" className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080] outline-none" value={refillData.quantity} onChange={e => setRefillData({...refillData, quantity: parseInt(e.target.value)})} />
              </div>
              <div className="space-y-2 text-slate-900">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest ml-2">New Expiry Date</label>
                <input required type="date" className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080] outline-none" value={refillData.expiryDate} onChange={e => setRefillData({...refillData, expiryDate: e.target.value})} />
              </div>
              <button className="w-full bg-[#008080] text-white py-6 rounded-3xl font-black text-xl hover:bg-teal-700 transition-all shadow-lg shadow-teal-500/10">UPDATE STOCK</button>
              <button type="button" onClick={() => setRefillMed(null)} className="w-full text-slate-400 font-bold uppercase tracking-widest text-sm hover:text-rose-500 transition-colors">CANCEL</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};


