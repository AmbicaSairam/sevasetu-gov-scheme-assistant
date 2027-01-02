import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  Edit3,
  Loader2,
  Mic,
  MicOff,
  Printer,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ChatTurnResponse,
  CitizenProfile,
  EligibilityStatus,
  FieldDefinition,
  PrimitiveFieldValue,
  SchemeEvaluationResult,
  SupportedLanguage,
} from '@gsa/shared';
import {
  detectSpeechLanguageFromText,
  useAudioPlayer,
} from '../../hooks/useAudioPlayer.ts';
import { useVoiceRecorder } from '../../hooks/useVoiceRecorder.ts';
import { UI_STRINGS } from '../../i18n/translations.ts';
import {
  sendChatTurn,
  sendVoiceTurn,
  synthesizeVoice,
  updateProfilePatch,
} from '../../services/api.ts';
import { transcribeInBrowserWorker } from '../../services/browserAsr.ts';
import { CountUp } from '../common/CountUp.tsx';
import { ConfettiBurst } from './ConfettiBurst.tsx';
import { HeroExperience } from './HeroExperience.tsx';
import { SchemeResultCard } from './SchemeResultCard.tsx';
import { VoiceWaveform } from './VoiceWaveform.tsx';

interface AssistantWorkspaceProps {
  language: SupportedLanguage;
  onLanguageDetected: (lang: SupportedLanguage) => void;
  fieldDefinitions: FieldDefinition[];
  schemesCount?: number;
  serverAsrAvailable?: boolean;
}

const LANG_LABEL: Record<SupportedLanguage, string> = {
  en: 'EN',
  te: 'TE',
  hi: 'HI',
};

export function AssistantWorkspace({
  language,
  onLanguageDetected,
  fieldDefinitions,
  schemesCount = 29,
  serverAsrAvailable = true,
}: AssistantWorkspaceProps) {
  const t = UI_STRINGS[language];
  const fieldMap = useMemo(
    () => new Map(fieldDefinitions.map((f) => [f.key, f])),
    [fieldDefinitions]
  );

  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [inputText, setInputText] = useState('');
  const [inputFocused, setInputFocused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [voiceProcessing, setVoiceProcessing] = useState(false);
  const [voiceStageText, setVoiceStageText] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [micTapKey, setMicTapKey] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [turnState, setTurnState] = useState<ChatTurnResponse | null>(null);
  const [activeResultTab, setActiveResultTab] = useState<EligibilityStatus>('eligible');
  const [celebrationKey, setCelebrationKey] = useState(0);
  const prevEligibleRef = useRef(0);
  const hadTurnStateRef = useRef(false);

  const [editingConfirmationField, setEditingConfirmationField] = useState<string | null>(null);
  const [correctionInput, setCorrectionInput] = useState('');

  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const recorder = useVoiceRecorder(language);
  const player = useAudioPlayer();

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }
  }, [turnState?.messages.length, loading]);

  useEffect(() => {
    const hasTurnState = Boolean(turnState);
    if (hasTurnState && !hadTurnStateRef.current) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    hadTurnStateRef.current = hasTurnState;
  }, [turnState]);

  const applyTurnResponse = (
    res: ChatTurnResponse,
    modality: 'text' | 'voice' = 'text',
    allowVoicePlayback = true
  ) => {
    setSessionId(res.sessionId);
    setTurnState(res);
    setEditingConfirmationField(null);
    setCorrectionInput('');

    const replyLang = detectSpeechLanguageFromText(res.replyText, res.language ?? language);
    if (res.language && res.language !== language) {
      onLanguageDetected(res.language);
    }

    if (res.summary.eligibleCount > 0) {
      setActiveResultTab('eligible');
      if (
        res.pendingConfirmations.length === 0 &&
        res.summary.eligibleCount > prevEligibleRef.current
      ) {
        setCelebrationKey((k) => k + 1);
      }
    } else if (res.summary.needsInfoCount > 0) {
      setActiveResultTab('needs_more_info');
    } else {
      setActiveResultTab('not_eligible');
    }
    prevEligibleRef.current = res.pendingConfirmations.length === 0 ? res.summary.eligibleCount : 0;

    const verificationPending = res.pendingConfirmations.length > 0;
    if (verificationPending) {
      player.stop();
      return;
    }

    const shouldSpeak = allowVoicePlayback && (modality === 'voice' || autoSpeak);
    if (shouldSpeak) {
      const lastMsgId = res.messages[res.messages.length - 1]?.id;
      if (res.audioBase64 || res.audioUrl) {
        void player.playBase64OrUrl({
          messageId: lastMsgId,
          audioBase64: res.audioBase64,
          audioUrl: res.audioUrl,
          mimeType: res.audioMimeType,
          fallbackText: res.replyText,
          language: replyLang,
        });
      } else {
        void synthesizeVoice(res.replyText, replyLang)
          .then((tts) =>
            player.playBase64OrUrl({
              messageId: lastMsgId,
              audioBase64: tts.audioBase64,
              audioUrl: tts.audioUrl,
              mimeType: tts.mimeType,
              fallbackText: res.replyText,
              language: tts.resolvedLanguage ?? replyLang,
              voiceName: tts.voiceName,
            })
          )
          .catch(() =>
            player.playBase64OrUrl({
              messageId: lastMsgId,
              fallbackText: res.replyText,
              language: replyLang,
            })
          );
      }
    }
  };

  const handleSendText = async (
    textToSend?: string,
    extraOptions?: {
      profilePatch?: CitizenProfile;
      confirmations?: Array<{
        field: string;
        accepted: boolean;
        correctedValue?: PrimitiveFieldValue;
      }>;
      modality?: 'text' | 'voice';
    }
  ) => {
    const clean = (textToSend ?? inputText).trim();
    if (!clean || loading) return;

    setErrorMsg(null);
    player.clearVoiceNotice();
    if (!textToSend) setInputText('');
    setLoading(true);
    const modality = extraOptions?.modality ?? 'text';

    try {
      const res = await sendChatTurn({
        sessionId,
        message: clean,
        language,
        inputModality: modality,
        profilePatch: extraOptions?.profilePatch,
        confirmations: extraOptions?.confirmations,
      });
      applyTurnResponse(res, modality, true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process request');
    } finally {
      setLoading(false);
    }
  };

  const handleVoiceToggle = async () => {
    setErrorMsg(null);
    player.clearVoiceNotice();
    recorder.clearError();
    setMicTapKey((k) => k + 1);
    if (!recorder.isRecording) {
      player.stop();
      await recorder.startRecording();
      return;
    }

    const { wavBlob, pcm16k, browserTranscript, hasSpeechEnergy } = await recorder.stopRecording();
    if (!browserTranscript.trim() && !hasSpeechEnergy) {
      setErrorMsg(t.voiceEmptyError);
      return;
    }

    setVoiceProcessing(true);
    setVoiceStageText(t.processingSpeech);

    const runBrowserWhisper = async () => {
      const spoken = await transcribeInBrowserWorker(pcm16k, language, (status) => {
        setVoiceStageText(
          status === 'loading_model' ? t.preparingVoiceEngine : t.processingSpeech
        );
      });
      if (!spoken.trim()) {
        setErrorMsg(t.voiceEmptyError);
        return;
      }
      await handleSendText(spoken.trim(), { modality: 'voice' });
    };

    try {
      if (browserTranscript.trim()) {
        await handleSendText(browserTranscript.trim(), { modality: 'voice' });
      } else if (serverAsrAvailable) {
        try {
          const res = await sendVoiceTurn({
            audioBlob: wavBlob,
            language,
            sessionId,
          });
          applyTurnResponse(res, 'voice', true);
        } catch (serverErr) {
          if (pcm16k.length > 0 && serverErr instanceof Error && /503|low-memory|unavailable/i.test(serverErr.message)) {
            await runBrowserWhisper();
          } else {
            throw serverErr;
          }
        }
      } else {
        await runBrowserWhisper();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t.voiceServerFailedError);
    } finally {
      setVoiceProcessing(false);
      setVoiceStageText(null);
    }
  };

  const handlePlayMessage = async (msgId: string, text: string, msgLang: SupportedLanguage) => {
    if (player.isPlaying && player.activeMessageId === msgId) {
      player.stop();
      return;
    }
    player.clearVoiceNotice();
    // Always infer language from actual script first so Telugu text NEVER routes to an English voice
    const trueLang = detectSpeechLanguageFromText(text, msgLang);
    try {
      const tts = await synthesizeVoice(text, trueLang);
      await player.playBase64OrUrl({
        messageId: msgId,
        audioBase64: tts.audioBase64,
        audioUrl: tts.audioUrl,
        mimeType: tts.mimeType,
        fallbackText: text,
        language: tts.resolvedLanguage ?? trueLang,
        voiceName: tts.voiceName,
      });
    } catch {
      await player.playBase64OrUrl({
        messageId: msgId,
        fallbackText: text,
        language: trueLang,
      });
    }
  };

  const handleReadScheme = (ev: SchemeEvaluationResult) => {
    const schemeMsgId = `scheme-${ev.schemeId}`;
    const summaryText =
      language === 'te'
        ? `${ev.schemeName.te}. ${ev.benefitAmount.te}. ${ev.benefitSummary.te}`
        : language === 'hi'
          ? `${ev.schemeName.hi}। ${ev.benefitAmount.hi}। ${ev.benefitSummary.hi}`
          : `${ev.schemeName.en}. ${ev.benefitAmount.en}. ${ev.benefitSummary.en}`;
    void handlePlayMessage(schemeMsgId, summaryText, language);
  };

  const handleRemoveProfileField = async (fieldKey: string) => {
    if (!sessionId) return;
    setLoading(true);
    try {
      const res = await updateProfilePatch({
        sessionId,
        profile: { [fieldKey]: null },
        language,
      });
      applyTurnResponse(res, 'text', false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    player.stop();
    player.clearVoiceNotice();
    setSessionId(undefined);
    setTurnState(null);
    setInputText('');
    setErrorMsg(null);
    setEditingConfirmationField(null);
    prevEligibleRef.current = 0;
  };

  const evaluations = turnState?.evaluations ?? [];
  const filteredEvaluations: SchemeEvaluationResult[] = evaluations.filter(
    (e) => e.status === activeResultTab
  );

  const profileEntries = Object.entries(turnState?.profile ?? {}).filter(
    ([, val]) => val !== undefined && val !== null
  );

  const formatFieldChipValue = (key: string, val: PrimitiveFieldValue): string => {
    const def = fieldMap.get(key);
    if (typeof val === 'boolean') {
      return val
        ? language === 'te' ? 'అవును' : language === 'hi' ? 'हाँ' : 'Yes'
        : language === 'te' ? 'కాదు' : language === 'hi' ? 'नहीं' : 'No';
    }
    if (def?.options) {
      const opt = def.options.find((o) => o.value === String(val));
      if (opt) return opt.label[language];
    }
    if (typeof val === 'number' && key.toLowerCase().includes('income')) {
      return `Rs ${val.toLocaleString('en-IN')}`;
    }
    return String(val);
  };

  const pendingConfirm = turnState?.pendingConfirmations?.[0];
  const followUp = turnState?.followUpQuestion;

  const renderVoiceNoticeBanner = () => {
    if (!player.voiceNotice) return null;
    const message =
      player.voiceNotice.code === 'missing_local_voice'
        ? player.voiceNotice.language === 'te'
          ? t.missingTeluguVoiceNotice
          : t.missingHindiVoiceNotice
        : t.playbackErrorNotice;
    return (
      <motion.div
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        className="mb-3 flex items-start gap-2.5 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-200"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <span className="flex-1 leading-relaxed">{message}</span>
        <button
          type="button"
          aria-label="Dismiss voice notice"
          onClick={() => player.clearVoiceNotice()}
          className="rounded p-0.5 hover:bg-amber-500/20"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </motion.div>
    );
  };

  const renderComposer = (largeHero = false) => {
    const inner = (
      <div
        className={`glass-panel-strong rounded-[calc(1.75rem-2px)] transition-shadow duration-300 ${
          largeHero ? 'p-3.5 shadow-composer sm:p-5' : 'rounded-2xl p-2.5 shadow-sm'
        }`}
      >
        {renderVoiceNoticeBanner()}

        {(recorder.error || errorMsg) && (
          <p className="mb-3 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-civic-ruby">
            {recorder.error === 'mic_unsupported'
              ? t.voiceUnsupportedError
              : recorder.error === 'mic_denied'
                ? t.voicePermissionError
                : recorder.error
                  ? t.voiceEmptyError
                  : errorMsg}
          </p>
        )}

        {!turnState && (voiceProcessing || loading) && !recorder.isRecording && (
          <div className="shimmer-bar mb-3 flex items-center gap-2.5 rounded-xl border border-civic-border bg-civic-sand/65 px-4 py-2.5 text-xs font-semibold text-civic-ink">
            <Loader2 className="h-4 w-4 animate-spin text-civic-saffron" />
            <span>{voiceProcessing ? voiceStageText ?? t.processingSpeech : t.checkingRules}</span>
          </div>
        )}

        <AnimatePresence>
          {recorder.isRecording && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="mb-3 flex items-center justify-between overflow-hidden rounded-xl border border-orange-400/40 bg-gradient-to-r from-orange-500/10 via-amber-400/10 to-emerald-500/10 px-4 py-2.5"
            >
              <div className="min-w-0 flex-1 pr-3">
                <p className="flex items-center gap-2 text-xs font-bold text-civic-saffron">
                  <span className="h-2 w-2 animate-ping rounded-full bg-civic-ruby" />
                  {t.recordingHint}
                </p>
                {!recorder.liveTranscript ? (
                  <p className="mt-0.5 text-[11px] text-civic-slate">{t.listeningLanguageNote}</p>
                ) : (
                  <p className="mt-0.5 truncate text-sm font-medium text-civic-ink">{recorder.liveTranscript}</p>
                )}
              </div>
              <VoiceWaveform levels={recorder.audioLevels} active={recorder.isRecording} />
            </motion.div>
          )}
        </AnimatePresence>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSendText();
          }}
          className="flex flex-col gap-3 sm:flex-row sm:items-center"
        >
          <div className="flex flex-1 items-center gap-3">
            {/* Grand Magnetic Orb Mic Button */}
            <div className="relative flex shrink-0 items-center justify-center">
              {recorder.isRecording && (
                <>
                  <span className="mic-ripple-1 pointer-events-none absolute inset-0 rounded-full bg-rose-500/40" />
                  <span className="mic-ripple-2 pointer-events-none absolute inset-0 rounded-full bg-orange-500/45" />
                </>
              )}
              <AnimatePresence>
                {micTapKey > 0 && (
                  <motion.span
                    key={micTapKey}
                    initial={{ scale: 0.75, opacity: 0.8 }}
                    animate={{ scale: 2.1, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.55, ease: 'easeOut' }}
                    className="pointer-events-none absolute inset-0 rounded-full border-2 border-civic-saffron"
                  />
                )}
              </AnimatePresence>

              <motion.button
                type="button"
                whileHover={{ scale: 1.09, y: -1 }}
                whileTap={{ scale: 0.88 }}
                transition={{ type: 'spring', stiffness: 450, damping: 18 }}
                onClick={handleVoiceToggle}
                disabled={voiceProcessing || loading}
                data-testid="voice-mic-button"
                aria-label={recorder.isRecording ? t.recordingHint : t.speakPrompt}
                className={`relative z-10 flex items-center justify-center rounded-full transition-all duration-200 ${
                  largeHero ? 'h-[52px] w-[52px]' : 'h-11 w-11'
                } ${
                  recorder.isRecording
                    ? 'bg-gradient-to-br from-rose-500 to-orange-500 text-white shadow-lg shadow-rose-500/35'
                    : 'bg-gradient-to-br from-orange-500/15 via-amber-400/15 to-emerald-500/15 text-civic-saffron ring-1 ring-civic-saffron/35 hover:from-orange-500 hover:to-amber-500 hover:text-white hover:shadow-glow'
                }`}
              >
                {recorder.isRecording ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </motion.button>
            </div>

            <input
              type="text"
              value={inputText}
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={largeHero ? t.placeholder : t.placeholderShort}
              data-testid="chat-input"
              className={`w-full bg-transparent font-medium text-civic-ink placeholder:text-civic-slate/70 focus:outline-none ${
                largeHero ? 'py-2.5 text-base sm:text-lg' : 'py-1.5 text-sm sm:text-base'
              }`}
            />
          </div>

          <motion.button
            type="submit"
            disabled={loading || voiceProcessing || !inputText.trim()}
            whileHover={{ scale: 1.03, y: -1 }}
            whileTap={{ scale: 0.95 }}
            data-testid="chat-submit"
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#0F1B33] via-[#1C3663] to-[#0D5C53] px-5 text-sm font-bold text-white shadow-md transition-all hover:from-orange-600 hover:via-amber-500 hover:to-emerald-600 hover:shadow-glow disabled:cursor-not-allowed disabled:opacity-45 dark:from-orange-500 dark:via-amber-400 dark:to-teal-400 dark:text-[#070C18]"
          >
            <span>{t.send}</span>
            <Send className="h-4 w-4" />
          </motion.button>
        </form>
      </div>
    );

    if (largeHero) {
      return (
        <div
          className={`beam-border shadow-composer transition-transform duration-300 ${
            inputFocused || recorder.isRecording ? 'beam-border-intense scale-[1.01]' : ''
          }`}
        >
          {inner}
        </div>
      );
    }
    return inner;
  };

  if (!turnState) {
    return (
      <HeroExperience
        language={language}
        schemesCount={schemesCount}
        autoSpeak={autoSpeak}
        onToggleAutoSpeak={() => {
          const next = !autoSpeak;
          setAutoSpeak(next);
          if (!next) player.stop();
        }}
        onSelectPrompt={(prompt) => void handleSendText(prompt)}
        composerSlot={renderComposer(true)}
      />
    );
  }

  const totalChecked =
    turnState.summary.eligibleCount +
    turnState.summary.needsInfoCount +
    turnState.summary.notEligibleCount +
    (turnState.summary.blockedCount ?? 0);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-10 pt-6 sm:px-8">
      <div className="grid items-start gap-7 lg:grid-cols-12">
        {/* Left Chamber: Frosted Glass Consultation Thread */}
        <section className="glass-panel-strong flex flex-col overflow-hidden rounded-3xl lg:sticky lg:top-28 lg:col-span-5 lg:max-h-[calc(100vh-8.25rem)]">
          {/* Header */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-civic-border/70 bg-gradient-to-r from-orange-500/[0.06] via-transparent to-teal-500/[0.06] px-5 py-3">
            <div className="flex items-center gap-2.5">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-civic-emerald opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-civic-emerald" />
              </span>
              <h2 className="font-display text-sm font-bold text-civic-ink sm:text-base">
                {t.navAssistant}
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              {player.isPlaying && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, scale: 0.88 }}
                  animate={{ opacity: 1, scale: 1 }}
                  whileTap={{ scale: 0.94 }}
                  data-testid="stop-voice-btn"
                  onClick={() => player.stop()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-rose-600 to-orange-500 px-2.5 py-1 text-xs font-bold text-white shadow-sm"
                >
                  <VolumeX className="h-3.5 w-3.5" />
                  <span>{t.stopVoiceGlobal}</span>
                </motion.button>
              )}

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={() => {
                  const next = !autoSpeak;
                  setAutoSpeak(next);
                  if (!next) player.stop();
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold transition-colors ${
                  autoSpeak
                    ? 'bg-civic-saffron/15 text-civic-saffron'
                    : 'text-civic-slate hover:bg-civic-sand hover:text-civic-ink'
                }`}
              >
                {autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span>{t.autoSpeakLabel}</span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.94 }}
                onClick={handleReset}
                className="inline-flex items-center gap-1 rounded-lg border border-civic-border bg-civic-paper/80 px-2.5 py-1 text-xs font-semibold text-civic-slate transition-colors hover:border-civic-saffron/50 hover:text-civic-ink"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.resetSession}</span>
              </motion.button>
            </div>
          </div>

          {/* Verified Profile Details */}
          {profileEntries.length > 0 && (
            <div className="civic-scroll max-h-24 shrink-0 overflow-y-auto border-b border-civic-border/60 bg-civic-sand/40 px-4 py-2.5">
              <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-civic-slate">
                <UserCheck className="h-3.5 w-3.5 text-civic-saffron" />
                <span>{t.profileTitle}</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {profileEntries.map(([key, val]) => {
                  const label = fieldMap.get(key)?.label[language] ?? key;
                  return (
                    <motion.span
                      key={key}
                      layout
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
                      className="inline-flex items-center gap-1 rounded-lg border border-civic-border bg-civic-paper/90 px-2.5 py-1 text-xs shadow-sm"
                    >
                      <span className="text-civic-slate">{label}:</span>
                      <span className="font-bold text-civic-ink">
                        {formatFieldChipValue(key, val as PrimitiveFieldValue)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${label}`}
                        onClick={() => handleRemoveProfileField(key)}
                        className="ml-0.5 rounded p-0.5 text-civic-slate transition-colors hover:bg-rose-500/15 hover:text-civic-ruby"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </motion.span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Conversation Messages */}
          <div
            ref={chatScrollRef}
            aria-live="polite"
            aria-relevant="additions"
            className="civic-scroll min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5"
            style={{ minHeight: '160px' }}
          >
            <AnimatePresence initial={false}>
              {turnState.messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isMsgPlaying = player.isPlaying && player.activeMessageId === msg.id;
                const msgTrueLang = detectSpeechLanguageFromText(msg.text, msg.language);

                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 14, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 26 }}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                        isUser
                          ? 'rounded-br-sm bg-gradient-to-br from-[#0F1B33] via-[#1B335E] to-[#0D4D4A] text-white dark:from-orange-500 dark:via-amber-500 dark:to-teal-500 dark:text-[#070C18] dark:font-medium'
                          : 'rounded-bl-sm border border-civic-border/90 border-l-[3px] border-l-civic-emerald bg-civic-paper/90 text-civic-ink'
                      }`}
                    >
                      <p className="whitespace-pre-line">{msg.text}</p>
                      {!isUser && (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-civic-border/60 pt-2">
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-civic-slate">
                            <ShieldCheck className="h-3 w-3 text-civic-emerald" />
                            {turnState.nluProvider?.includes('bedrock')
                              ? t.bedrockEngine
                              : t.verifiedEngine}
                          </span>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            onClick={() => handlePlayMessage(msg.id, msg.text, msg.language)}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition-all ${
                              isMsgPlaying
                                ? 'border-rose-500/40 bg-rose-500/10 text-civic-ruby'
                                : 'border-civic-border bg-civic-sand/60 text-civic-ink hover:border-civic-saffron hover:bg-civic-saffron/10 hover:text-civic-saffron'
                            }`}
                          >
                            {isMsgPlaying ? (
                              <>
                                <VolumeX className="h-3.5 w-3.5" />
                                <span>{t.stopAudio}</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="h-3.5 w-3.5" />
                                <span>{t.playAudio}</span>
                                <span className="rounded bg-civic-paper px-1 py-[1px] text-[10px] font-extrabold text-civic-slate">
                                  {LANG_LABEL[msgTrueLang]}
                                </span>
                              </>
                            )}
                          </motion.button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {(loading || voiceProcessing) && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="shimmer-bar inline-flex items-center gap-2.5 rounded-xl border border-civic-border bg-civic-sand/65 px-3.5 py-2 text-xs font-semibold text-civic-ink"
              >
                <Loader2 className="h-4 w-4 animate-spin text-civic-saffron" />
                <span>{voiceProcessing ? voiceStageText ?? t.processingSpeech : t.checkingRules}</span>
              </motion.div>
            )}
          </div>

          {/* Critical Number / Read-Back Confirmation Card */}
          <AnimatePresence>
            {pendingConfirm && (
              <motion.div
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98 }}
                className="mx-4 mb-3 rounded-2xl border border-orange-400/50 bg-gradient-to-br from-orange-500/[0.12] via-amber-400/10 to-civic-paper/90 p-4 shadow-glow"
              >
                <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.12em] text-civic-saffron">
                  <Sparkles className="h-3.5 w-3.5" />
                  {t.confirmHeading}
                </p>
                <p className="mt-1.5 text-sm font-bold text-civic-ink">
                  {pendingConfirm.prompt[language]}
                </p>

                {editingConfirmationField === pendingConfirm.field ? (
                  <div className="mt-3 flex items-center gap-2">
                    <input
                      type="text"
                      value={correctionInput}
                      onChange={(e) => setCorrectionInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          const raw = correctionInput.trim();
                          if (!raw) return;
                          const def = fieldMap.get(pendingConfirm.field);
                          const parsedVal =
                            def?.type === 'number' && !Number.isNaN(Number(raw)) ? Number(raw) : raw;
                          void handleSendText(raw, {
                            confirmations: [
                              {
                                field: pendingConfirm.field,
                                accepted: false,
                                correctedValue: parsedVal,
                              },
                            ],
                          });
                        }
                      }}
                      placeholder={t.enterExactValue}
                      className="flex-1 rounded-xl border border-civic-border bg-civic-paper px-3 py-2 text-sm font-medium text-civic-ink outline-none focus:border-civic-saffron"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const raw = correctionInput.trim();
                        if (!raw) return;
                        const def = fieldMap.get(pendingConfirm.field);
                        const parsedVal =
                          def?.type === 'number' && !Number.isNaN(Number(raw)) ? Number(raw) : raw;
                        void handleSendText(raw, {
                          confirmations: [
                            {
                              field: pendingConfirm.field,
                              accepted: false,
                              correctedValue: parsedVal,
                            },
                          ],
                        });
                      }}
                      className="rounded-xl bg-civic-ink px-4 py-2 text-xs font-bold text-white hover:bg-civic-saffron"
                    >
                      {t.saveCorrection}
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.03 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() =>
                        void handleSendText(t.confirmYes, {
                          confirmations: [{ field: pendingConfirm.field, accepted: true }],
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 px-4 py-2 text-xs font-bold text-white shadow-glow-emerald"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {t.confirmYes}
                    </motion.button>
                    <motion.button
                      type="button"
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => {
                        setEditingConfirmationField(pendingConfirm.field);
                        setCorrectionInput(String(pendingConfirm.proposedValue));
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-civic-border bg-civic-paper px-4 py-2 text-xs font-bold text-civic-ink transition-colors hover:border-civic-saffron hover:text-civic-saffron"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      {t.confirmEdit}
                    </motion.button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Quick Follow-Up Chips */}
          {followUp?.options && followUp.options.length > 0 && !pendingConfirm && (
            <div className="shrink-0 border-t border-civic-border/60 bg-civic-sand/35 px-4 py-2">
              <div className="flex flex-wrap gap-1.5">
                {followUp.options.map((opt) => (
                  <motion.button
                    key={opt.value}
                    type="button"
                    whileHover={{ y: -1.5, scale: 1.03 }}
                    whileTap={{ scale: 0.94 }}
                    onClick={() => {
                      const def = fieldMap.get(followUp.field);
                      const typedVal: PrimitiveFieldValue =
                        def?.type === 'boolean' ? opt.value === 'true' : opt.value;
                      void handleSendText(opt.label, {
                        profilePatch: { [followUp.field]: typedVal },
                      });
                    }}
                    className="rounded-lg border border-civic-border bg-civic-paper/90 px-3 py-1.5 text-xs font-semibold text-civic-ink shadow-sm transition-all hover:border-civic-saffron hover:bg-civic-saffron/10 hover:text-civic-saffron"
                  >
                    {opt.label}
                  </motion.button>
                ))}
              </div>
            </div>
          )}

          {/* Live Voice Playback Equalizer Strip */}
          <AnimatePresence>
            {player.isPlaying && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="flex items-center justify-between gap-2 border-t border-emerald-500/25 bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-orange-500/10 px-4 py-2"
              >
                <div className="flex min-w-0 items-center gap-2 text-xs font-bold text-civic-ink">
                  <VoiceWaveform levels={[0.45, 0.9, 0.65, 1, 0.55, 0.82]} active tone="emerald" />
                  <div className="min-w-0">
                    <p className="truncate">{t.speakingNow}</p>
                    <p className="truncate text-[10px] font-semibold text-civic-emerald">
                      {LANG_LABEL[player.activeLanguage]} {player.activeVoiceLabel ? `· ${player.activeVoiceLabel}` : ''}
                    </p>
                  </div>
                </div>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => player.stop()}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-civic-ruby px-3 py-1.5 text-xs font-bold text-white shadow-sm"
                >
                  <VolumeX className="h-3.5 w-3.5" />
                  <span>{t.stopVoiceGlobal}</span>
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Docked Composer */}
          <div className="shrink-0 border-t border-civic-border/70 p-3">{renderComposer(false)}</div>
        </section>

        {/* Right Stage: Eligibility Results Command Center */}
        <section className="relative space-y-5 lg:col-span-7">
          <ConfettiBurst triggerKey={celebrationKey} />

          {pendingConfirm ? (
            <motion.div
              initial={{ opacity: 0, y: 14, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              className="glass-panel-strong relative overflow-hidden rounded-3xl border border-orange-400/35 p-8 shadow-glow sm:p-10"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-gradient-to-br from-orange-500/20 to-amber-400/15 blur-3xl"
              />
              <div className="relative z-10 space-y-4">
                <div className="inline-flex items-center gap-2 rounded-full bg-civic-saffron/[0.12] px-3.5 py-1 text-xs font-extrabold uppercase tracking-[0.12em] text-civic-saffron">
                  <Sparkles className="h-3.5 w-3.5" />
                  {t.confirmHeading}
                </div>
                <h2 className="font-display text-2xl font-extrabold text-civic-ink sm:text-3xl">
                  {t.waitingVerificationTitle}
                </h2>
                <p className="max-w-xl text-sm leading-relaxed text-civic-slate sm:text-base">
                  {t.waitingVerificationDesc}
                </p>
                <div className="rounded-2xl border border-orange-400/35 bg-civic-paper/85 p-5 text-base font-bold text-civic-ink shadow-sm">
                  {pendingConfirm.prompt[language]}
                </div>
              </div>
            </motion.div>
          ) : (
            <>
              {/* Animated Eligibility Snapshot Banner */}
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="glass-panel relative overflow-hidden rounded-3xl p-5 sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <h2 className="font-display text-xl font-extrabold text-civic-ink sm:text-2xl">
                      {t.summaryTitle}
                    </h2>
                    <p className="text-xs text-civic-slate sm:text-sm">
                      {t.resultsReadySubtitle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="no-print inline-flex items-center gap-1.5 rounded-xl border border-civic-border bg-civic-paper/85 px-3.5 py-2 text-xs font-bold text-civic-ink shadow-sm transition-all hover:border-civic-saffron hover:text-civic-saffron"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>{t.printReportLabel}</span>
                  </button>
                </div>

                {/* Mini Progress Distribution Bar */}
                {totalChecked > 0 && (
                  <div className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-civic-sand">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${(turnState.summary.eligibleCount / totalChecked) * 100}%` }}
                      transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full bg-gradient-to-r from-emerald-500 to-teal-400"
                    />
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${(turnState.summary.needsInfoCount / totalChecked) * 100}%` }}
                      transition={{ duration: 0.7, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full bg-gradient-to-r from-amber-400 to-orange-400"
                    />
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${(turnState.summary.notEligibleCount / totalChecked) * 100}%` }}
                      transition={{ duration: 0.7, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full bg-gradient-to-r from-rose-400 to-red-500"
                    />
                  </div>
                )}

                {/* Segmented Pill Result Tabs */}
                <div className="mt-5 flex flex-wrap gap-2">
                  {(
                    [
                      {
                        status: 'eligible' as const,
                        label: t.tabEligible,
                        count: turnState.summary.eligibleCount,
                        dotColor: 'bg-civic-emerald',
                        activeBg: 'from-emerald-600 to-teal-500',
                      },
                      {
                        status: 'needs_more_info' as const,
                        label: t.tabNeedsInfo,
                        count: turnState.summary.needsInfoCount,
                        dotColor: 'bg-amber-500',
                        activeBg: 'from-amber-500 to-orange-500',
                      },
                      {
                        status: 'not_eligible' as const,
                        label: t.tabNotEligible,
                        count: turnState.summary.notEligibleCount,
                        dotColor: 'bg-civic-ruby',
                        activeBg: 'from-rose-600 to-red-500',
                      },
                      ...((turnState.summary.blockedCount ?? 0) > 0
                        ? [
                            {
                              status: 'blocked_unverified' as const,
                              label: t.tabBlocked,
                              count: turnState.summary.blockedCount,
                              dotColor: 'bg-slate-500',
                              activeBg: 'from-slate-600 to-slate-500',
                            },
                          ]
                        : []),
                    ]
                  ).map((tab) => {
                    const isActive = activeResultTab === tab.status;
                    return (
                      <button
                        key={tab.status}
                        type="button"
                        data-testid={`result-tab-${tab.status}`}
                        onClick={() => setActiveResultTab(tab.status)}
                        className={`relative inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-all sm:text-sm ${
                          isActive
                            ? 'border-transparent text-white shadow-md'
                            : 'border-civic-border bg-civic-paper/75 text-civic-slate hover:border-civic-ink/25 hover:text-civic-ink'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="resultTabPill"
                            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                            className={`absolute inset-0 rounded-xl bg-gradient-to-r ${tab.activeBg}`}
                          />
                        )}
                        <span className={`relative z-10 h-2 w-2 rounded-full ${isActive ? 'bg-white' : tab.dotColor}`} />
                        <span className="relative z-10">{tab.label}</span>
                        <span
                          className={`relative z-10 rounded-md px-2 py-0.5 text-xs font-extrabold ${
                            isActive ? 'bg-white/25 text-white' : 'bg-civic-sand text-civic-ink'
                          }`}
                        >
                          <CountUp value={tab.count} duration={0.45} />
                        </span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>

              {/* Result Cards */}
              <div className="space-y-4">
                {filteredEvaluations.length === 0 ? (
                  <div className="glass-panel rounded-3xl border-dashed p-12 text-center text-sm font-medium text-civic-slate">
                    {activeResultTab === 'eligible'
                      ? t.emptyEligible
                      : activeResultTab === 'needs_more_info'
                        ? t.emptyNeedsInfo
                        : activeResultTab === 'blocked_unverified'
                          ? t.emptyBlocked
                          : t.emptyNotEligible}
                  </div>
                ) : (
                  <AnimatePresence mode="popLayout">
                    {filteredEvaluations.map((ev, idx) => (
                      <SchemeResultCard
                        key={ev.schemeId}
                        evaluation={ev}
                        language={language}
                        fieldMap={fieldMap}
                        index={idx}
                        isSpeaking={player.isPlaying && player.activeMessageId === `scheme-${ev.schemeId}`}
                        onReadAloud={() => handleReadScheme(ev)}
                      />
                    ))}
                  </AnimatePresence>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
