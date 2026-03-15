
import React, { useState, useRef, useEffect } from 'react';
import { useSafeDose } from '../../hooks/useSafeDose';
import { Medicine, Color, Shape, Timing, Language } from '../../types';
import { LANGUAGE_OPTIONS, PILL_COLORS, PILL_SHAPES } from '../../constants';
import { Camera, Loader2, Save, X, FileText, Clock, Plus, Trash2, Pill, Mic, FileUp, Languages } from 'lucide-react';
import { geminiService } from '../../services/geminiService';
import { getFirestore, doc, setDoc, collection, addDoc } from "firebase/firestore";
import { app } from "../../firebase";

export const MedicineForm: React.FC<{ 
  onClose: () => void, 
  initialData?: Medicine, 
  activeProfileId?: string 
}> = ({ onClose, initialData, activeProfileId }) => {
  const { profiles, currentUser } = useSafeDose();
  const db = getFirestore(app);
  const [loading, setLoading] = useState(false);
  const [image, setImage] = useState<string | null>(initialData?.image || null);
  const [prescriptionImage, setPrescriptionImage] = useState<string | null>(initialData?.prescriptionImage || null);
  
  const activeProfile = profiles.find(p => p.id === (activeProfileId || initialData?.elderlyId));

  const [formData, setFormData] = useState<Partial<Medicine>>(initialData || {
    elderlyId: activeProfileId || '',
    name: '',
    color: 'white',
    shape: 'circle',
    dosage: '1 Tablet',
    dosageTimes: ['09:00'],
    foodTiming: 'after',
    durationDays: 7,
    totalQuantity: 30,
    remainingQuantity: 30,
    expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    voiceInstruction: '',
    language: activeProfile?.language || 'en'
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const prescriptionInputRef = useRef<HTMLInputElement>(null);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setLoading(true);
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const base64 = reader.result as string;
          setImage(base64);
          const result = await Promise.race<{ color: string; shape: string }>([
            geminiService.analyzePill(base64),
            new Promise<{ color: string; shape: string }>((resolve) =>
              setTimeout(() => resolve({ color: 'white', shape: 'circle' }), 8000)
            )
          ]);
          if (result) {
            setFormData(prev => ({ 
              ...prev, 
              color: (result.color.toLowerCase() as Color) || 'white', 
              shape: (result.shape.toLowerCase() as Shape) || 'circle' 
            }));
          }
        } finally {
          setLoading(false);
        }
      };
      reader.onerror = () => {
        setLoading(false);
        alert("Could not read image file. Please try another image.");
      };
      reader.readAsDataURL(file);
    }
  };

  const handlePrescriptionUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        setPrescriptionImage(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleAddTime = () => {
    setFormData(prev => ({
      ...prev,
      dosageTimes: [...(prev.dosageTimes || []), '12:00']
    }));
  };

  const handleRemoveTime = (index: number) => {
    setFormData(prev => ({
      ...prev,
      dosageTimes: prev.dosageTimes?.filter((_, i) => i !== index)
    }));
  };

  const handleTimeChange = (index: number, value: string) => {
    setFormData(prev => {
      const newTimes = [...(prev.dosageTimes || [])];
      newTimes[index] = value;
      return { ...prev, dosageTimes: newTimes };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.elderlyId) return alert("Please select an elderly profile.");
    if (!formData.dosageTimes || formData.dosageTimes.length === 0) return alert("Please add at least one medication time.");
    
    setLoading(true);
    try {
      let translatedInstruction = undefined;

      const targetProfile = profiles.find(p => p.id === formData.elderlyId);
      // Auto-translation logic for custom voice instruction
      if (formData.voiceInstruction && targetProfile) {
        const translationLanguage = targetProfile.language === 'bilingual' ? 'en' : targetProfile.language;
        const isEnglishInstruction = /^[A-Za-z0-9\s.,!?'"]+$/.test(formData.voiceInstruction);
        if (translationLanguage !== 'en' && isEnglishInstruction) {
          try {
            translatedInstruction = await Promise.race<string>([
              geminiService.translateReminder(formData.voiceInstruction, translationLanguage),
              new Promise<string>((resolve) =>
                setTimeout(() => resolve(formData.voiceInstruction as string), 8000)
              )
            ]);
          } catch (error) {
            console.error("Translation failed", error);
          }
        }
      }

      // always prefer the explicit profile that the dashboard passed in;
      // in our new architecture the profile id *is* the device id, so this
      // guarantees elderlyId === pairedDeviceId.
      const targetElderlyId = activeProfileId || (formData.elderlyId as string);
    
      const medData: Medicine = {
        id: initialData?.id || crypto.randomUUID(),
        elderlyId: targetElderlyId,
        caretakerId: currentUser?.id || "",
        name: formData.name as string,
        color: (formData.color as Color) || 'white',
        shape: (formData.shape as Shape) || 'circle',
        dosage: formData.dosage as string,
        dosageTimes: formData.dosageTimes || [],
        foodTiming: (formData.foodTiming as Timing) || 'after',
        durationDays: formData.durationDays || 7,
        totalQuantity: formData.totalQuantity || 0,
        remainingQuantity: formData.remainingQuantity || formData.totalQuantity || 0,
        expiryDate: formData.expiryDate as string,
        voiceInstruction: formData.voiceInstruction || '',
        translatedInstruction: translatedInstruction || formData.translatedInstruction || '',
        language: (formData.language as Language) || 'en',
        addedDate: initialData?.addedDate || new Date().toISOString(),
        image: image || '',
        prescriptionImage: prescriptionImage || ''
      };

      try {
        const medicinesRef = collection(db, "medicines");
        await addDoc(medicinesRef, medData);
        console.log("Medicine successfully stored in Firebase:", medData);
      } catch (error) {
        console.error("Firestore write failed:", error);
        alert("Medicine could not be saved to database.");
        return;
      }

      onClose();
    } catch (err) {
      console.error("Failed to save medicine", err);
      alert("Unable to save medicine. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md flex items-center justify-center p-4 z-[100] overflow-y-auto">
      <div className="bg-white rounded-[50px] w-full max-w-2xl shadow-2xl p-10 relative my-8 animate-in zoom-in">
        <button onClick={onClose} className="absolute top-8 right-8 text-slate-400 hover:text-rose-500 transition-colors"><X className="w-8 h-8" /></button>
        
        <h2 className="text-3xl font-black text-slate-900 mb-8 flex items-center gap-3">
          <Pill className="w-10 h-10 text-[#008080]" />
          {initialData ? 'Update Medication' : 'Add New Medication'}
        </h2>

        <form onSubmit={handleSubmit} className="space-y-8 max-h-[75vh] overflow-y-auto px-2">
          {loading && (
            <div className="absolute inset-0 bg-white/60 z-[110] flex flex-col items-center justify-center rounded-[50px] backdrop-blur-sm">
               <Loader2 className="w-16 h-16 text-[#008080] animate-spin mb-4" />
               <p className="text-xl font-black text-[#008080] uppercase tracking-widest">Processing & Translating...</p>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="col-span-full">
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Target Profile</label>
              <select 
                required
                className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080] outline-none"
                value={formData.elderlyId}
                onChange={e => setFormData({...formData, elderlyId: e.target.value})}
              >
                <option value="">Select Elderly Account</option>
                {profiles.map(p => <option key={p.id} value={p.id}>{p.name} ({p.id})</option>)}
              </select>
            </div>

            <div className="col-span-full">
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Medicine Name</label>
              <input required className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080] outline-none" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} />
            </div>

            <div className="col-span-full">
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Reminders Language</label>
              <div className="relative">
                <Languages className="absolute left-5 top-5 text-teal-600 w-5 h-5" />
                <select 
                  className="w-full pl-14 pr-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold outline-none focus:border-[#008080]"
                  value={formData.language}
                  onChange={e => setFormData({...formData, language: e.target.value as Language})}
                >
                  {LANGUAGE_OPTIONS.map((option) => (
                    <option key={option.code} value={option.code}>{option.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="col-span-full">
               <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Scheduling (Times per day)</label>
               <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {formData.dosageTimes?.map((time, index) => (
                    <div key={index} className="flex items-center gap-2">
                       <input 
                        type="time" 
                        required 
                        className="flex-1 px-4 py-3 bg-slate-50 text-slate-900 border-2 rounded-xl font-bold focus:border-[#008080] outline-none"
                        value={time}
                        onChange={(e) => handleTimeChange(index, e.target.value)}
                       />
                       {formData.dosageTimes!.length > 1 && (
                         <button type="button" onClick={() => handleRemoveTime(index)} className="text-rose-500 hover:text-rose-700">
                           <Trash2 className="w-5 h-5" />
                         </button>
                       )}
                    </div>
                  ))}
                  <button 
                    type="button" 
                    onClick={handleAddTime}
                    className="flex items-center justify-center gap-2 border-2 border-dashed border-teal-200 rounded-xl text-[#008080] font-bold py-3 hover:bg-teal-50 transition-colors"
                  >
                    <Plus className="w-4 h-4" /> Add Time
                  </button>
               </div>
            </div>

            <div className="col-span-full grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Pill Visual Reference</label>
                <div 
                  className="w-full h-32 bg-slate-50 rounded-[32px] border-2 border-dashed border-slate-200 flex flex-col items-center justify-center relative overflow-hidden cursor-pointer group hover:border-[#008080]"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {image ? <img src={image} className="w-full h-full object-cover" /> : (
                    <div className="text-center">
                      <Camera className="w-8 h-8 text-slate-300 mx-auto" />
                      <span className="text-[10px] font-bold text-slate-400 block mt-1">Upload Pill Photo</span>
                    </div>
                  )}
                  {loading && <div className="absolute inset-0 bg-white/80 flex items-center justify-center"><Loader2 className="w-8 h-8 animate-spin text-teal-600" /></div>}
                  <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={handleImageUpload} />
                </div>
              </div>

              <div>
                <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Prescription (Optional)</label>
                <div 
                  className="w-full h-32 bg-slate-50 rounded-[32px] border-2 border-dashed border-slate-200 flex flex-col items-center justify-center relative overflow-hidden cursor-pointer group hover:border-[#008080]"
                  onClick={() => prescriptionInputRef.current?.click()}
                >
                  {prescriptionImage ? <img src={prescriptionImage} className="w-full h-full object-cover" /> : (
                    <div className="text-center">
                      <FileUp className="w-8 h-8 text-slate-300 mx-auto" />
                      <span className="text-[10px] font-bold text-slate-400 block mt-1">Upload Prescription</span>
                    </div>
                  )}
                  <input type="file" ref={prescriptionInputRef} className="hidden" accept="image/*,application/pdf" onChange={handlePrescriptionUpload} />
                </div>
              </div>
            </div>

            <div className="col-span-full">
              <div className="flex gap-4">
                  <div className="flex-1">
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Pill Color</label>
                    <select className="w-full px-4 py-3 bg-slate-50 text-slate-900 border-2 rounded-xl font-bold" value={formData.color} onChange={e => setFormData({...formData, color: e.target.value as any})}>
                      {PILL_COLORS.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                    </select>
                  </div>
                  <div className="flex-1">
                    <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">Pill Shape</label>
                    <select className="w-full px-4 py-3 bg-slate-50 text-slate-900 border-2 rounded-xl font-bold" value={formData.shape} onChange={e => setFormData({...formData, shape: e.target.value as any})}>
                      {PILL_SHAPES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                  </div>
              </div>
            </div>

            <div className="col-span-full">
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Custom Voice Instruction (Optional)</label>
              <div className="relative">
                <Mic className="absolute left-5 top-5 text-teal-600 w-5 h-5" />
                <textarea 
                  placeholder="Example: Take this blue capsule after breakfast with warm water."
                  className="w-full pl-14 pr-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold outline-none focus:border-[#008080] min-h-[100px]"
                  value={formData.voiceInstruction}
                  onChange={e => setFormData({...formData, voiceInstruction: e.target.value})}
                />
              </div>
              <p className="text-[10px] font-bold text-slate-400 mt-2 italic px-2">SafeDose AI will automatically translate this for Tamil users.</p>
            </div>

            <div>
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Dosage Amount</label>
              <input required placeholder="1 Tablet" className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080]" value={formData.dosage} onChange={e => setFormData({...formData, dosage: e.target.value})} />
            </div>

            <div>
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Food Intake</label>
              <select className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold focus:border-[#008080]" value={formData.foodTiming} onChange={e => setFormData({...formData, foodTiming: e.target.value as any})}>
                <option value="after">After Food</option>
                <option value="before">Before Food</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Expiry Date</label>
              <input type="date" className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold" value={formData.expiryDate} onChange={e => setFormData({...formData, expiryDate: e.target.value})} />
            </div>

            <div>
              <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Total Quantity (Stock)</label>
              <input type="number" className="w-full px-6 py-4 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold" value={formData.totalQuantity} onChange={e => setFormData({...formData, totalQuantity: parseInt(e.target.value), remainingQuantity: parseInt(e.target.value)})} />
            </div>
          </div>

          <button type="submit" disabled={loading} className="w-full bg-[#008080] text-white py-6 rounded-3xl font-black text-xl shadow-xl hover:bg-teal-700 active:scale-95 transition-all disabled:opacity-50">
            {initialData ? 'UPDATE MEDICATION' : 'FINALIZE SCHEDULE'}
          </button>
        </form>
      </div>
    </div>
  );
};


