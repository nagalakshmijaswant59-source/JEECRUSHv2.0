import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Check,
  Copy,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  User as UserIcon,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  copyTextSafe,
  requestAIAssistantReply,
  type AIAssistantMessage,
} from '../lib/aiClient';
import {TEACHER_LIST, TEACHER_PROFILES, VISUAL_ASSETS} from '../lib/assets';
import {
  isVoiceInputSupported,
  speakTeacherText,
  startVoiceInput,
  stopSpeaking,
} from '../lib/voiceEngine';
import type {
  AIHistoryEntry,
  AIServiceSettings,
  StudyGoalConfig,
  TeacherId,
  TomAction,
} from '../types';
import {AIMarkdown} from './AIMarkdown';
import {VisualBanner} from './VisualBanner';

interface AIAssistantViewProps {
  aiSettings: AIServiceSettings;
  studyGoal: StudyGoalConfig;
  totalAttempted: number;
  accuracy: number;
  weakChapters: string[];
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  onExecuteAction: (action: TomAction) => void;
  onRecordAIHistory: (entry: Omit<AIHistoryEntry, 'id' | 'createdAt'>) => void;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
  autoCopyOnSearch?: boolean;
}

export const AIAssistantView: React.FC<AIAssistantViewProps> = ({
  aiSettings,
  studyGoal,
  totalAttempted,
  accuracy,
  weakChapters,
  voiceEnabled,
  onToggleVoice,
  onExecuteAction,
  onRecordAIHistory,
  initialPrompt,
  onConsumeInitialPrompt,
  autoCopyOnSearch = true,
}) => {
  const [teacherId, setTeacherId] = useState<TeacherId>('tom');
  const [messages, setMessages] = useState<AIAssistantMessage[]>([
    {
      role: 'assistant',
      text: TEACHER_PROFILES.tom.greeting,
      teacherId: 'tom',
      timestamp: Date.now(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastFailedText, setLastFailedText] = useState<string | null>(null);
  const [copiedLast, setCopiedLast] = useState(false);
  const [listening, setListening] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const stopMicRef = useRef<(() => void) | null>(null);
  const consumedPromptRef = useRef<string | null>(null);

  const activeProfile = TEACHER_PROFILES[teacherId];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({behavior: 'smooth', block: 'end'});
  }, [messages, loading]);

  const handleSelectTeacher = (id: TeacherId) => {
    setTeacherId(id);
    const prof = TEACHER_PROFILES[id];
    setMessages((prev) => [
      ...prev,
      {
        role: 'assistant',
        text: prof.greeting,
        teacherId: id,
        timestamp: Date.now(),
      },
    ]);
  };

  const sendMessage = useCallback(
    async (textOverride?: string) => {
      const trimmed = (textOverride ?? input).trim();
      if (!trimmed || loading) return;

      if (autoCopyOnSearch) {
        void copyTextSafe(trimmed);
      }

      const userMsg: AIAssistantMessage = {
        role: 'user',
        text: trimmed,
        timestamp: Date.now(),
      };
      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setInput('');
      setError(null);
      setLastFailedText(null);
      setLoading(true);

      try {
        const reply = await requestAIAssistantReply({
          messages: nextHistory.slice(-10).map((m) => ({role: m.role, text: m.text})),
          teacherId,
          context: {
            targetExam: studyGoal.targetExam,
            totalAttempted,
            accuracy,
            weakChapters,
          },
          settings: aiSettings,
        });

        const assistantMsg: AIAssistantMessage = {
          role: 'assistant',
          text: reply.markdown,
          sources: reply.sources,
          actions: reply.actions,
          teacherId,
          timestamp: Date.now(),
        };
        setMessages((prev) => [...prev, assistantMsg]);

        if (reply.actions && reply.actions.length > 0) {
          for (const act of reply.actions) {
            onExecuteAction(act);
          }
        }

        if (voiceEnabled && reply.markdown) {
          speakTeacherText(reply.markdown, {
            id: `classroom_${assistantMsg.timestamp}`,
            teacherId,
          });
        }

        onRecordAIHistory({
          kind: 'assistant',
          title: `${activeProfile.name} · ${trimmed.slice(0, 90)}`,
          summary: reply.markdown.slice(0, 500),
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Request failed. Please retry.');
        setLastFailedText(trimmed);
      } finally {
        setLoading(false);
      }
    },
    [
      input,
      loading,
      autoCopyOnSearch,
      messages,
      teacherId,
      studyGoal.targetExam,
      totalAttempted,
      accuracy,
      weakChapters,
      aiSettings,
      voiceEnabled,
      onExecuteAction,
      onRecordAIHistory,
      activeProfile.name,
    ],
  );

  useEffect(() => {
    if (initialPrompt && initialPrompt !== consumedPromptRef.current) {
      consumedPromptRef.current = initialPrompt;
      void sendMessage(initialPrompt);
      onConsumeInitialPrompt?.();
    }
  }, [initialPrompt, onConsumeInitialPrompt, sendMessage]);

  const handleMicToggle = () => {
    if (listening) {
      stopMicRef.current?.();
      stopMicRef.current = null;
      setListening(false);
      return;
    }
    setListening(true);
    stopMicRef.current = startVoiceInput(
      (transcript) => setInput((prev) => (prev ? `${prev} ${transcript}` : transcript)),
      () => {
        setListening(false);
        stopMicRef.current = null;
      },
    );
  };

  const lastAssistantReply = [...messages].reverse().find((m) => m.role === 'assistant')?.text;

  const handleCopyLastReply = async () => {
    if (!lastAssistantReply) return;
    const ok = await copyTextSafe(lastAssistantReply);
    if (ok) {
      setCopiedLast(true);
      setTimeout(() => setCopiedLast(false), 1800);
    }
  };

  return (
    <div className="space-y-5 pb-8">
      {/* Editorial Header Banner */}
      <VisualBanner
        src={VISUAL_ASSETS.aiMentor}
        alt="Tom friendly study creature and animated JEE teachers studio"
        fallbackGradient="from-[#0A0E17] via-[#0F2C4C] to-[#111827]"
        className="p-5 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-300">
              Text + Voice Teaching Mode · Animated JEE Faculty &amp; Creature Tom
            </p>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-white tracking-tight mt-1">
              Teachers &amp; Tom Doubt Studio
            </h1>
            <p className="text-xs sm:text-sm text-slate-200/90 mt-1.5">
              Learn with <strong>Tom</strong> (friendly celestial owl-fox creature with full app controls) or switch to <strong>Prof. Siddharth</strong> (Physics), <strong>Dr. Kavya</strong> (Chemistry), and <strong>Prof. Devansh</strong> (Maths).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (voiceEnabled) stopSpeaking();
                onToggleVoice();
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap transition-colors ${
                voiceEnabled
                  ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  : 'bg-white/14 text-white border border-white/15 hover:bg-white/22'
              }`}
            >
              {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              Voice Replies: {voiceEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopyLastReply()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/14 hover:bg-white/22 border border-white/15 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              {copiedLast ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLast ? 'Copied' : 'Copy Reply'}
            </button>
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                setMessages([
                  {
                    role: 'assistant',
                    text: activeProfile.greeting,
                    teacherId,
                    timestamp: Date.now(),
                  },
                ]);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/12 hover:bg-rose-500/30 border border-white/15 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear
            </button>
          </div>
        </div>
      </VisualBanner>

      {/* 4 Animated Teacher & Creature Tom Portrait Switcher */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {TEACHER_LIST.map((t) => {
          const active = t.id === teacherId;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => handleSelectTeacher(t.id)}
              className={`group text-left rounded-2xl border p-3 transition-all cursor-pointer flex items-center gap-3 ${
                active
                  ? 'border-blue-700 bg-blue-50/70 dark:bg-blue-950/35 ring-2 ring-blue-600/25 shadow-xs'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#10182B] hover:border-blue-400'
              }`}
            >
              <img
                src={t.avatar}
                alt={t.name}
                className="w-13 h-13 rounded-2xl object-cover border-2 border-white dark:border-slate-800 shadow-xs shrink-0"
              />
              <div className="min-w-0">
                <div className="font-display font-bold text-sm text-slate-900 dark:text-white truncate">
                  {t.name}
                </div>
                <div className="text-[11px] font-semibold text-blue-700 dark:text-sky-400 truncate">
                  {t.id === 'tom' ? 'Study Creature' : t.shortName.split('·')[1]?.trim()}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                  {t.subjectLabel}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Persona-Specific Quick Prompts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {activeProfile.quickPrompts.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => void sendMessage(q)}
            disabled={loading}
            className="text-left px-4 py-3 rounded-xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#10182B] hover:border-blue-600/40 hover:bg-blue-50/40 dark:hover:bg-blue-500/10 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer flex items-center gap-2.5"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span className="line-clamp-2">{q}</span>
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-white/10 bg-white dark:bg-[#10182B] overflow-hidden flex flex-col">
        <div className="p-4 sm:p-6 space-y-5 max-h-[540px] overflow-y-auto">
          {messages.map((msg, idx) => {
            const prof = TEACHER_PROFILES[msg.teacherId || 'tom'];
            return (
              <div
                key={idx}
                className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {msg.role === 'assistant' && (
                  <img
                    src={prof.avatar}
                    alt={prof.name}
                    className="w-9 h-9 rounded-full object-cover border-2 border-blue-600/30 shrink-0 mt-0.5"
                  />
                )}

                <div
                  className={`max-w-[86%] rounded-2xl px-4 py-3 ${
                    msg.role === 'user'
                      ? 'bg-[#0F4C81] text-white text-sm leading-relaxed'
                      : 'bg-[#FAF9F5] dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/10'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <p className="whitespace-pre-wrap">{msg.text}</p>
                  ) : (
                    <>
                      <div className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-sky-400 mb-1.5">
                        {prof.shortName}
                      </div>
                      <AIMarkdown
                        content={msg.text}
                        sources={msg.sources}
                        showVoiceControls
                        voiceEnabled={voiceEnabled}
                        onToggleVoice={onToggleVoice}
                        teacherId={prof.id}
                        speechId={`assist_${idx}_${msg.timestamp || idx}`}
                      />
                    </>
                  )}
                </div>

                {msg.role === 'user' && (
                  <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                    <UserIcon className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}

          {loading && (
            <div className="flex items-center gap-3">
              <img
                src={activeProfile.avatar}
                alt={activeProfile.name}
                className="w-9 h-9 rounded-full object-cover border-2 border-amber-400"
              />
              <div className="px-4 py-2.5 rounded-2xl bg-[#FAF9F5] dark:bg-white/[0.04] border border-slate-200/70 dark:border-white/10 text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 text-blue-700 animate-spin" />
                {activeProfile.name} is preparing your text &amp; voice explanation...
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300 flex items-center justify-between gap-2">
              <span>{error}</span>
              {lastFailedText && (
                <button
                  type="button"
                  onClick={() => void sendMessage(lastFailedText)}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  Retry
                </button>
              )}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Composer with Mic Voice Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="p-3.5 sm:p-4 border-t border-slate-200/80 dark:border-white/10 bg-[#FAF9F5] dark:bg-white/[0.02] flex items-center gap-2"
        >
          {isVoiceInputSupported() && (
            <button
              type="button"
              onClick={handleMicToggle}
              aria-label={listening ? 'Stop voice input' : 'Speak doubt via microphone'}
              className={`min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center transition-colors shrink-0 cursor-pointer ${
                listening
                  ? 'bg-rose-600 text-white animate-pulse'
                  : 'bg-white dark:bg-[#0B1222] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-200 hover:border-blue-600'
              }`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          )}
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask ${activeProfile.name} a Physics, Chemistry, or Maths doubt...`}
            className="flex-1 px-4 py-2.5 rounded-xl bg-white dark:bg-[#0B1222] border border-slate-200 dark:border-white/10 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0F4C81] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
};
