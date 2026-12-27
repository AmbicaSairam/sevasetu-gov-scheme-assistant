import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupportedLanguage } from '@gsa/shared';

interface SpeechRecognitionAlternativeItem {
  transcript?: string;
}

interface SpeechRecognitionResultItem {
  isFinal?: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeItem | undefined;
}

interface SpeechRecognitionResultEvent {
  results: ArrayLike<SpeechRecognitionResultItem>;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

export type VoiceRecorderErrorCode = 'mic_unsupported' | 'mic_denied' | 'mic_failed';

export interface StoppedVoiceRecording {
  wavBlob: Blob;
  pcm16k: Float32Array;
  browserTranscript: string;
  durationMs: number;
  hasSpeechEnergy: boolean;
}

const SPEECH_LANG_MAP: Record<SupportedLanguage, string> = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
};

function downsampleBuffer(
  buffer: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): Float32Array {
  if (inputSampleRate === targetSampleRate || buffer.length === 0) return buffer;
  const ratio = inputSampleRate / targetSampleRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function encodeWav16BitPcm(samples: Float32Array, sampleRate = 16000): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }

  return new Blob([view], { type: 'audio/wav' });
}

function measureAudioEnergy(samples: Float32Array): { rms: number; peak: number } {
  if (samples.length === 0) return { rms: 0, peak: 0 };
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.abs(samples[i]);
    if (s > peak) peak = s;
    sumSq += samples[i] * samples[i];
  }
  return {
    rms: Math.sqrt(sumSq / samples.length),
    peak,
  };
}

export function useVoiceRecorder(language: SupportedLanguage) {
  const [isRecording, setIsRecording] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [audioLevels, setAudioLevels] = useState<number[]>(new Array(18).fill(0.12));
  const [error, setError] = useState<VoiceRecorderErrorCode | null>(null);

  const languageRef = useRef<SupportedLanguage>(language);
  languageRef.current = language;

  const isRecordingRef = useRef(false);
  const stoppingRef = useRef(false);
  const speechOnlyModeRef = useRef(false);
  const speechFailedRef = useRef(false);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const zeroGainRef = useRef<GainNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const pulseIntervalRef = useRef<number | null>(null);
  const restartTimeoutRef = useRef<number | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const recognitionEndResolverRef = useRef<(() => void) | null>(null);
  const accumulatedFinalRef = useRef('');
  const sessionFinalRef = useRef('');
  const transcriptRef = useRef('');

  const stopVisualLoops = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (pulseIntervalRef.current) {
      window.clearInterval(pulseIntervalRef.current);
      pulseIntervalRef.current = null;
    }
  }, []);

  const releaseAudioCapture = useCallback(() => {
    stopVisualLoops();
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (analyserRef.current) {
      analyserRef.current.disconnect();
      analyserRef.current = null;
    }
    if (zeroGainRef.current) {
      zeroGainRef.current.disconnect();
      zeroGainRef.current = null;
    }
    if (sourceRef.current) {
      sourceRef.current.disconnect();
      sourceRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, [stopVisualLoops]);

  const startSpeechPulseAnimation = useCallback(() => {
    stopVisualLoops();
    let phase = 0;
    pulseIntervalRef.current = window.setInterval(() => {
      phase += 0.35;
      setAudioLevels(
        Array.from({ length: 18 }, (_, i) =>
          Math.max(0.16, Math.min(0.82, 0.38 + Math.sin(phase + i * 0.55) * 0.28))
        )
      );
    }, 90);
  }, [stopVisualLoops]);

  const cleanup = useCallback(() => {
    isRecordingRef.current = false;
    if (restartTimeoutRef.current) {
      window.clearTimeout(restartTimeoutRef.current);
      restartTimeoutRef.current = null;
    }
    if (recognitionRef.current) {
      recognitionRef.current.onresult = null;
      recognitionRef.current.onerror = null;
      recognitionRef.current.onend = null;
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already stopped
      }
      recognitionRef.current = null;
    }
    if (recognitionEndResolverRef.current) {
      const resolve = recognitionEndResolverRef.current;
      recognitionEndResolverRef.current = null;
      resolve();
    }
    releaseAudioCapture();
  }, [releaseAudioCapture]);

  useEffect(() => () => cleanup(), [cleanup]);

  const startRecognitionInstance = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechCtor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SpeechCtor || speechFailedRef.current || !isRecordingRef.current || stoppingRef.current) {
      return false;
    }

    const rec = new SpeechCtor();
    rec.lang = SPEECH_LANG_MAP[languageRef.current];
    rec.continuous = true;
    rec.interimResults = true;
    sessionFinalRef.current = '';

    rec.onresult = (event) => {
      let sessionFinal = '';
      let sessionInterim = '';
      for (let i = 0; i < event.results.length; i++) {
        const res = event.results[i];
        const piece = res?.[0]?.transcript ?? '';
        if (!piece) continue;
        if (res.isFinal) {
          sessionFinal += `${piece} `;
        } else {
          sessionInterim += `${piece} `;
        }
      }
      sessionFinalRef.current = sessionFinal.trim();
      const combined = [
        accumulatedFinalRef.current,
        sessionFinalRef.current,
        sessionInterim.trim(),
      ]
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      transcriptRef.current = combined;
      setLiveTranscript(combined);
    };

    rec.onerror = (event) => {
      const code = event?.error ?? '';
      if (code === 'no-speech') {
        return;
      }
      if (
        (code === 'audio-capture' || code === 'aborted') &&
        streamRef.current &&
        !speechOnlyModeRef.current &&
        isRecordingRef.current &&
        !stoppingRef.current
      ) {
        // Release hardware stream lock so OS microphone becomes available to SpeechRecognition
        speechOnlyModeRef.current = true;
        releaseAudioCapture();
        startSpeechPulseAnimation();
        restartTimeoutRef.current = window.setTimeout(() => {
          startRecognitionInstance();
        }, 140);
        return;
      }
      if (code === 'not-allowed' && !streamRef.current) {
        speechFailedRef.current = true;
        cleanup();
        setIsRecording(false);
        setError('mic_denied');
        return;
      }
      if (code === 'network' || code === 'service-not-allowed' || code === 'language-not-supported') {
        // Keep WAV AudioContext recording alive so server Whisper ASR handles transcription seamlessly
        speechFailedRef.current = true;
      }
    };

    rec.onend = () => {
      if (sessionFinalRef.current) {
        accumulatedFinalRef.current = [accumulatedFinalRef.current, sessionFinalRef.current]
          .filter(Boolean)
          .join(' ')
          .trim();
        transcriptRef.current = accumulatedFinalRef.current;
        setLiveTranscript(accumulatedFinalRef.current);
        sessionFinalRef.current = '';
      }

      if (recognitionRef.current === rec) {
        recognitionRef.current = null;
      }

      if (recognitionEndResolverRef.current) {
        const resolve = recognitionEndResolverRef.current;
        recognitionEndResolverRef.current = null;
        resolve();
        return;
      }

      // Chrome continuous mode sometimes ends early on natural pauses; keep listening until user taps stop
      if (isRecordingRef.current && !stoppingRef.current && !speechFailedRef.current) {
        restartTimeoutRef.current = window.setTimeout(() => {
          startRecognitionInstance();
        }, 120);
      }
    };

    try {
      rec.start();
      recognitionRef.current = rec;
      return true;
    } catch {
      recognitionRef.current = null;
      return false;
    }
  }, [cleanup, releaseAudioCapture, startSpeechPulseAnimation]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    cleanup();
    setError(null);
    setLiveTranscript('');
    transcriptRef.current = '';
    accumulatedFinalRef.current = '';
    sessionFinalRef.current = '';
    chunksRef.current = [];
    stoppingRef.current = false;
    speechOnlyModeRef.current = false;
    speechFailedRef.current = false;

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const hasSpeechApi = Boolean(win.SpeechRecognition ?? win.webkitSpeechRecognition);
    const hasMediaDevices = Boolean(navigator.mediaDevices?.getUserMedia);

    if (!hasMediaDevices && !hasSpeechApi) {
      setError('mic_unsupported');
      return false;
    }

    if (hasMediaDevices) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        streamRef.current = stream;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const audioCtx = new AudioCtx();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume();
        }
        audioCtxRef.current = audioCtx;

        const source = audioCtx.createMediaStreamSource(stream);
        sourceRef.current = source;

        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        analyserRef.current = analyser;

        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        processorRef.current = processor;

        const zeroGain = audioCtx.createGain();
        zeroGain.gain.value = 0;
        zeroGainRef.current = zeroGain;

        processor.onaudioprocess = (event) => {
          const channelData = event.inputBuffer.getChannelData(0);
          chunksRef.current.push(new Float32Array(channelData));
        };

        source.connect(analyser);
        analyser.connect(processor);
        processor.connect(zeroGain);
        zeroGain.connect(audioCtx.destination);

        const freqData = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!analyserRef.current) return;
          analyserRef.current.getByteFrequencyData(freqData);
          const bars = Array.from({ length: 18 }, (_, i) => {
            const val = freqData[i % freqData.length] ?? 0;
            return Math.max(0.12, Math.min(1, val / 180));
          });
          setAudioLevels(bars);
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        releaseAudioCapture();
        const errName = err instanceof DOMException ? err.name : '';
        if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
          setError('mic_denied');
          return false;
        }
        if (!hasSpeechApi) {
          setError('mic_unsupported');
          return false;
        }
        speechOnlyModeRef.current = true;
        startSpeechPulseAnimation();
      }
    } else {
      speechOnlyModeRef.current = true;
      startSpeechPulseAnimation();
    }

    isRecordingRef.current = true;
    startRecognitionInstance();
    setIsRecording(true);
    return true;
  }, [cleanup, releaseAudioCapture, startRecognitionInstance, startSpeechPulseAnimation]);

  const stopRecording = useCallback(async (): Promise<StoppedVoiceRecording> => {
    stoppingRef.current = true;
    isRecordingRef.current = false;

    if (restartTimeoutRef.current) {
      window.clearTimeout(restartTimeoutRef.current);
      restartTimeoutRef.current = null;
    }

    const sampleRate = audioCtxRef.current?.sampleRate ?? 48000;
    const recordedChunks = [...chunksRef.current];
    const usedSpeechOnlyMode = speechOnlyModeRef.current;

    // Release mic audio capture immediately while waiting briefly for Web Speech final event
    releaseAudioCapture();

    if (recognitionRef.current) {
      const activeRec = recognitionRef.current;
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => {
          if (recognitionEndResolverRef.current) {
            recognitionEndResolverRef.current = null;
          }
          resolve();
        }, 550);

        recognitionEndResolverRef.current = () => {
          window.clearTimeout(timeout);
          resolve();
        };

        try {
          activeRec.stop();
        } catch {
          window.clearTimeout(timeout);
          recognitionEndResolverRef.current = null;
          resolve();
        }
      });
    }

    const capturedTranscript = transcriptRef.current.trim();
    cleanup();
    setIsRecording(false);
    setAudioLevels(new Array(18).fill(0.12));

    const totalLen = recordedChunks.reduce((acc, c) => acc + c.length, 0);
    const merged = new Float32Array(totalLen);
    let offset = 0;
    for (const chunk of recordedChunks) {
      merged.set(chunk, offset);
      offset += chunk.length;
    }

    const downsampled = downsampleBuffer(merged, sampleRate, 16000);
    const durationMs = Math.round((downsampled.length / 16000) * 1000);
    const { rms, peak } = measureAudioEnergy(downsampled);
    const hasSpeechEnergy =
      usedSpeechOnlyMode || (durationMs >= 250 && (rms >= 0.002 || peak >= 0.015));

    const wavBlob = encodeWav16BitPcm(downsampled, 16000);

    return {
      wavBlob,
      pcm16k: downsampled,
      browserTranscript: capturedTranscript,
      durationMs,
      hasSpeechEnergy,
    };
  }, [cleanup, releaseAudioCapture]);

  const clearError = useCallback(() => setError(null), []);

  return {
    isRecording,
    liveTranscript,
    audioLevels,
    error,
    clearError,
    startRecording,
    stopRecording,
  };
}
