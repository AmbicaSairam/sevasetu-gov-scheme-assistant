import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Check,
  Edit3,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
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
import { useAudioPlayer } from '../../hooks/useAudioPlayer.ts';
import { useVoiceRecorder } from '../../hooks/useVoiceRecorder.ts';
import { UI_STRINGS } from '../../i18n/translations.ts';
import {
  sendChatTurn,
  sendVoiceTurn,
  synthesizeVoice,
  updateProfilePatch,
} from '../../services/api.ts';
import { SchemeResultCard } from './SchemeResultCard.tsx';
import { VoiceWaveform } from './VoiceWaveform.tsx';

interface AssistantWorkspaceProps {
  language: SupportedLanguage;
  onLanguageDetected: (lang: SupportedLanguage) => void;
  fieldDefinitions: FieldDefinition[];
}

export function AssistantWorkspace({
  language,
  onLanguageDetected,
  fieldDefinitions,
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
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [turnState, setTurnState] = useState<ChatTurnResponse | null>(null);
  const [activeResultTab, setActiveResultTab] = useState<EligibilityStatus>('eligible');

  // Confirmation inline edit state
  const [editingConfirmationField, setEditingConfirmationField] = useState<string | null>(null);
  const [correctionInput, setCorrectionInput] = useState('');

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const recorder = useVoiceRecorder(language);
  const player = useAudioPlayer();

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turnState?.messages.length, loading]);

  const applyTurnResponse = (res: ChatTurnResponse, shouldSpeak = autoSpeak) => {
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

    try {
      const res = await sendChatTurn({
        sessionId,
        message: clean,
        language,
        inputModality: extraOptions?.modality ?? 'text',
        profilePatch: extraOptions?.profilePatch,
        confirmations: extraOptions?.confirmations,
      });
      applyTurnResponse(res, autoSpeak);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process request');
    } finally {
      setLoading(false);
    }
  };

  const handleVoiceToggle = async () => {
    setErrorMsg(null);
    if (!recorder.isRecording) {
      player.stop();
      await recorder.startRecording();
      return;
    }

    const { wavBlob, browserTranscript } = recorder.stopRecording();
    setVoiceProcessing(true);

    try {
      if (browserTranscript.trim()) {
        // Fast path: live speech recognition transcript + full server NLU/rule evaluation + neural TTS
        await handleSendText(browserTranscript.trim(), { modality: 'voice' });
      } else {
        // Server ASR path: uploads 16kHz PCM WAV to Amazon Transcribe / local Whisper ONNX
        const res = await sendVoiceTurn({
          audioBlob: wavBlob,
          language,
          sessionId,
        });
        await applyTurnResponse(res, true);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Voice transcription failed.');
    } finally {
      setVoiceProcessing(false);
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
      await applyTurnResponse(res, false);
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

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      {/* Compact Editorial Hero */}
      {!turnState && (
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl border border-civic-border bg-white/95 p-6 shadow-card sm:p-8"
        >
          <div className="max-w-3xl space-y-3">
            <div className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50/80 px-3 py-1 text-xs font-semibold text-civic-saffron">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Central Government, Andhra Pradesh & Telangana Verified Rule Engine</span>
            </div>
            <h1 className="font-serif text-3xl font-semibold leading-tight tracking-tight text-civic-ink sm:text-4xl">
              {t.heroTitle}
            </h1>
            <p className="text-sm leading-relaxed text-civic-slate sm:text-base">
              {t.heroSubtitle}
            </p>
          </div>

          <div className="mt-6">
            <p className="mb-3 text-xs font-bold uppercase tracking-wider text-civic-slate">
              {t.starterTitle}
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {t.starters.map((starter, idx) => (
                <motion.button
                  key={idx}
                  type="button"
                  whileHover={{ y: -3 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => handleSendText(starter.prompt)}
                  className="group flex flex-col justify-between rounded-2xl border border-civic-border bg-civic-cream/70 p-4 text-left transition-all duration-200 hover:border-civic-saffron/50 hover:bg-white hover:shadow-hover"
                >
                  <span className="text-xs font-bold text-civic-navy group-hover:text-civic-saffron">
                    {starter.label}
                  </span>
                  <span className="mt-2 line-clamp-3 text-xs leading-relaxed text-civic-slate">
                    {starter.prompt}
                  </span>
                  <span className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-civic-saffron">
                    Try scenario
                    <ArrowRight className="h-3 w-3 transition-transform duration-200 group-hover:translate-x-1" />
                  </span>
                </motion.button>
              ))}
            </div>
          </div>
        </motion.section>
      )}

      {/* Main Split Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Chat & Voice Assistant */}
        <section className="flex flex-col overflow-hidden rounded-3xl border border-civic-border bg-white shadow-card lg:col-span-6">
          <div className="flex items-center justify-between border-b border-civic-border bg-civic-cream/60 px-5 py-3.5">
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 rounded-full bg-civic-emerald" />
              <h2 className="font-serif text-lg font-semibold text-civic-ink">
                {t.navAssistant}
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !autoSpeak;
                  setAutoSpeak(next);
                  if (!next) player.stop();
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  autoSpeak
                    ? 'border-civic-saffron/40 bg-orange-50 text-civic-saffron'
                    : 'border-civic-border bg-white text-civic-slate hover:text-civic-ink'
                }`}
              >
                {autoSpeak ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                <span>{t.autoSpeakLabel}</span>
              </button>

              {turnState && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1 rounded-full border border-civic-border bg-white px-3 py-1 text-xs font-medium text-civic-slate transition-colors hover:border-civic-ink/30 hover:text-civic-ink"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t.resetSession}</span>
                </button>
              )}
            </div>
          </div>

          {/* Messages Stream */}
          <div className="civic-scroll flex-1 space-y-4 overflow-y-auto p-5" style={{ maxHeight: '520px', minHeight: '340px' }}>
            {!turnState?.messages.length && (
              <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-civic-sand text-civic-navy">
                  <Mic className="h-5 w-5" />
                </div>
                <p className="max-w-sm text-sm font-medium text-civic-ink">{t.heroSubtitle}</p>
              </div>
            )}

            <AnimatePresence initial={false}>
              {turnState?.messages.map((msg) => {
                const isUser = msg.role === 'user';
                const isMsgPlaying = player.isPlaying && player.activeMessageId === msg.id;

                return (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22 }}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm ${
                        isUser
                          ? 'rounded-br-sm bg-civic-navy text-white'
                          : 'rounded-bl-sm border border-civic-border bg-civic-cream/70 text-civic-ink'
                      }`}
                    >
                      <p className="whitespace-pre-line">{msg.text}</p>
                      {!isUser && (
                        <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-civic-border/60 pt-2">
                          <span className="text-[11px] font-medium text-civic-slate">
                            {turnState.nluProvider?.includes('bedrock')
                              ? 'Amazon Bedrock + Rule Engine'
                              : 'Verified Rule Engine'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handlePlayMessage(msg.id, msg.text, msg.language)}
                            className="inline-flex items-center gap-1 rounded-full border border-civic-border bg-white px-2.5 py-0.5 text-xs font-semibold text-civic-navy transition-colors hover:border-civic-saffron hover:text-civic-saffron"
                          >
                            {isMsgPlaying ? (
                              <>
                                <VolumeX className="h-3 w-3" />
                                <span>{t.stopAudio}</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="h-3 w-3" />
                                <span>{t.playAudio}</span>
                              </>
                            )}
                          </button>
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
                <span>{voiceProcessing ? t.processingSpeech : 'Evaluating verified official rules...'}</span>
              </motion.div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Speech / Critical Number Confirmation Banner */}
          <AnimatePresence>
            {pendingConfirm && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                className="mx-4 mb-3 rounded-2xl border border-orange-200 bg-orange-50/90 p-3.5"
              >
                <p className="text-xs font-bold uppercase tracking-wider text-civic-saffron">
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
                      placeholder="Enter exact value..."
                      className="flex-1 rounded-xl border border-civic-border bg-white px-3 py-1.5 text-sm outline-none focus:border-civic-saffron"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const raw = correctionInput.trim();
                        if (!raw) return;
                        const def = fieldMap.get(pendingConfirm.field);
                        const parsedVal = def?.type === 'number' && !Number.isNaN(Number(raw)) ? Number(raw) : raw;
                        handleSendText(`Corrected ${pendingConfirm.field} to ${raw}`, {
                          confirmations: [
                            {
                              field: pendingConfirm.field,
                              accepted: false,
                              correctedValue: parsedVal,
                            },
                          ],
                        });
                      }}
                      className="rounded-xl bg-civic-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-civic-saffron"
                    >
                      {t.saveCorrection}
                    </button>
                  </div>
                ) : (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleSendText('Yes, that is correct', {
                          confirmations: [{ field: pendingConfirm.field, accepted: true }],
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-full bg-civic-emerald px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-transform hover:scale-[1.02]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {t.confirmYes}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingConfirmationField(pendingConfirm.field);
                        setCorrectionInput(String(pendingConfirm.proposedValue));
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-civic-border bg-white px-3.5 py-1.5 text-xs font-semibold text-civic-ink transition-colors hover:border-civic-saffron hover:text-civic-saffron"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      {t.confirmEdit}
                    </button>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Quick Follow-Up Answer Pills */}
          {followUp?.options && followUp.options.length > 0 && !pendingConfirm && (
            <div className="border-t border-civic-border/60 bg-civic-cream/40 px-4 py-2.5">
              <div className="flex flex-wrap gap-2">
                {followUp.options.map((opt) => (
                  <motion.button
                    key={opt.value}
                    type="button"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      const def = fieldMap.get(followUp.field);
                      const typedVal: PrimitiveFieldValue =
                        def?.type === 'boolean' ? opt.value === 'true' : opt.value;
                      handleSendText(opt.label, {
                        profilePatch: { [followUp.field]: typedVal },
                      });
                    }}
                    className="rounded-full border border-civic-border bg-white px-3 py-1 text-xs font-semibold text-civic-navy shadow-sm transition-colors hover:border-civic-saffron hover:bg-orange-50 hover:text-civic-saffron"
                  >
                    {opt.label}
                  </motion.button>
                ))}
              </div>
            </div>
          )}

          {/* Voice Recorder & Chat Composer */}
          <div className="border-t border-civic-border bg-white p-3.5">
            {(recorder.error || errorMsg) && (
              <p className="mb-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-civic-ruby">
                {recorder.error ?? errorMsg}
              </p>
            )}

            {recorder.isRecording && (
              <div className="mb-2.5 flex items-center justify-between rounded-2xl border border-orange-200 bg-orange-50/70 px-3.5 py-2">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-civic-saffron">{t.recordingHint}</p>
                  {recorder.liveTranscript && (
                    <p className="truncate text-xs text-civic-ink">{recorder.liveTranscript}</p>
                  )}
                </div>
                <VoiceWaveform levels={recorder.audioLevels} active={recorder.isRecording} />
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendText();
              }}
              className="flex items-center gap-2"
            >
              <div className="relative">
                {recorder.isRecording && (
                  <span className="mic-pulse-ring absolute inset-0 rounded-full bg-civic-saffron/40" />
                )}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  onClick={handleVoiceToggle}
                  aria-label={recorder.isRecording ? t.recordingHint : t.speakPrompt}
                  className={`relative z-10 flex h-11 w-11 items-center justify-center rounded-full transition-colors ${
                    recorder.isRecording
                      ? 'bg-civic-ruby text-white shadow-md'
                      : 'border border-civic-border bg-civic-sand text-civic-navy hover:border-civic-saffron hover:bg-orange-50 hover:text-civic-saffron'
                  }`}
                >
                  {recorder.isRecording ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                </motion.button>
              </div>

              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={t.placeholder}
                data-testid="chat-input"
                className="h-11 flex-1 rounded-2xl border border-civic-border bg-civic-cream/50 px-4 text-sm text-civic-ink placeholder:text-civic-slate/70 focus:border-civic-saffron focus:bg-white focus:outline-none focus:ring-2 focus:ring-civic-saffron/15"
              />

              <motion.button
                type="submit"
                disabled={loading || !inputText.trim()}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                data-testid="chat-submit"
                className="inline-flex h-11 items-center gap-1.5 rounded-2xl bg-civic-navy px-4 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-civic-saffron disabled:cursor-not-allowed disabled:opacity-50 sm:px-5 sm:text-sm"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">{t.send}</span>
              </motion.button>
            </form>
          </div>
        </section>

        {/* Right: Extracted Citizen Profile + Live Eligibility Results */}
        <section className="space-y-5 lg:col-span-6">
          {/* Verified Citizen Profile Chips */}
          <div className="rounded-3xl border border-civic-border bg-white p-5 shadow-card">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-civic-saffron" />
                <h2 className="font-serif text-lg font-semibold text-civic-ink">
                  {t.profileTitle}
                </h2>
              </div>
              {profileEntries.length > 0 && (
                <span className="rounded-full bg-civic-sand px-2.5 py-0.5 text-xs font-semibold text-civic-navy">
                  {profileEntries.length} attributes
                </span>
              )}
            </div>

            {profileEntries.length === 0 ? (
              <p className="text-xs leading-relaxed text-civic-slate">{t.profileEmpty}</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {profileEntries.map(([key, val]) => {
                  const label = fieldMap.get(key)?.label[language] ?? key;
                  return (
                    <motion.span
                      key={key}
                      layout
                      initial={{ opacity: 0, scale: 0.92 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-civic-border bg-civic-cream px-3 py-1 text-xs"
                    >
                      <span className="font-medium text-civic-slate">{label}:</span>
                      <span className="font-bold text-civic-ink">
                        {formatFieldChipValue(key, val as PrimitiveFieldValue)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${label}`}
                        onClick={() => handleRemoveProfileField(key)}
                        className="ml-0.5 rounded-full p-0.5 text-civic-slate hover:bg-red-100 hover:text-civic-ruby"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </motion.span>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3-State Eligibility Results Panel */}
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-civic-border bg-civic-sand/70 p-1.5">
              {(
                [
                  {
                    status: 'eligible' as const,
                    label: t.tabEligible,
                    count: turnState?.summary.eligibleCount ?? 0,
                    activeClass: 'bg-civic-emerald text-white',
                  },
                  {
                    status: 'needs_more_info' as const,
                    label: t.tabNeedsInfo,
                    count: turnState?.summary.needsInfoCount ?? 0,
                    activeClass: 'bg-amber-600 text-white',
                  },
                  {
                    status: 'not_eligible' as const,
                    label: t.tabNotEligible,
                    count: turnState?.summary.notEligibleCount ?? 0,
                    activeClass: 'bg-civic-navy text-white',
                  },
                ] as const
              ).map((tab) => {
                const isActive = activeResultTab === tab.status;
                return (
                  <button
                    key={tab.status}
                    type="button"
                    data-testid={`result-tab-${tab.status}`}
                    onClick={() => setActiveResultTab(tab.status)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold transition-all duration-200 sm:text-sm ${
                      isActive
                        ? `${tab.activeClass} shadow-sm`
                        : 'text-civic-slate hover:bg-white/70 hover:text-civic-ink'
                    }`}
                  >
                    <span className="truncate">{tab.label}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold ${
                        isActive ? 'bg-white/20 text-white' : 'bg-white text-civic-ink'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="civic-scroll space-y-3 overflow-y-auto pr-1" style={{ maxHeight: '580px' }}>
              {filteredEvaluations.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-civic-border bg-white/70 p-8 text-center text-xs text-civic-slate">
                  {activeResultTab === 'eligible'
                    ? t.emptyEligible
                    : activeResultTab === 'needs_more_info'
                      ? t.emptyNeedsInfo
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
          </div>
        </section>
      </div>
    </div>
  );
}
