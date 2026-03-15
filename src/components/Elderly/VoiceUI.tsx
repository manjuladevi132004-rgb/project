
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Mic, MicOff, Volume2, Loader2 } from 'lucide-react';
import { geminiService } from '../../services/geminiService';
import { TAMIL_GRAMMAR } from '../../constants';

interface VoiceUIProps {
  onIntent: (intent: 'taken' | 'not_taken') => void;
  reminderText?: string;
  followUpsCount?: number;
  lang: 'en' | 'ta';
  autoStart?: boolean;
}

function decodeBase64(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function decodePcmToAudioBuffer(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number = 24000,
  numChannels: number = 1,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

export const VoiceUI: React.FC<VoiceUIProps> = ({ onIntent, reminderText, followUpsCount = 0, lang, autoStart }) => {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [transcript, setTranscript] = useState('');
  
  const audioContextRef = useRef<AudioContext | null>(null);
  const currentSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const lastReminderKeyRef = useRef<string>('');

  const getAudioContext = useCallback(() => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    }
    if (audioContextRef.current.state === 'suspended') {
      audioContextRef.current.resume();
    }
    return audioContextRef.current;
  }, []);

  const speak = useCallback(async (text: string) => {
    try {
      setIsLoadingAudio(true);
      const base64Audio = await geminiService.generateSpeech(text);
      if (!base64Audio) throw new Error("No audio");

      const ctx = getAudioContext();
      const audioBytes = decodeBase64(base64Audio);
      const audioBuffer = await decodePcmToAudioBuffer(audioBytes, ctx);

      if (currentSourceRef.current) {
        currentSourceRef.current.stop();
        currentSourceRef.current = null;
      }

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(ctx.destination);
      
      source.onended = () => {
        setIsSpeaking(false);
        currentSourceRef.current = null;
      };

      setIsSpeaking(true);
      setIsLoadingAudio(false);
      source.start();
      currentSourceRef.current = source;
      
    } catch (error) {
      console.error("TTS Error:", error);
      setIsLoadingAudio(false);
      setIsSpeaking(false);
      
      if (window.speechSynthesis) {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang === 'ta' ? 'ta-IN' : 'en-US';
        utterance.rate = 0.8;
        window.speechSynthesis.speak(utterance);
      }
    }
  }, [getAudioContext, lang]);

  useEffect(() => {
    if (autoStart && reminderText) {
      const reminderKey = `${reminderText}_${followUpsCount}`;
      if (reminderKey !== lastReminderKeyRef.current) {
        const triggerSpeech = async () => {
          let textToSpeak = reminderText;
          if (lang === 'ta') {
            if (followUpsCount === 1) textToSpeak = TAMIL_GRAMMAR.escalation1(reminderText);
            else if (followUpsCount >= 2) textToSpeak = TAMIL_GRAMMAR.escalation2(reminderText);
          } else {
            if (followUpsCount === 1) textToSpeak = `Reminding you again: ${reminderText}`;
            else if (followUpsCount >= 2) textToSpeak = `Important! Please take your medicine: ${reminderText}`;
          }
          await speak(textToSpeak);
          lastReminderKeyRef.current = reminderKey;
        };
        const timer = setTimeout(triggerSpeech, 1500);
        return () => clearTimeout(timer);
      }
    }
  }, [reminderText, followUpsCount, speak, autoStart, lang]);

  const startListening = async () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      const typed = window.prompt(lang === 'ta' ? 'உங்கள் பதிலை சொல்லவும் அல்லது எழுதவும் (yes/no)' : 'Speak or type your response (yes/no)');
      if (!typed) return;
      const intent = await geminiService.parseVoiceIntent(typed, lang);
      if (intent !== 'unknown') onIntent(intent as 'taken' | 'not_taken');
      return;
    }

    getAudioContext();
    const recognition = new SpeechRecognition();
    recognition.lang = lang === 'ta' ? 'ta-IN' : 'en-US';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsListening(true);
      setTranscript('');
      if (currentSourceRef.current) currentSourceRef.current.stop();
    };
    
    recognition.onresult = async (event: any) => {
      const text = event.results[0][0].transcript;
      setTranscript(text);
      const intent = await geminiService.parseVoiceIntent(text, lang);
      if (intent !== 'unknown') {
        onIntent(intent as 'taken' | 'not_taken');
      }
    };
    
    recognition.onerror = () => {
      setIsListening(false);
      alert(lang === 'ta' ? 'குரல் அணுகல் செயல்படவில்லை. தயவு செய்து yes/no தட்டச்சு செய்யவும்.' : 'Voice input unavailable. Please type yes/no.');
    };
    recognition.onend = () => setIsListening(false);
    recognition.start();
  };

  return (
    <div className="flex flex-col items-center gap-8 w-full">
      <div className="relative">
        <div className={`absolute -inset-10 bg-teal-400/20 rounded-full blur-3xl animate-pulse transition-transform duration-1000 ${isListening || isSpeaking || isLoadingAudio ? 'scale-150' : 'scale-100'}`} />
        <button
          onClick={startListening}
          disabled={isSpeaking || isLoadingAudio}
          className={`relative w-40 h-40 rounded-[50px] flex items-center justify-center shadow-2xl transition-all duration-300 active:scale-90 ${
            isListening ? 'bg-rose-600 scale-110' : isSpeaking ? 'bg-amber-500' : isLoadingAudio ? 'bg-teal-400' : 'bg-[#008080] hover:scale-105 shadow-teal-200'
          }`}
        >
          {isListening ? (
            <MicOff className="w-16 h-16 text-white" />
          ) : isLoadingAudio ? (
            <Loader2 className="w-16 h-16 text-white animate-spin" />
          ) : isSpeaking ? (
            <Volume2 className="w-16 h-16 text-white animate-bounce" />
          ) : (
            <Mic className="w-16 h-16 text-white" />
          )}
        </button>
      </div>
      
      <div className="text-center h-20 max-w-lg">
        {isListening ? (
          <p className="text-3xl font-black text-rose-600 animate-pulse uppercase tracking-widest">
            {lang === 'ta' ? 'இப்போது பேசவும்...' : 'Speak now...'}
          </p>
        ) : transcript ? (
          <p className="text-2xl font-bold text-slate-600 italic">"{transcript}"</p>
        ) : isSpeaking ? (
          <p className="text-2xl font-bold text-[#008080] animate-pulse">
            {lang === 'ta' ? 'உரக்கக் கேட்கவும்...' : 'Listen carefully...'}
          </p>
        ) : isLoadingAudio ? (
          <p className="text-2xl font-bold text-teal-500">
            {lang === 'ta' ? 'தயார் செய்யப்படுகிறது...' : 'Preparing...'}
          </p>
        ) : (
          <p className="text-2xl font-black text-slate-400 uppercase tracking-widest opacity-60">
            {lang === 'ta' ? 'பேச பட்டனை அழுத்தவும்' : 'Tap to speak'}
          </p>
        )}
      </div>
    </div>
  );
};
