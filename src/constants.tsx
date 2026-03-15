
import React from 'react';

export const COLORS = {
  primary: '#008080', // Deep Teal
  secondary: '#ff6b6b', // Coral
  pillTeal: '#00a6a6',
  accent: '#f59e0b',
  bg: '#f8fafc',
  text: '#003333'
};

export const LANGUAGE_OPTIONS = [
  { label: 'English', code: 'en' },
  { label: 'Tamil', code: 'ta' },
  { label: 'Hindi', code: 'hi' },
  { label: 'Telugu', code: 'te' },
  { label: 'Malayalam', code: 'ml' },
  { label: 'Kannada', code: 'kn' },
  { label: 'Bengali', code: 'bn' },
  { label: 'Marathi', code: 'mr' }
] as const;

export const PILL_COLORS = [
  { id: 'white', hex: '#FFFFFF', label: 'White', ta: 'வெள்ளை' },
  { id: 'blue', hex: '#3b82f6', label: 'Blue', ta: 'நீல' },
  { id: 'red', hex: '#ef4444', label: 'Red', ta: 'சிவப்பு' },
  { id: 'green', hex: '#22c55e', label: 'Green', ta: 'பச்சை' },
  { id: 'yellow', hex: '#eab308', label: 'Yellow', ta: 'மஞ்சள்' },
  { id: 'orange', hex: '#f97316', label: 'Orange', ta: 'ஆரஞ்சு' },
  { id: 'pink', hex: '#ec4899', label: 'Pink', ta: 'இளஞ்சிவப்பு' },
  { id: 'purple', hex: '#a855f7', label: 'Purple', ta: 'ஊதா' },
  { id: 'brown', hex: '#78350f', label: 'Brown', ta: 'பழுப்பு' },
];

export const PILL_SHAPES = [
  { id: 'circle', label: 'Round', ta: 'வட்ட' },
  { id: 'oval', label: 'Oval', ta: 'நீள்வட்ட' },
  { id: 'capsule', label: 'Capsule', ta: 'கேப்சூல்' },
  { id: 'square', label: 'Square', ta: 'சதுர' },
  { id: 'triangle', label: 'Triangle', ta: 'முக்கோண' },
  { id: 'heart', label: 'Heart', ta: 'இதய' },
];

export const TAMIL_GRAMMAR = {
  after: (name: string) => `${name} மாத்திரை உணவுக்குப் பிறகு எடுக்கவும்`,
  before: (name: string) => `${name} மாத்திரை உணவுக்கு முன் எடுக்கவும்`,
  escalation1: (text: string) => `மீண்டும் நினைவுபடுத்துகிறேன்: ${text}`,
  escalation2: (text: string) => `முக்கியமான அறிவிப்பு, தயவுசெய்து கவனிக்கவும்: ${text}`
};

export const TRANSCRIPTIONS = {
  en: {
    takeMsg: (name: string, timing: string) => `It's time. Take your ${name} pill ${timing} food.`,
    monitoringActive: "Monitoring Active",
    monitoringSub: "Stay relaxed. Your medicine schedule is being managed automatically.",
    callEmergency: "Call Emergency",
    waitingPairing: "Waiting for Caretaker Pairing",
    pairingSub: "Please tell this pairing code to your caretaker to activate your medication display.",
    yourCode: "Your Pairing Code",
    taken: "TAKEN",
    notTaken: "NOT TAKEN",
    needHelp: "NEED HELP?",
    helpComing: "HELP COMING!",
    caretakerWay: "Caretaker is on the way. Stay calm.",
    iAmOkay: "I AM OKAY",
    todaysSchedule: "Today's Schedule",
    upcoming: "Upcoming",
    completed: "Completed"
  },
  ta: {
    takeMsg: (name: string, timing: string) => {
      return timing === 'after' ? TAMIL_GRAMMAR.after(name) : TAMIL_GRAMMAR.before(name);
    },
    monitoringActive: "கண்காணிப்பு செயலில் உள்ளது",
    monitoringSub: "நிம்மதியாக இருங்கள். உங்கள் மருந்து அட்டவணை தானாகவே நிர்வகிக்கப்படுகிறது.",
    callEmergency: "அவசர உதவி",
    waitingPairing: "பராமரிப்பாளர் இணைப்புக்காகக் காத்திருக்கிறது",
    pairingSub: "உங்கள் மருந்து காட்சியை இயக்க, இந்த இணைப்புக் குறியீட்டை உங்கள் பராமரிப்பாளரிடம் தெரிவிக்கவும்.",
    yourCode: "உங்கள் இணைப்புக் குறியீடு",
    taken: "எடுத்துட்டேன்",
    notTaken: "இல்லை",
    needHelp: "உதவி வேண்டுமா?",
    helpComing: "உதவி வருகிறது!",
    caretakerWay: "பராமரிப்பாளர் வந்து கொண்டிருக்கிறார். அமைதியாக இருங்கள்.",
    iAmOkay: "நான் நலமாக இருக்கிறேன்",
    todaysSchedule: "இன்றைய அட்டவணை",
    upcoming: "வரவிருப்பவை",
    completed: "முடிந்தவை"
  }
};

interface BrandLogoProps {
  className?: string;
  variant?: 'default' | 'card' | 'navbar' | 'splash';
  hideText?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ 
  className = "w-24 h-24", 
  variant = 'default'
}) => {
  const isSplash = variant === 'splash';
  
  return (
    <div className={`relative flex items-center justify-center ${className} transition-transform duration-700 hover:scale-105`}>
      {isSplash && (
        <div className="absolute inset-0 bg-teal-500/20 rounded-full blur-[60px] animate-pulse" />
      )}
      <svg 
        viewBox="0 0 100 100" 
        fill="none" 
        xmlns="http://www.w3.org/2000/svg"
        className="relative w-full h-full drop-shadow-2xl"
      >
        <path 
          d="M50 5C25 5 15 15 15 45C15 75 50 95 50 95C50 95 85 75 85 45C85 15 75 5 50 5Z" 
          fill="#008080"
        />
        <path 
          d="M50 12C32 12 23 20 23 45C23 68 50 85 50 85C50 85 77 68 77 45C77 20 68 12 50 12Z" 
          fill="url(#shieldGradient)" 
          fillOpacity="0.3"
        />
        <path 
          d="M50 35V55M40 45H60" 
          stroke="white" 
          strokeWidth="8" 
          strokeLinecap="round" 
          strokeLinejoin="round" 
        />
        <rect 
          x="35" y="65" width="30" height="12" rx="6" 
          fill="#FF6B6B" 
          className="animate-bounce"
          style={{ animationDuration: '3s' }}
        />
        <rect 
          x="35" y="65" width="15" height="12" rx="6" 
          fill="white" 
          fillOpacity="0.2" 
        />
        <defs>
          <linearGradient id="shieldGradient" x1="50" y1="5" x2="50" y2="95" gradientUnits="userSpaceOnUse">
            <stop stopColor="white" stopOpacity="0.8" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
};
