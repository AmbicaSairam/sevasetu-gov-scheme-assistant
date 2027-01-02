import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupportedLanguage } from '@gsa/shared';

const BROWSER_TTS_LANG: Record<SupportedLanguage, string> = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
};

const VOICE_NAME_HINTS: Record<SupportedLanguage, RegExp> = {
  te: /telugu|తెలుగు|shruti|mohan/i,
  hi: /hindi|हिन्दी|हिंदी|swara|madhur|kalpana|hemant|lekha/i,
  en: /india|neerja|prabhat|kajal|ravi|heera|samantha|aria|google uk english/i,
};

export function detectSpeechLanguageFromText(
  text: string,
  fallback: SupportedLanguage = 'en'
): SupportedLanguage {
  const teluguCount = (text.match(/[\u0C00-\u0C7F]/g) ?? []).length;
  const hindiCount = (text.match(/[\u0900-\u097F]/g) ?? []).length;
  const latinCount = (text.match(/[a-zA-Z]/g) ?? []).length;

  if (teluguCount >= 4 && teluguCount >= hindiCount) return 'te';
  if (hindiCount >= 4 && hindiCount > teluguCount) return 'hi';
  if (teluguCount > 0 && latinCount <= 20) return 'te';
  if (hindiCount > 0 && latinCount <= 20) return 'hi';
  return fallback;
}

function loadSpeechVoices(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([]);
  }
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener?.('voiceschanged', onVoices);
      clearTimeout(timer);
      resolve(window.speechSynthesis.getVoices());
    };
    const onVoices = () => finish();
    const timer = window.setTimeout(finish, 750);
    window.speechSynthesis.addEventListener?.('voiceschanged', onVoices);
  });
}

export function pickBrowserVoice(
  voices: SpeechSynthesisVoice[],
  language: SupportedLanguage
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;

  const exactTag = BROWSER_TTS_LANG[language].toLowerCase();
  const prefix = `${language}-`;

  const scoreVoice = (v: SpeechSynthesisVoice): number => {
    const lang = (v.lang || '').toLowerCase().replace('_', '-');
    const name = v.name || '';
    let score = 0;

    if (lang === exactTag) score += 100;
    else if (lang === language || lang.startsWith(prefix)) score += 80;
    else if (VOICE_NAME_HINTS[language].test(name) && language !== 'en') score += 70;
    else if (language === 'en' && lang.startsWith('en')) score += 40;
    else return -1;

    if (/natural|neural|online/i.test(name)) score += 20;
    if (/google/i.test(name)) score += 15;
    if (/microsoft/i.test(name)) score += 10;
    if (language === 'en' && lang === 'en-in') score += 20;
    return score;
  };

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;
  for (const voice of voices) {
    const s = scoreVoice(voice);
    if (s > bestScore) {
      bestScore = s;
      best = voice;
    }
  }
  return best;
}

function cleanTextForBrowserSpeech(text: string, language: SupportedLanguage): string {
  const conj = language === 'te' ? 'మరియు' : language === 'hi' ? 'और' : 'and';
  const rupees = language === 'te' ? 'రూపాయలు' : language === 'hi' ? 'रुपये' : 'rupees';
  return text
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/రూ\.\s*/g, `${rupees} `)
    .replace(/रु\.\s*/g, `${rupees} `)
    .replace(/₹\s*/g, `${rupees} `)
    .replace(/\bRs\.?\s*/gi, `${rupees} `)
    .replace(/\s*&\s*/g, ` ${conj} `)
    .replace(/\s+/g, ' ')
    .trim();
}

export interface VoicePlaybackNotice {
  code: 'missing_local_voice' | 'playback_error';
  language: SupportedLanguage;
}

export function useAudioPlayer() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const [activeLanguage, setActiveLanguage] = useState<SupportedLanguage>('en');
  const [activeVoiceLabel, setActiveVoiceLabel] = useState<string | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<VoicePlaybackNotice | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playTokenRef = useRef(0);

  const stop = useCallback(() => {
    playTokenRef.current += 1;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    setActiveMessageId(null);
    setActiveVoiceLabel(null);
  }, []);

  const clearVoiceNotice = useCallback(() => setVoiceNotice(null), []);

  useEffect(() => () => stop(), [stop]);

  const speakWithBrowserFallback = useCallback(
    async (params: {
      token: number;
      msgId: string;
      text: string;
      language: SupportedLanguage;
    }) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setIsPlaying(false);
        setActiveMessageId(null);
        setVoiceNotice({ code: 'playback_error', language: params.language });
        return;
      }

      const voices = await loadSpeechVoices();
      if (playTokenRef.current !== params.token) return;

      const selectedVoice = pickBrowserVoice(voices, params.language);

      // CRITICAL: Never silently feed Telugu/Hindi text into an English default voice!
      if (!selectedVoice && (params.language === 'te' || params.language === 'hi')) {
        setIsPlaying(false);
        setActiveMessageId(null);
        setActiveVoiceLabel(null);
        setVoiceNotice({ code: 'missing_local_voice', language: params.language });
        return;
      }

      const utterance = new SpeechSynthesisUtterance(
        cleanTextForBrowserSpeech(params.text, params.language)
      );
      utterance.lang = selectedVoice?.lang || BROWSER_TTS_LANG[params.language];
      if (selectedVoice) utterance.voice = selectedVoice;
      utterance.rate = params.language === 'te' ? 0.94 : 0.96;

      utterance.onend = () => {
        if (playTokenRef.current !== params.token) return;
        setIsPlaying(false);
        setActiveMessageId(null);
        setActiveVoiceLabel(null);
      };
      utterance.onerror = () => {
        if (playTokenRef.current !== params.token) return;
        setIsPlaying(false);
        setActiveMessageId(null);
        setActiveVoiceLabel(null);
      };

      setActiveLanguage(params.language);
      setActiveVoiceLabel(selectedVoice?.name ?? BROWSER_TTS_LANG[params.language]);
      setActiveMessageId(params.msgId);
      setIsPlaying(true);
      window.speechSynthesis.speak(utterance);
    },
    []
  );

  const playBase64OrUrl = useCallback(
    async (params: {
      messageId?: string;
      audioBase64?: string;
      audioUrl?: string;
      mimeType?: string;
      fallbackText?: string;
      language?: SupportedLanguage;
      voiceName?: string;
    }) => {
      stop();
      setVoiceNotice(null);

      const token = playTokenRef.current;
      const msgId = params.messageId ?? 'active';
      const resolvedLang = params.fallbackText
        ? detectSpeechLanguageFromText(params.fallbackText, params.language ?? 'en')
        : params.language ?? 'en';

      const src = params.audioBase64
        ? `data:${params.mimeType ?? 'audio/mpeg'};base64,${params.audioBase64}`
        : params.audioUrl;

      if (src) {
        try {
          const audio = new Audio(src);
          audioRef.current = audio;
          setActiveLanguage(resolvedLang);
          setActiveVoiceLabel(params.voiceName ?? (resolvedLang === 'te' ? 'Telugu Neural' : resolvedLang === 'hi' ? 'Hindi Neural' : 'English Neural'));
          setActiveMessageId(msgId);
          setIsPlaying(true);
          audio.onended = () => {
            if (playTokenRef.current !== token) return;
            setIsPlaying(false);
            setActiveMessageId(null);
            setActiveVoiceLabel(null);
          };
          audio.onerror = () => {
            if (playTokenRef.current !== token) return;
            audioRef.current = null;
            if (params.fallbackText) {
              void speakWithBrowserFallback({
                token,
                msgId,
                text: params.fallbackText,
                language: resolvedLang,
              });
            } else {
              setIsPlaying(false);
              setActiveMessageId(null);
              setActiveVoiceLabel(null);
            }
          };
          await audio.play();
          return;
        } catch {
          audioRef.current = null;
        }
      }

      if (params.fallbackText && playTokenRef.current === token) {
        await speakWithBrowserFallback({
          token,
          msgId,
          text: params.fallbackText,
          language: resolvedLang,
        });
      }
    },
    [stop, speakWithBrowserFallback]
  );

  return {
    isPlaying,
    activeMessageId,
    activeLanguage,
    activeVoiceLabel,
    voiceNotice,
    clearVoiceNotice,
    playBase64OrUrl,
    stop,
  };
}
