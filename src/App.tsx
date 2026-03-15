import React, { useEffect } from 'react';
import { SafeDoseProvider, useSafeDose } from './hooks/useSafeDose';
import { CaretakerDashboard } from './components/Caretaker/Dashboard';
import { ElderlyView } from './components/Elderly/ElderlyView';
import { Login } from './components/Auth/Login';
import { BrandLogo } from './constants';
import { Users, User, ShieldCheck } from 'lucide-react';
import { initializeAppPermissions } from './services/permissionService';

/* ---------------- MODE SELECTION ---------------- */

const ModeSelection: React.FC = () => {
  const { setDeviceMode } = useSafeDose();

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 animate-in fade-in duration-700">
      <div className="text-center mb-16">
        <BrandLogo className="w-32 h-32 mx-auto mb-6" variant="splash" />
        <h1 className="text-5xl font-black text-slate-900 tracking-tight mb-4">
          Welcome to SafeDose
        </h1>
        <p className="text-xl text-slate-500 font-bold">
          Please select how this device will be used.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full max-w-4xl">
        <button
          onClick={() => setDeviceMode('caretaker')}
          className="group bg-white p-12 rounded-[60px] shadow-xl border-4 border-transparent hover:border-[#008080] transition-all flex flex-col items-center text-center space-y-6"
        >
          <div className="w-24 h-24 bg-teal-50 rounded-[32px] flex items-center justify-center text-[#008080] group-hover:scale-110 transition-transform">
            <Users className="w-12 h-12" />
          </div>
          <div>
            <h2 className="text-3xl font-black text-slate-900 mb-2">
              Caretaker
            </h2>
            <p className="text-slate-500 font-bold">
              Manage patients, medicines, and view adherence reports.
            </p>
          </div>
        </button>

        <button
          onClick={() => setDeviceMode('elderly')}
          className="group bg-white p-12 rounded-[60px] shadow-xl border-4 border-transparent hover:border-[#008080] transition-all flex flex-col items-center text-center space-y-6"
        >
          <div className="w-24 h-24 bg-rose-50 rounded-[32px] flex items-center justify-center text-rose-500 group-hover:scale-110 transition-transform">
            <User className="w-12 h-12" />
          </div>
          <div>
            <h2 className="text-3xl font-black text-slate-900 mb-2">
              Elderly Person
            </h2>
            <p className="text-slate-500 font-bold">
              Receive reminders and confirm medication without logging in.
            </p>
          </div>
        </button>
      </div>

      <div className="mt-16 flex items-center gap-2 text-slate-300">
        <ShieldCheck className="w-5 h-5" />
        <span className="text-xs font-black uppercase tracking-widest">
          Medical Grade Safety & Privacy
        </span>
      </div>
    </div>
  );
};

/* ---------------- ROOT APP FLOW ---------------- */

const RootApp: React.FC = () => {
  const { currentUser, deviceMode } = useSafeDose();

  // First launch -> choose mode
  if (!deviceMode) {
    return <ModeSelection />;
  }

  // Elderly flow: PIN screen until paired, then Elderly home
  if (deviceMode === 'elderly') {
    return <ElderlyView />;
  }

  // Caretaker login
  if (!currentUser) {
    return <Login />;
  }

  // Caretaker dashboard
  return (
    <div className="min-h-screen bg-slate-50">
      <nav className="bg-white border-b border-slate-100 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BrandLogo className="w-10 h-10" />
            <span className="font-black text-xl text-[#0f172a] tracking-tight">
              SafeDose
            </span>
          </div>
          <div className="flex flex-col items-end">
            <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">
              Caretaker Account
            </span>
            <span className="text-sm font-bold text-slate-900">
              {currentUser.name}
            </span>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-6 py-10">
        <CaretakerDashboard />
      </main>
    </div>
  );
};

/* ---------------- APP PROVIDER ---------------- */

const App: React.FC = () => {
  useEffect(() => {
    initializeAppPermissions();
  }, []);

  return (
    <SafeDoseProvider>
      <RootApp />
    </SafeDoseProvider>
  );
};

export default App;
