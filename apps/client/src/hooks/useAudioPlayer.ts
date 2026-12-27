import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupportedLanguage } from '@gsa/shared';

const BROWSER_TTS_LANG: Record<SupportedLanguage, string> = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
};

export function useAudioPlayer() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
    setActiveMessageId(null);
  }, []);

  useEffect(() => () => stop(), [stop]);

  const playBase64OrUrl = useCallback(
    async (params: {
      messageId?: string;
      audioBase64?: string;
      audioUrl?: string;
      mimeType?: string;
      fallbackText?: string;
      language?: SupportedLanguage;
    }) => {
      stop();

      const msgId = params.messageId ?? 'active';
      const src = params.audioBase64
        ? `data:${params.mimeType ?? 'audio/mpeg'};base64,${params.audioBase64}`
        : params.audioUrl;

      if (src) {
        try {
          const audio = new Audio(src);
          audioRef.current = audio;
          setActiveMessageId(msgId);
          setIsPlaying(true);
          audio.onended = () => {
            setIsPlaying(false);
            setActiveMessageId(null);
          };
          audio.onerror = () => {
            setIsPlaying(false);
            setActiveMessageId(null);
          };
          await audio.play();
          return;
        } catch {
          // Fall through to browser speechSynthesis
        }
      }

      if (params.fallbackText && 'speechSynthesis' in window) {
        const utterance = new SpeechSynthesisUtterance(params.fallbackText);
        utterance.lang = BROWSER_TTS_LANG[params.language ?? 'en'];
        utterance.rate = 0.96;
        utterance.onend = () => {
          setIsPlaying(false);
          setActiveMessageId(null);
        };
        utterance.onerror = () => {
          setIsPlaying(false);
          setActiveMessageId(null);
        };
        setActiveMessageId(msgId);
        setIsPlaying(true);
        window.speechSynthesis.speak(utterance);
      }
    },
    [stop]
  );

  return {
    isPlaying,
    activeMessageId,
    playBase64OrUrl,
    stop,
  };
}
