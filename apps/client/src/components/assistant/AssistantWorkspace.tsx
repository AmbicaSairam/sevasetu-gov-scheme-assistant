import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  Edit3,
  Loader2,
  Mic,
  MicOff,
  Printer,
  RotateCcw,
  Send,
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
import { useAudioPlayer } from '../../hooks/useAudioPlayer.ts';
import { useVoiceRecorder } from '../../hooks/useVoiceRecorder.ts';
import { UI_STRINGS } from '../../i18n/translations.ts';
import {
  sendChatTurn,
  sendVoiceTurn,
  synthesizeVoice,
  updateProfilePatch,
} from '../../services/api.ts';
import { transcribeInBrowserWorker } from '../../services/browserAsr.ts';
import { SchemeResultCard } from './SchemeResultCard.tsx';
import { VoiceWaveform } from './VoiceWaveform.tsx';

interface AssistantWorkspaceProps {
  language: SupportedLanguage;
  onLanguageDetected: (lang: SupportedLanguage) => void;
  fieldDefinitions: FieldDefinition[];
  serverAsrAvailable?: boolean;
}

function handleSurfaceMouseMove(e: MouseEvent<HTMLElement>) {
  const rect = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
  e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
}

export function AssistantWorkspace({
  language,
  onLanguageDetected,
  fieldDefinitions,
  serverAsrAvailable = true,
}: AssistantWorkspaceProps) {
  const t = UI_STRINGS[language];
  const fieldMap = useMemo(
    () => new Map(fieldDefinitions.map((f) => [f.key, f])),
    [fieldDefinitions]
  );

  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [voiceProcessing, setVoiceProcessing] = useState(false);
  const [voiceStageText, setVoiceStageText] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [micTapKey, setMicTapKey] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [turnState, setTurnState] = useState<ChatTurnResponse | null>(null);
  const [activeResultTab, setActiveResultTab] = useState<EligibilityStatus>('eligible');

  const [editingConfirmationField, setEditingConfirmationField] = useState<string | null>(null);
  const [correctionInput, setCorrectionInput] = useState('');

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const recorder = useVoiceRecorder(language);
  const player = useAudioPlayer();

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turnState?.messages.length, loading]);

  const applyTurnResponse = (
    res: ChatTurnResponse,
    modality: 'text' | 'voice' = 'text',
    allowVoicePlayback = true
  ) => {
    setSessionId(res.sessionId);
    setTurnState(res);
    setEditingConfirmationField(null);
    setCorrectionInput('');

    if (res.language && res.language !== language) {
      onLanguageDetected(res.language);
    }

    if (res.summary.eligibleCount > 0) {
      setActiveResultTab('eligible');
    } else if (res.summary.needsInfoCount > 0) {
      setActiveResultTab('needs_more_info');
    } else {
      setActiveResultTab('not_eligible');
    }

    const verificationPending = res.pendingConfirmations.length > 0;
    if (verificationPending) {
      // Never speak aloud while asking for verification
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
          language: res.language,
        });
      } else {
        void synthesizeVoice(res.replyText, res.language)
          .then((tts) =>
            player.playBase64OrUrl({
              messageId: lastMsgId,
              audioBase64: tts.audioBase64,
              audioUrl: tts.audioUrl,
              mimeType: tts.mimeType,
              fallbackText: res.replyText,
              language: res.language,
            })
          )
          .catch(() =>
            player.playBase64OrUrl({
              messageId: lastMsgId,
              fallbackText: res.replyText,
              language: res.language,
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
          // If server Whisper is unavailable in constrained RAM mode, fall back cleanly to browser WASM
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

  const handlePlayMessage = async (msgId: string, text: string, lang: SupportedLanguage) => {
    if (player.isPlaying && player.activeMessageId === msgId) {
      player.stop();
      return;
    }
    try {
      const tts = await synthesizeVoice(text, lang);
      await player.playBase64OrUrl({
        messageId: msgId,
        audioBase64: tts.audioBase64,
        audioUrl: tts.audioUrl,
        mimeType: tts.mimeType,
        fallbackText: text,
        language: lang,
      });
    } catch {
      await player.playBase64OrUrl({
        messageId: msgId,
        fallbackText: text,
        language: lang,
      });
    }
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
    setSessionId(undefined);
    setTurnState(null);
    setInputText('');
    setErrorMsg(null);
    setEditingConfirmationField(null);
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
      return val ? (language === 'te' ? 'అవును' : language === 'hi' ? 'हाँ' : 'Yes') : language === 'te' ? 'కాదు' : language === 'hi' ? 'नहीं' : 'No';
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

  // Reusable tactile Voice + Text Composer block
  const renderComposer = (largeHero = false) => (
    <div
      onMouseMove={handleSurfaceMouseMove}
      className={`spotlight-surface rounded-2xl border border-civic-border bg-white transition-all duration-200 focus-within:border-civic-saffron/60 focus-within:shadow-composer ${
        largeHero ? 'p-4 shadow-composer sm:p-5' : 'p-3 shadow-sm'
      }`}
    >
      {(recorder.error || errorMsg) && (
        <p className="mb-3 rounded-xl bg-red-50 px-3.5 py-2 text-xs font-medium text-civic-ruby">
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
        <p className="mb-3 flex items-center gap-2 rounded-xl border border-civic-border bg-civic-cream/70 px-3.5 py-2 text-xs font-medium text-civic-slate">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-civic-saffron" />
          <span>{voiceProcessing ? voiceStageText ?? t.processingSpeech : t.checkingRules}</span>
        </p>
      )}

      <AnimatePresence>
        {recorder.isRecording && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="mb-3 flex items-center justify-between overflow-hidden rounded-xl border border-orange-200 bg-orange-50/75 px-4 py-2.5"
          >
            <div className="min-w-0 flex-1 pr-3">
              <p className="text-xs font-semibold text-civic-saffron">{t.recordingHint}</p>
              {!recorder.liveTranscript ? (
                <p className="mt-0.5 text-[11px] text-civic-slate">{t.listeningLanguageNote}</p>
              ) : (
                <p className="mt-0.5 truncate text-sm text-civic-ink">{recorder.liveTranscript}</p>
              )}
            </div>
            <VoiceWaveform levels={recorder.audioLevels} active={recorder.isRecording} />
          </motion.div>
        )}
      </AnimatePresence>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendText();
        }}
        className="flex flex-col gap-3 sm:flex-row sm:items-center"
      >
        <div className="flex flex-1 items-center gap-3">
          {/* Magnetic Tactile Mic Button with Tap Ripple */}
          <div className="relative flex items-center justify-center">
            {recorder.isRecording && (
              <>
                <span className="mic-ripple-1 pointer-events-none absolute inset-0 rounded-full bg-civic-ruby/35" />
                <span className="mic-ripple-2 pointer-events-none absolute inset-0 rounded-full bg-civic-saffron/40" />
              </>
            )}
            <AnimatePresence>
              {micTapKey > 0 && (
                <motion.span
                  key={micTapKey}
                  initial={{ scale: 0.8, opacity: 0.7 }}
                  animate={{ scale: 1.9, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.5, ease: 'easeOut' }}
                  className="pointer-events-none absolute inset-0 rounded-full border-2 border-civic-saffron"
                />
              )}
            </AnimatePresence>

            <motion.button
              type="button"
              whileHover={{ scale: 1.07, y: -1 }}
              whileTap={{ scale: 0.88 }}
              transition={{ type: 'spring', stiffness: 450, damping: 20 }}
              onClick={handleVoiceToggle}
              disabled={voiceProcessing || loading}
              data-testid="voice-mic-button"
              aria-label={recorder.isRecording ? t.recordingHint : t.speakPrompt}
              className={`relative z-10 flex items-center justify-center rounded-full transition-colors duration-200 ${
                largeHero ? 'h-12 w-12' : 'h-11 w-11'
              } ${
                recorder.isRecording
                  ? 'bg-civic-ruby text-white shadow-lg shadow-red-500/25'
                  : 'bg-civic-sand text-civic-ink ring-1 ring-civic-border hover:bg-orange-50 hover:text-civic-saffron hover:ring-civic-saffron/50'
              }`}
            >
              {recorder.isRecording ? (
                <MicOff className="h-5 w-5" />
              ) : (
                <Mic className="h-5 w-5" />
              )}
            </motion.button>
          </div>

          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder={t.placeholder}
            data-testid="chat-input"
            className={`w-full bg-transparent text-civic-ink placeholder:text-civic-slate/75 focus:outline-none ${
              largeHero ? 'py-2 text-base' : 'py-1.5 text-sm sm:text-base'
            }`}
          />
        </div>

        <motion.button
          type="submit"
          disabled={loading || voiceProcessing || !inputText.trim()}
          whileHover={{ scale: 1.02, y: -1 }}
          whileTap={{ scale: 0.96 }}
          data-testid="chat-submit"
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-civic-ink px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-civic-saffron disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>{t.send}</span>
          <Send className="h-4 w-4" />
        </motion.button>
      </form>
    </div>
  );

  // Focused, Breathable Entry Screen before first turn
  if (!turnState) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-16">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="space-y-8"
        >
          <div className="space-y-4">
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-civic-saffron">
              {t.eyebrowJurisdictions}
            </p>
            <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-tight text-civic-ink sm:text-5xl">
              {t.heroTitle}
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-civic-slate sm:text-lg">
              {t.heroSubtitle}
            </p>
          </div>

          {renderComposer(true)}

          <p className="text-center text-xs font-medium text-civic-slate">{t.privacyNotice}</p>

          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-civic-slate">
                {t.starterTitle}
              </p>
              <button
                type="button"
                onClick={() => setAutoSpeak((v) => !v)}
                className={`inline-flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                  autoSpeak ? 'text-civic-saffron' : 'text-civic-slate hover:text-civic-ink'
                }`}
              >
                {autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span>{t.autoSpeakLabel}</span>
              </button>
            </div>

            <div className="divide-y divide-civic-border/80 rounded-2xl border border-civic-border bg-white/85">
              {t.starters.map((starter, idx) => (
                <motion.button
                  key={idx}
                  type="button"
                  whileHover={{ x: 4 }}
                  whileTap={{ scale: 0.995 }}
                  onClick={() => handleSendText(starter.prompt)}
                  className="group flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-civic-cream/70"
                >
                  <div className="min-w-0 flex-1">
                    <span className="text-sm font-semibold text-civic-ink group-hover:text-civic-saffron">
                      {starter.label}
                    </span>
                    <p className="mt-0.5 truncate text-xs text-civic-slate sm:text-sm">
                      {starter.prompt}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-civic-slate transition-transform duration-200 group-hover:translate-x-1 group-hover:text-civic-saffron" />
                </motion.button>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  // Asymmetric 5 / 7 Consultation & Results Workspace
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8">
      <div className="grid items-start gap-8 lg:grid-cols-12">
        {/* Left Column: Conversation Thread + Inline Verified Details + Composer */}
        <section className="flex flex-col rounded-2xl border border-civic-border bg-white shadow-card lg:sticky lg:top-24 lg:col-span-5">
          {/* Header bar */}
          <div className="flex items-center justify-between border-b border-civic-border/80 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-civic-emerald" />
              <h2 className="font-display text-base font-bold text-civic-ink">
                {t.navAssistant}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              {player.isPlaying && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  whileTap={{ scale: 0.94 }}
                  data-testid="stop-voice-btn"
                  onClick={() => player.stop()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-civic-ruby px-2.5 py-1 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-red-800"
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
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  autoSpeak
                    ? 'bg-orange-50 text-civic-saffron'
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
                className="inline-flex items-center gap-1 rounded-lg border border-civic-border px-2.5 py-1 text-xs font-semibold text-civic-slate transition-colors hover:border-civic-ink/30 hover:text-civic-ink"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t.resetSession}</span>
              </motion.button>
            </div>
          </div>

          {/* Extracted Citizen Details Strip */}
          {profileEntries.length > 0 && (
            <div className="border-b border-civic-border/70 bg-civic-cream/55 px-5 py-3">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-civic-slate">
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
                      initial={{ opacity: 0, scale: 0.92 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="inline-flex items-center gap-1 rounded-md border border-civic-border bg-white px-2.5 py-1 text-xs"
                    >
                      <span className="text-civic-slate">{label}:</span>
                      <span className="font-semibold text-civic-ink">
                        {formatFieldChipValue(key, val as PrimitiveFieldValue)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${label}`}
                        onClick={() => handleRemoveProfileField(key)}
                        className="ml-0.5 rounded p-0.5 text-civic-slate transition-colors hover:bg-red-50 hover:text-civic-ruby"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </motion.span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Messages */}
          <div
            aria-live="polite"
            aria-relevant="additions"
            className="civic-scroll flex-1 space-y-4 overflow-y-auto p-5"
            style={{ maxHeight: '420px', minHeight: '260px' }}
          >
            <AnimatePresence initial={false}>
              {turnState.messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isMsgPlaying = player.isPlaying && player.activeMessageId === msg.id;

                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 360, damping: 28 }}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        isUser
                          ? 'rounded-br-sm bg-civic-ink text-white'
                          : 'rounded-bl-sm border border-civic-border bg-civic-cream/70 text-civic-ink'
                      }`}
                    >
                      <p className="whitespace-pre-line">{msg.text}</p>
                      {!isUser && (
                        <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-civic-border/60 pt-2">
                          <span className="text-[11px] font-medium text-civic-slate">
                            {turnState.nluProvider?.includes('bedrock')
                              ? t.bedrockEngine
                              : t.verifiedEngine}
                          </span>
                          <motion.button
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            onClick={() => handlePlayMessage(msg.id, msg.text, msg.language)}
                            className="inline-flex items-center gap-1 rounded-md border border-civic-border bg-white px-2.5 py-1 text-xs font-semibold text-civic-ink transition-colors hover:border-civic-saffron hover:text-civic-saffron"
                          >
                            {isMsgPlaying ? (
                              <>
                                <VolumeX className="h-3 w-3 text-civic-ruby" />
                                <span className="text-civic-ruby">{t.stopAudio}</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="h-3 w-3" />
                                <span>{t.playAudio}</span>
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
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex items-center gap-2 text-xs font-medium text-civic-slate"
              >
                <Loader2 className="h-4 w-4 animate-spin text-civic-saffron" />
                <span>{voiceProcessing ? voiceStageText ?? t.processingSpeech : t.checkingRules}</span>
              </motion.div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Speech / Critical Number Confirmation Banner */}
          <AnimatePresence>
            {pendingConfirm && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                className="mx-4 mb-3 rounded-xl border border-orange-200 bg-orange-50/90 p-3.5"
              >
                <p className="text-[11px] font-bold uppercase tracking-wider text-civic-saffron">
                  {t.confirmHeading}
                </p>
                <p className="mt-1 text-sm font-semibold text-civic-ink">
                  {pendingConfirm.prompt[language]}
                </p>

                {editingConfirmationField === pendingConfirm.field ? (
                  <div className="mt-2.5 flex items-center gap-2">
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
                          handleSendText(raw, {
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
                      className="flex-1 rounded-lg border border-civic-border bg-white px-3 py-1.5 text-sm outline-none focus:border-civic-saffron"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const raw = correctionInput.trim();
                        if (!raw) return;
                        const def = fieldMap.get(pendingConfirm.field);
                        const parsedVal = def?.type === 'number' && !Number.isNaN(Number(raw)) ? Number(raw) : raw;
                        handleSendText(raw, {
                          confirmations: [
                            {
                              field: pendingConfirm.field,
                              accepted: false,
                              correctedValue: parsedVal,
                            },
                          ],
                        });
                      }}
                      className="rounded-lg bg-civic-ink px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-civic-saffron"
                    >
                      {t.saveCorrection}
                    </button>
                  </div>
                ) : (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() =>
                        handleSendText(t.confirmYes, {
                          confirmations: [{ field: pendingConfirm.field, accepted: true }],
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-civic-emerald px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-800"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {t.confirmYes}
                    </motion.button>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      onClick={() => {
                        setEditingConfirmationField(pendingConfirm.field);
                        setCorrectionInput(String(pendingConfirm.proposedValue));
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-civic-border bg-white px-3.5 py-1.5 text-xs font-semibold text-civic-ink transition-colors hover:border-civic-saffron hover:text-civic-saffron"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      {t.confirmEdit}
                    </motion.button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Quick Follow-Up Options */}
          {followUp?.options && followUp.options.length > 0 && !pendingConfirm && (
            <div className="border-t border-civic-border/60 bg-civic-cream/40 px-4 py-2.5">
              <div className="flex flex-wrap gap-2">
                {followUp.options.map((opt) => (
                  <motion.button
                    key={opt.value}
                    type="button"
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => {
                      const def = fieldMap.get(followUp.field);
                      const typedVal: PrimitiveFieldValue =
                        def?.type === 'boolean' ? opt.value === 'true' : opt.value;
                      handleSendText(opt.label, {
                        profilePatch: { [followUp.field]: typedVal },
                      });
                    }}
                    className="rounded-lg border border-civic-border bg-white px-3 py-1.5 text-xs font-semibold text-civic-ink shadow-sm transition-colors hover:border-civic-saffron hover:bg-orange-50 hover:text-civic-saffron"
                  >
                    {opt.label}
                  </motion.button>
                ))}
              </div>
            </div>
          )}

          {/* Active Voice Playback Control Bar */}
          <AnimatePresence>
            {player.isPlaying && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="flex items-center justify-between border-t border-red-200 bg-red-50/80 px-4 py-2"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-civic-ruby">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-civic-ruby" />
                  <span>{t.speakingNow}</span>
                </div>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={() => player.stop()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-civic-ruby px-3 py-1 text-xs font-semibold text-white shadow-sm hover:bg-red-800"
                >
                  <VolumeX className="h-3.5 w-3.5" />
                  <span>{t.stopVoiceGlobal}</span>
                </motion.button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Docked Composer */}
          <div className="border-t border-civic-border/80 p-3">{renderComposer(false)}</div>
        </section>

        {/* Right Column: Spacious Eligibility Findings with Underline Tabs (held until verification completes) */}
        <section className="space-y-5 lg:col-span-7">
          {pendingConfirm ? (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border border-orange-200 bg-white p-8 shadow-card"
            >
              <p className="text-xs font-bold uppercase tracking-wider text-civic-saffron">
                {t.confirmHeading}
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold text-civic-ink">
                {t.waitingVerificationTitle}
              </h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-civic-slate">
                {t.waitingVerificationDesc}
              </p>
              <div className="mt-5 rounded-xl border border-civic-border bg-civic-cream/70 p-4 text-sm font-semibold text-civic-ink">
                {pendingConfirm.prompt[language]}
              </div>
            </motion.div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-civic-border">
                <div className="flex flex-wrap items-center gap-6">
                  {(
                    [
                      {
                        status: 'eligible' as const,
                        label: t.tabEligible,
                        count: turnState.summary.eligibleCount,
                        dotColor: 'bg-civic-emerald',
                      },
                      {
                        status: 'needs_more_info' as const,
                        label: t.tabNeedsInfo,
                        count: turnState.summary.needsInfoCount,
                        dotColor: 'bg-amber-500',
                      },
                      {
                        status: 'not_eligible' as const,
                        label: t.tabNotEligible,
                        count: turnState.summary.notEligibleCount,
                        dotColor: 'bg-civic-ruby',
                      },
                      ...((turnState.summary.blockedCount ?? 0) > 0
                        ? [
                            {
                              status: 'blocked_unverified' as const,
                              label: t.tabBlocked,
                              count: turnState.summary.blockedCount,
                              dotColor: 'bg-slate-500',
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
                        className={`relative flex items-center gap-2 pb-3.5 text-sm font-semibold transition-colors ${
                          isActive ? 'text-civic-ink' : 'text-civic-slate hover:text-civic-ink'
                        }`}
                      >
                        <span className={`h-2 w-2 rounded-full ${tab.dotColor}`} />
                        <span>{tab.label}</span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                            isActive ? 'bg-civic-ink text-white' : 'bg-civic-sand text-civic-slate'
                          }`}
                        >
                          {tab.count}
                        </span>
                        {isActive && (
                          <motion.span
                            layoutId="resultTabUnderline"
                            transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                            className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-civic-ink"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="no-print mb-2 inline-flex items-center gap-1.5 rounded-lg border border-civic-border bg-white px-3 py-1.5 text-xs font-semibold text-civic-ink transition-colors hover:border-civic-saffron hover:text-civic-saffron"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t.printReportLabel}</span>
                </button>
              </div>

              <div className="space-y-4">
                {filteredEvaluations.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-civic-border bg-white/70 p-10 text-center text-sm text-civic-slate">
                    {activeResultTab === 'eligible'
                      ? t.emptyEligible
                      : activeResultTab === 'needs_more_info'
                        ? t.emptyNeedsInfo
                        : activeResultTab === 'blocked_unverified'
                          ? t.emptyBlocked
                          : t.emptyNotEligible}
                  </div>
                ) : (
                  filteredEvaluations.map((ev, idx) => (
                    <SchemeResultCard
                      key={ev.schemeId}
                      evaluation={ev}
                      language={language}
                      fieldMap={fieldMap}
                      index={idx}
                    />
                  ))
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
