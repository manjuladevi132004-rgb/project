
import React, { useState } from 'react';
import { useSafeDose } from '../../hooks/useSafeDose';
import { Mail, Lock, ShieldCheck, ArrowRight, User, Loader2, Info } from 'lucide-react';
import { BrandLogo } from '../../constants';


export const Login: React.FC = () => {
  const { login, signUp } = useSafeDose();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    
    // Brief delay for better UX
    await new Promise(r => setTimeout(r, 800));

    try {
      if (mode === 'login') {
        if (!login(email, password)) {
          setError('Invalid email or password. Please try again.');
        }
      } else if (mode === 'signup') {
        if (password.length < 4) {
          setError('Password must be at least 4 characters long.');
        } else {
          signUp(name, email, password);
        }
      }
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md bg-white rounded-[50px] shadow-2xl border border-slate-100 overflow-hidden">
        <div className="bg-[#008080] p-12 text-center text-white relative">
          <BrandLogo className="w-24 h-24 mx-auto mb-6" variant="splash" />
          <h1 className="text-4xl font-black tracking-tight">SafeDose</h1>
          <p className="text-teal-50/70 font-bold uppercase tracking-widest text-[10px] mt-2">Healthcare Caregiver Portal</p>
        </div>

        <div className="p-10 space-y-8">
          <div className="flex bg-slate-100 p-1.5 rounded-2xl">
            <button 
              onClick={() => { setMode('login'); setError(''); }} 
              className={`flex-1 py-3 rounded-xl font-black text-[10px] transition-all tracking-widest ${mode === 'login' ? 'bg-white shadow-sm text-[#008080]' : 'text-slate-400'}`}
            >
              LOGIN
            </button>
            <button 
              onClick={() => { setMode('signup'); setError(''); }} 
              className={`flex-1 py-3 rounded-xl font-black text-[10px] transition-all tracking-widest ${mode === 'signup' ? 'bg-white shadow-sm text-[#008080]' : 'text-slate-400'}`}
            >
              SIGNUP
            </button>
          </div>

          {error && (
            <div className="p-4 bg-rose-50 text-rose-600 rounded-2xl font-bold text-xs flex items-center gap-3 animate-in fade-in slide-in-from-top-2">
              <Info className="w-4 h-4 flex-shrink-0" /> {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {mode === 'signup' && (
              <div className="relative">
                <User className="absolute left-5 top-5 text-slate-400 w-5 h-5" />
                <input 
                  required 
                  placeholder="Full Name" 
                  className="w-full pl-14 pr-6 py-5 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold outline-none focus:border-[#008080] transition-colors placeholder:text-slate-300" 
                  value={name} 
                  onChange={e => setName(e.target.value)} 
                />
              </div>
            )}
            <div className="relative">
              <Mail className="absolute left-5 top-5 text-slate-400 w-5 h-5" />
              <input 
                required 
                type="email" 
                placeholder="Email Address" 
                className="w-full pl-14 pr-6 py-5 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold outline-none focus:border-[#008080] transition-colors placeholder:text-slate-300" 
                value={email} 
                onChange={e => setEmail(e.target.value)} 
              />
            </div>
            <div className="relative">
              <Lock className="absolute left-5 top-5 text-slate-400 w-5 h-5" />
              <input 
                required 
                type="password" 
                placeholder="Account Password" 
                className="w-full pl-14 pr-6 py-5 bg-slate-50 text-slate-900 border-2 rounded-2xl font-bold outline-none focus:border-[#008080] transition-colors placeholder:text-slate-300" 
                value={password} 
                onChange={e => setPassword(e.target.value)} 
              />
            </div>

            <button 
              disabled={loading} 
              className="w-full bg-[#008080] text-white py-6 rounded-3xl font-black text-xl shadow-xl shadow-teal-500/10 hover:bg-teal-700 active:scale-95 transition-all flex items-center justify-center gap-3 disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <>{mode === 'login' ? 'ENTER SYSTEM' : 'CREATE ACCOUNT'} <ArrowRight className="w-6 h-6" /></>
              )}
            </button>
          </form>
          
          <div className="pt-4 border-t border-slate-50 flex flex-col items-center gap-4">
            <div className="flex items-center justify-center gap-2 text-slate-300">
               <ShieldCheck className="w-4 h-4" /> <span className="text-[10px] font-black uppercase tracking-widest">Medical Adherence Standards</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
