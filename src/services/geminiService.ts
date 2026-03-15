
import { GoogleGenAI, Type, Modality } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export const geminiService = {
  async analyzePill(base64Image: string): Promise<{ color: string; shape: string }> {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: [
          {
            parts: [
              { text: "Identify the dominant color and shape of this medication pill. Return as JSON with keys 'color' and 'shape'. Shapes must be one of: circle, square, oval, capsule, triangle, heart. Colors must be common names like red, blue, etc." },
              { inlineData: { data: base64Image.split(',')[1], mimeType: 'image/jpeg' } }
            ]
          }
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              color: { type: Type.STRING },
              shape: { type: Type.STRING }
            },
            required: ['color', 'shape']
          }
        }
      });
      return JSON.parse(response.text);
    } catch (error) {
      console.error("Gemini Analysis Error:", error);
      return { color: 'unknown', shape: 'unknown' };
    }
  },

  async parseVoiceIntent(transcript: string, lang: 'en' | 'ta'): Promise<'taken' | 'not_taken' | 'unknown'> {
    const text = transcript.toLowerCase();
    
    // Hard-coded mapping for common Tamil/English phrases to ensure stability
    const takenPhrases = ["எடுத்துட்டேன்", "எடுத்தேன்", "முடிந்தது", "eduthuttan", "eduthen", "taken", "yes", "did it", "ok", "taken it"];
    const missedPhrases = ["இல்லை", "முடியாது", "no", "not", "later", "missed", "illai"];

    if (takenPhrases.some(p => text.includes(p))) return 'taken';
    if (missedPhrases.some(p => text.includes(p))) return 'not_taken';

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `The user said: "${transcript}". The context is confirming taking a pill in ${lang === 'en' ? 'English' : 'Tamil'}. Did they confirm taking it? Respond only with one of: [taken, not_taken, unknown].`,
        config: { thinkingConfig: { thinkingBudget: 0 } }
      });
      const result = response.text.trim().toLowerCase();
      if (result.includes('taken') && !result.includes('not_taken')) return 'taken';
      if (result.includes('not_taken')) return 'not_taken';
      return 'unknown';
    } catch (error) {
      return 'unknown';
    }
  },

  async translateReminder(text: string, targetLang: 'en' | 'ta' | 'hi' | 'te' | 'ml' | 'kn' | 'bn' | 'mr'): Promise<string> {
    const languageNameMap: Record<string, string> = {
      en: 'English',
      ta: 'Tamil',
      hi: 'Hindi',
      te: 'Telugu',
      ml: 'Malayalam',
      kn: 'Kannada',
      bn: 'Bengali',
      mr: 'Marathi'
    };

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `Translate the following healthcare reminder to ${languageNameMap[targetLang] || 'English'}. Output ONLY the translated text. Ensure medical accuracy and a clear, gentle tone suitable for elderly users. Text: "${text}"`,
        config: { thinkingConfig: { thinkingBudget: 0 } }
      });
      return response.text.trim().replace(/\*/g, '');
    } catch (error) {
      console.error("Translation Error", error);
      return text;
    }
  },

  async generateSpeech(text: string): Promise<string> {
    try {
      // Robust detection of Tamil characters
      const isTamil = /[\u0B80-\u0BFF]/.test(text);
      
      const instruction = isTamil 
        ? `Speak this EXACT Tamil text slowly and clearly. Voice should be gentle for an elderly person. Text: "${text}"`
        : `Speak this EXACT English text clearly and calmly. Text: "${text}"`;

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash-preview-tts",
        contents: [{ parts: [{ text: instruction }] }],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              // Puck is excellent for Tamil/South Asian languages
              prebuiltVoiceConfig: { voiceName: isTamil ? 'Puck' : 'Kore' },
            },
          },
        },
      });
      
      const audioPart = response.candidates?.[0]?.content?.parts?.find(p => p.inlineData);
      const audioData = audioPart?.inlineData?.data;
      if (!audioData) throw new Error("No audio data returned");
      return audioData;
    } catch (error) {
      console.error("Gemini TTS Error:", error);
      throw error;
    }
  }
};
