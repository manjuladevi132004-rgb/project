import React, { useRef, useState, useEffect, useMemo } from 'react';
import { Capacitor } from '@capacitor/core';
import { createPairingPin, listenForPairingPinDocument } from "../../services/pinService";
import { useSafeDose } from '../../hooks/useSafeDose';
import { collection, doc,getDoc, getDocs, onSnapshot, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "../../firebase";
import { VoiceUI } from './VoiceUI';
import { CheckCircle, Clock, Heart, Pill, AlertTriangle, Phone, LogOut, X, Smartphone, ShieldCheck, FileText, RefreshCw, Calendar, Check } from 'lucide-react';
import { TRANSCRIPTIONS, BrandLogo, PILL_COLORS, PILL_SHAPES, TAMIL_GRAMMAR } from '../../constants';
import { Login } from '../Auth/Login';
import { Medicine } from '../../types';
import { Preferences } from '@capacitor/preferences';

export const ElderlyView: React.FC = () => {
  const { CapacitorReminder } = (Capacitor as any).Plugins;
  const { 
    logs, logDose, profiles, pairedElderlyId, 
    triggerEmergency, cancelEmergency, isEmergency, unpairDevice, 
    currentUser, thisDeviceId, setPairedElderlyId
  } = useSafeDose();
  
  const [activeDose, setActiveDose] = useState<any>(null);
  const [showSetupLogin, setShowSetupLogin] = useState(false);
  const [showPrescription, setShowPrescription] = useState(false);
  const [pairingCode, setPairingCode] = useState<string>('');
  const [pairingRetryTick, setPairingRetryTick] = useState(0);
  const [pairingPinDocId, setPairingPinDocId] = useState<string>('');
  const [elderlyMedicines, setElderlyMedicines] = useState<Medicine[]>([]);
  const pairingDocUnsubRef = useRef<null | (() => void)>(null);
  const pairingCompletedRef = useRef(false);

  useEffect(() => {
    async function createPairingCode() {
      if (!pairedElderlyId && thisDeviceId && !pairingCode) {
        const { value: existingElderlyId } = await Preferences.get({ key: "elderlyId" });
        if (existingElderlyId) {
          try {
            const snap = await getDoc(doc(db, "elderlies", existingElderlyId));
            if (snap.exists()) {
              console.log("Pairing detected for elderly:", existingElderlyId);
              setPairedElderlyId(existingElderlyId);
              return;
            } else {
              // Remove invalid stored id
              await Preferences.remove({ key: "elderlyId" });
            }
          } catch (err) {
            console.error("Failed to check elderly document", err);
          }
        }

        const created = await createPairingPin(thisDeviceId);
        if (created) {
          setPairingCode(created.code);
          setPairingPinDocId(created.pinDocId);
          pairingCompletedRef.current = false;
          pairingDocUnsubRef.current?.();
          pairingDocUnsubRef.current = listenForPairingPinDocument(
            created.pinDocId,
            created.collectionName,
            async (data) => {
              if (!data || pairingCompletedRef.current) return;
              if (data.paired !== true) return;
              const { value: storedElderlyId } = await Preferences.get({ key: "elderlyId" });
              const nextElderlyId =
                typeof data.pairedElderlyId === "string" && data.pairedElderlyId.length > 0
                  ? data.pairedElderlyId
                  : (storedElderlyId || "");
              if (!nextElderlyId) return;
              pairingCompletedRef.current = true;
              try {
                console.log("Pairing detected for elderly:", nextElderlyId);
                const pairedProfile = (data.pairedProfile || {}) as Record<string, any>;
                const profileLanguage = typeof pairedProfile.language === "string" ? pairedProfile.language : "en";
                const profileName = typeof pairedProfile.name === "string" ? pairedProfile.name : "Elderly";
                await setDoc(
                  doc(db, "elderlies", nextElderlyId),
                  {
                    id: nextElderlyId,
                    elderlyId: nextElderlyId,
                    name: profileName,
                    language: profileLanguage,
                    paired: true,
                    pairedDeviceId: thisDeviceId,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp()
                  },
                  { merge: true }
                );
                await Preferences.set({ key: "elderlyId", value: nextElderlyId });
                setPairedElderlyId(nextElderlyId);
                pairingDocUnsubRef.current?.();
                pairingDocUnsubRef.current = null;
              } catch (err) {
                pairingCompletedRef.current = false;
                console.error("Failed to finalize elderly pairing", err);
              }
            }
          );
        } else {
          setTimeout(() => setPairingRetryTick(t => t + 1), 1500);
        }
      }
    }

    createPairingCode();
    return () => {
      if (pairedElderlyId) {
        pairingDocUnsubRef.current?.();
        pairingDocUnsubRef.current = null;
      }
    };
  }, [pairedElderlyId, thisDeviceId, pairingCode, pairingRetryTick, setPairedElderlyId]);

  useEffect(() => {
    if (!pairedElderlyId) {
      setElderlyMedicines([]);
      return;
    }

    const q = query(
      collection(db, "medicines"),
      where("elderlyId", "==", pairedElderlyId)
    );

    const normalizeMedicines = (loaded: Medicine[]) =>
      loaded
        .filter((medicine) => medicine?.id && medicine?.elderlyId)
        .map((medicine) => ({
          ...medicine,
          dosageTimes: Array.isArray(medicine.dosageTimes) ? medicine.dosageTimes : []
        }));

    let unsubscribe: (() => void) | null = null;
    let cancelled = false;

    const run = async () => {
      try {
        const snapshot = await getDocs(q);
        const medicines = (snapshot.docs || []).map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Medicine[];
        if (!cancelled) {
          setElderlyMedicines(normalizeMedicines(medicines));
        }

        unsubscribe = onSnapshot(
          q,
          (liveSnapshot) => {
            const loaded = (liveSnapshot.docs || []).map(doc => ({
              id: doc.id,
              ...doc.data()
            })) as Medicine[];
            setElderlyMedicines(normalizeMedicines(loaded));
          },
          (error) => {
            console.error("SafeDose Firebase error", error);
          }
        );
      } catch (error) {
        console.error("SafeDose Firebase error", error);
        setElderlyMedicines([]);
      }
    };

    run();

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, [pairedElderlyId]);

  const profile = profiles.find(p => p.id === pairedElderlyId);
  const profileLang = profile?.language === 'ta' ? 'ta' : 'en';
  const t = TRANSCRIPTIONS[profileLang];

  const currentMed = activeDose ? elderlyMedicines.find(m => m.id === activeDose.medicineId) : null;

  const todaysSchedule = useMemo(() => {
    if (!pairedElderlyId) return [];
    const now = new Date();
    const dateStr = now.toISOString().split('T')[0];
    
    const schedules = elderlyMedicines
      .filter(m => m?.id && m?.elderlyId === pairedElderlyId)
      .flatMap(m => (m.dosageTimes || []).map(time => ({
        medicine: m,
        time,
        log: logs.find(l => l.medicineId === m.id && l.doseDate === dateStr && l.scheduledTime === time)
      })));

    return schedules.sort((a, b) => a.time.compare ? a.time.compare(b.time) : a.time.localeCompare(b.time));
  }, [elderlyMedicines, logs, pairedElderlyId]);

  useEffect(() => {
    if (!pairedElderlyId) {
      setActiveDose(null);
      return;
    }

    const dateStr = new Date().toISOString().split('T')[0];
    const dueLogs = logs
      .filter(l => l.elderlyId === pairedElderlyId)
      .filter(l => l.doseDate === dateStr)
      .filter(l => l.status === 'pending' || l.status === 'delayed')
      .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));

    setActiveDose(dueLogs.length > 0 ? dueLogs[0] : null);
  }, [logs, pairedElderlyId]);

  useEffect(() => {
    if (!pairedElderlyId) return;

    const scheduleNotifications = async () => {
      try {
        if (!CapacitorReminder?.scheduleReminder) return;
        if (CapacitorReminder?.cancelAllReminders) {
          await CapacitorReminder.cancelAllReminders();
        }
        if (!Array.isArray(elderlyMedicines) || elderlyMedicines.length === 0) return;

        const { value: storedElderlyId } = await Preferences.get({ key: "elderlyId" });
        const effectiveElderlyId = storedElderlyId || pairedElderlyId;
        const now = new Date();
        const entries: Array<{ med: Medicine; time: string; at: Date }> = [];
        elderlyMedicines
          .filter(m => m?.id && m?.elderlyId === effectiveElderlyId)
          .forEach((medicine) => {
            if (!medicine) return;
            if (!medicine?.id || !medicine?.elderlyId) return;
            if (!medicine.dosageTimes || medicine.dosageTimes.length === 0) return;

            (medicine.dosageTimes || []).forEach((time) => {
              if (!time) return;
              if (typeof time !== 'string') return;
              if (!time.includes(':')) return;
              const [hh, mm] = time.split(':').map(Number);
              if (Number.isNaN(hh) || Number.isNaN(mm)) return;

              const at = new Date();
              at.setHours(hh, mm, 0, 0);
              if (at.getTime() > now.getTime()) {
                entries.push({ med: medicine, time, at });
              }
            });
          });

        if (entries.length === 0) return;

        for (const { med, time, at } of entries) {
          if (!med) continue;
          if (!med?.id || !med?.elderlyId) continue;
          const reminderLanguage = typeof med.language === 'string' && med.language.trim().length > 0
            ? med.language
            : profileLang;
          await CapacitorReminder.scheduleReminder({
            medicineName: med.name,
            triggerTimeMillis: at.getTime(),
            elderlyId: effectiveElderlyId,
            reminderId: `${med.id}_${time}_${at.getTime()}`,
            imagePath: med.image || "",
            dosage: med.dosage || "",
            voiceInstruction: med.voiceInstruction || med.name,
            translatedInstruction: med.translatedInstruction || "",
            translatedMessage: med.translatedInstruction || med.voiceInstruction || med.name,
            languageCode: reminderLanguage
          });
        }
      } catch (err) {
        console.error('Failed to schedule native alarms', err);
      }
    };

    if (pairedElderlyId && elderlyMedicines.length > 0) {
      scheduleNotifications();
    }
  }, [pairedElderlyId, elderlyMedicines, profileLang]);

  const handleConfirm = (status: 'taken' | 'missed') => {
    if (activeDose) logDose(activeDose.medicineId, status);
  };

  const getInstruction = (med: any) => {
    if (profileLang === 'ta') {
      // Dynamic Tamil Construction: Keep name English, surround with Tamil grammar
      return med.foodTiming === 'after' ? TAMIL_GRAMMAR.after(med.name) : TAMIL_GRAMMAR.before(med.name);
    }
    return TRANSCRIPTIONS.en.takeMsg(med.name, med.foodTiming);
  };

  const LoadingScreen = () => (
    <div className="min-h-screen bg-[#004d4d] flex flex-col items-center justify-center p-12 text-white text-center animate-in fade-in duration-700">
      <BrandLogo className="w-40 h-40 mb-12" variant="splash" />
      <div className="space-y-8 max-w-2xl bg-white/5 p-12 rounded-[60px] border border-white/10 backdrop-blur-sm shadow-2xl">
        <h1 className="text-4xl font-black tracking-tight text-teal-100">{TRANSCRIPTIONS.en.waitingPairing}</h1>
        <div className="py-10 space-y-4">
          <p className="text-teal-50/50 font-black uppercase tracking-[0.3em] text-sm">{TRANSCRIPTIONS.en.yourCode}</p>
          <div className="text-8xl font-black tracking-[0.2em] text-white flex items-center justify-center gap-2">
            {pairingCode || '....'}
          </div>
        </div>
        <p className="text-xl text-teal-50/70 font-bold leading-relaxed">{TRANSCRIPTIONS.en.pairingSub}</p>
      </div>
      <div className="mt-16 flex flex-col items-center gap-6">
         <div className="p-4 bg-teal-400/10 rounded-full border border-teal-400/20 flex items-center gap-4 px-10">
            <RefreshCw className="w-6 h-6 text-teal-400 animate-spin" />
            <span className="text-xs font-black uppercase tracking-[0.2em] text-teal-100">Secure Cloud Sync Active</span>
         </div>
         <div className="flex flex-col gap-2">
          <span className="text-[10px] text-teal-50/20 font-black uppercase tracking-widest">Device ID: {thisDeviceId.slice(0, 8)} {pairingPinDocId ? `| PIN Doc: ${pairingPinDocId.slice(0, 6)}` : ""}</span>
          <button onDoubleClick={() => setShowSetupLogin(true)} className="text-teal-50/10 text-[10px] font-black uppercase tracking-widest hover:text-teal-50/30 transition-colors">Caretaker Setup Access</button>
         </div>
      </div>
      {showSetupLogin && (
        <div className="fixed inset-0 bg-slate-50 z-[500] p-8 overflow-y-auto">
           <button onClick={() => setShowSetupLogin(false)} className="text-slate-400 font-black flex items-center gap-2 mb-8"><X className="w-6 h-6" /> BACK</button>
           <Login />
        </div>
      )}
    </div>
  );

  if (!pairedElderlyId) {
    return <LoadingScreen />;
  }

  if (!profile) {
    return <div>Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 p-6 flex flex-col gap-8 animate-in fade-in duration-700 overflow-y-auto">
      {isEmergency && (
        <div className="fixed inset-0 bg-rose-600 z-[200] flex flex-col items-center justify-center p-12 text-white text-center">
          <div className="w-64 h-64 bg-white/20 rounded-full flex items-center justify-center mb-10 animate-ping"><AlertTriangle className="w-40 h-40" /></div>
          <h1 className="text-8xl font-black mb-6 tracking-tight uppercase">{t.helpComing}</h1>
          <p className="text-4xl font-bold opacity-90 max-w-3xl">{t.caretakerWay}</p>
          <button onClick={cancelEmergency} className="mt-20 bg-white text-rose-600 px-20 py-10 rounded-[50px] text-4xl font-black shadow-2xl active:scale-95 transition-all uppercase">{t.iAmOkay}</button>
        </div>
      )}

      <div className="flex justify-between items-center bg-white px-10 py-6 rounded-[40px] shadow-sm border-2 border-slate-100 flex-shrink-0">
        <div className="flex items-center gap-6">
          <div className="w-20 h-20 rounded-3xl overflow-hidden border-2 border-[#008080] shadow-sm">
            {profile?.photo ? <img src={profile.photo} className="w-full h-full object-cover" /> : <div className="w-full h-full bg-teal-50 flex items-center justify-center text-[#008080] font-black text-2xl">{profile?.name?.[0] || "E"}</div>}
          </div>
          <div>
            <h2 className="text-3xl font-black text-slate-800 tracking-tight">{profile?.name || "Elderly"}</h2>
            <p className="text-sm font-bold text-slate-400 uppercase tracking-widest">{profileLang === 'ta' ? 'காட்சி முறை' : 'Display Mode'}</p>
          </div>
        </div>
        <button onDoubleClick={unpairDevice} className="p-4 text-slate-100 hover:text-slate-300 transition-colors"><LogOut className="w-6 h-6" /></button>
      </div>

      <div className="flex flex-col gap-8 flex-1">
        {currentMed ? (
          <div className="flex flex-col gap-8">
            <div className="bg-[#008080] rounded-[60px] p-12 text-center text-white shadow-2xl shadow-teal-900/20 relative overflow-hidden animate-in zoom-in duration-500">
               <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full blur-3xl -mr-16 -mt-16" />
               <div className="inline-flex items-center gap-4 bg-white/10 px-8 py-3 rounded-full mb-8">
                  <Clock className="w-8 h-8" />
                  <span className="text-5xl font-black">{activeDose?.scheduledTime}</span>
               </div>
               <h2 className="text-7xl font-black mb-4 uppercase tracking-tighter">
                 {profileLang === 'ta' ? 'மருந்து சாப்பிடவும்' : 'Take Medicine'}
               </h2>
            </div>

            <div className="bg-white rounded-[60px] p-12 shadow-sm border-2 border-slate-100 flex flex-col items-center justify-center text-center space-y-10 relative">
               <div className="w-full max-w-sm aspect-square bg-slate-50 rounded-[60px] border-4 border-slate-100 p-8 flex items-center justify-center overflow-hidden shadow-inner relative group">
                  {currentMed.image ? (
                    <img src={currentMed.image} className="w-full h-full object-contain" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-4">
                       <div className="w-32 h-32 rounded-full shadow-lg" style={{ backgroundColor: currentMed.color }} />
                       <p className="font-black text-3xl uppercase text-slate-400 tracking-widest">
                          {profileLang === 'ta' ? (PILL_SHAPES.find(s => s.id === currentMed.shape)?.ta || currentMed.shape) : currentMed.shape}
                       </p>
                    </div>
                  )}
                  {currentMed.prescriptionImage && (
                    <button onClick={() => setShowPrescription(true)} className="absolute bottom-6 right-6 p-6 bg-white/90 backdrop-blur shadow-xl rounded-3xl text-teal-600 hover:scale-110 transition-all border-2 border-teal-50">
                      <FileText className="w-10 h-10" />
                    </button>
                  )}
               </div>

               <div className="space-y-4">
                  <p className="text-6xl font-black text-slate-900 leading-tight tracking-tight px-4">
                    {getInstruction(currentMed)}
                  </p>
                  <div className="flex items-center justify-center gap-4">
                     <div className="px-8 py-2 bg-teal-50 rounded-full text-3xl font-black text-[#008080] uppercase tracking-widest">{currentMed.dosage}</div>
                  </div>
               </div>

               <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-6 max-w-4xl">
                  <button onClick={() => handleConfirm('taken')} className="bg-[#008080] text-white py-14 rounded-[50px] text-5xl font-black shadow-2xl active:scale-95 transition-all flex items-center justify-center gap-6 border-b-8 border-teal-900">
                    <CheckCircle className="w-16 h-16" strokeWidth={3} /> {t.taken}
                  </button>
                  <button onClick={() => handleConfirm('missed')} className="bg-slate-200 text-slate-600 py-14 rounded-[50px] text-5xl font-black shadow-xl active:scale-95 transition-all flex items-center justify-center gap-6 border-b-8 border-slate-400">
                    <X className="w-16 h-16" strokeWidth={3} /> {t.notTaken}
                  </button>
               </div>
               
               <VoiceUI 
                autoStart={true}
                onIntent={(i) => handleConfirm(i === 'taken' ? 'taken' : 'missed')} 
                reminderText={getInstruction(currentMed)}
                lang={profileLang === 'ta' ? 'ta' : 'en'}
                followUpsCount={activeDose?.followUpsCount}
               />
               
               <button onClick={triggerEmergency} className="w-full bg-rose-600 text-white py-10 rounded-[40px] text-4xl font-black shadow-lg hover:bg-rose-700 transition-colors flex items-center justify-center gap-4 uppercase">
                  <AlertTriangle className="w-10 h-10" /> {t.needHelp}
               </button>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-[60px] p-12 text-center shadow-sm border-2 border-slate-100 flex flex-col items-center gap-12 animate-in fade-in duration-1000">
            <div className="w-64 h-64 bg-slate-50 rounded-full flex items-center justify-center shadow-inner animate-pulse"><Heart className="w-32 h-32 text-rose-500 fill-current" /></div>
            <div className="space-y-6">
              <h2 className="text-6xl font-black text-slate-900 tracking-tight uppercase leading-none">{t.monitoringActive}</h2>
              <p className="text-2xl text-slate-400 font-bold max-w-lg mx-auto leading-relaxed">{t.monitoringSub}</p>
            </div>
            <button onClick={triggerEmergency} className="w-full max-w-xl bg-rose-600 text-white py-10 rounded-[40px] text-4xl font-black shadow-2xl flex items-center justify-center gap-6 hover:bg-rose-700 active:scale-95 transition-all uppercase">
              <Phone className="w-12 h-12" /> {t.callEmergency}
            </button>
          </div>
        )}

        <div className="bg-white rounded-[50px] p-10 shadow-sm border-2 border-slate-100 space-y-8 mb-20">
          <div className="flex items-center gap-4 border-b-2 border-slate-50 pb-6"><div className="p-4 bg-teal-50 rounded-2xl text-[#008080] shadow-sm"><Calendar className="w-8 h-8" /></div><h3 className="text-4xl font-black text-slate-900 tracking-tight">{t.todaysSchedule}</h3></div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {todaysSchedule.length > 0 ? todaysSchedule.map((item, idx) => {
              const isTaken = item.log?.status === 'taken';
              return (
                <div key={idx} className={`flex items-center gap-6 p-6 rounded-[35px] border-2 transition-all ${isTaken ? 'bg-teal-50/50 border-teal-100 opacity-60' : 'bg-slate-50 border-white'}`}>
                  <div className="w-20 h-20 rounded-2xl flex items-center justify-center shadow-sm bg-white flex-shrink-0">
                    {item.medicine.image ? <img src={item.medicine.image} className="w-full h-full object-cover rounded-2xl" /> : <div className="w-10 h-10 rounded-full shadow-md" style={{ backgroundColor: item.medicine.color }} />}
                  </div>
                  <div className="flex-1 overflow-hidden">
                    <div className="flex items-baseline gap-2"><span className="text-2xl font-black text-slate-900 truncate">{item.medicine.name}</span><span className="text-lg font-bold text-slate-400">({item.medicine.dosage})</span></div>
                    <div className="flex items-center gap-2 mt-1"><Clock className="w-4 h-4 text-teal-600" /><span className="text-xl font-black text-[#008080]">{item.time}</span></div>
                  </div>
                  <div className="flex-shrink-0">{isTaken ? <div className="w-12 h-12 bg-teal-500 rounded-full flex items-center justify-center text-white shadow-lg"><Check className="w-8 h-8" strokeWidth={4} /></div> : <div className="w-12 h-12 bg-white rounded-full border-2 border-slate-200" />}</div>
                </div>
              );
            }) : <div className="col-span-full py-10 text-center text-slate-300 font-bold text-xl italic">No medicines scheduled.</div>}
          </div>
        </div>
      </div>

      {showPrescription && currentMed?.prescriptionImage && (
        <div className="fixed inset-0 bg-slate-900/90 z-[300] flex flex-col items-center justify-center p-10 backdrop-blur-md">
           <div className="bg-white rounded-[40px] p-4 w-full max-w-4xl h-full flex flex-col shadow-2xl overflow-hidden animate-in zoom-in">
              <div className="flex justify-between items-center p-6 border-b"><h2 className="text-3xl font-black text-slate-800">Prescription Record</h2><button onClick={() => setShowPrescription(false)} className="p-4 bg-slate-100 rounded-full text-slate-600"><X className="w-8 h-8" /></button></div>
              <div className="flex-1 overflow-auto flex items-center justify-center p-4"><img src={currentMed.prescriptionImage} className="max-w-full max-h-full object-contain rounded-xl" alt="Prescription" /></div>
           </div>
        </div>
      )}
    </div>
  );
};     




