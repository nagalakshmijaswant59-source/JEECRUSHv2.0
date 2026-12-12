import React, {useEffect, useRef, useState} from 'react';
import {
  Camera,
  CalendarCheck2,
  ClipboardCheck,
  Globe,
  Loader2,
  Mic,
  MicOff,
  Moon,
  PenTool,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {AIServiceSettings, TeacherId, TomAction} from '../types';
import {TEACHER_LIST, TEACHER_PROFILES} from '../lib/assets';
import {type AIAssistantMessage, requestAIAssistantReply} from '../lib/aiClient';
import {
  isVoiceInputSupported,
  speakTeacherText,
  startVoiceInput,
  stopSpeaking,
} from '../lib/voiceEngine';
import {AIMarkdown} from './AIMarkdown';

interface FloatingTomWidgetProps {
  aiSettings: AIServiceSettings;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
  onExecuteAction: (action: TomAction) => void;
  activeContext: {
    activeTab: string;
    activeChapter?: string;
    activeQuestionSnippet?: string;
    totalAttempted?: number;
    accuracy?: number;
  };
  inPractice?: boolean;
}

const POS_KEY = 'jeecrush_tom_widget_pos_v2';

function loadInitialPos(): {right: number; bottom: number} {
  try {
    const raw = localStorage.getItem(POS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {right?: number; bottom?: number};
      if (typeof parsed.right === 'number' && typeof parsed.bottom === 'number') {
        return {
          right: Math.max(12, Math.min(window.innerWidth - 82, parsed.right)),
          bottom: Math.max(16, Math.min(window.innerHeight - 90, parsed.bottom)),
        };
      }
    }
  } catch {
    // ignore
  }
  return {right: 18, bottom: 84};
}

export const FloatingTomWidget: React.FC<FloatingTomWidgetProps> = ({
  aiSettings,
  voiceEnabled,
  onToggleVoice,
  onExecuteAction,
  activeContext,
  inPractice = false,
}) => {
  const [open, setOpen] = useState(false);
  const [teacherId, setTeacherId] = useState<TeacherId>('tom');
  const [pos, setPos] = useState<{right: number; bottom: number}>(() =>
    typeof window !== 'undefined' ? loadInitialPos() : {right: 18, bottom: 84},
  );
  const [messages, setMessages] = useState<AIAssistantMessage[]>([
    {
      role: 'assistant',
      text: TEACHER_PROFILES.tom.greeting,
      teacherId: 'tom',
      timestamp: Date.now(),
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origRight: number;
    origBottom: number;
    moved: boolean;
  } | null>(null);
  const stopMicRef = useRef<(() => void) | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const activeTeacher = TEACHER_PROFILES[teacherId];

  useEffect(() => {
    const onResize = () => {
      setPos((prev) => ({
        right: Math.max(12, Math.min(window.innerWidth - 82, prev.right)),
        bottom: Math.max(16, Math.min(window.innerHeight - 90, prev.bottom)),
      }));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, open]);

  const handleSelectTeacher = (id: TeacherId) => {
    setTeacherId(id);
    const prof = TEACHER_PROFILES[id];
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      if (last?.role === 'assistant' && last.teacherId === id && prev.length === 1) return prev;
      return [
        ...prev,
        {
          role: 'assistant',
          text: prof.greeting,
          teacherId: id,
          timestamp: Date.now(),
        },
      ];
    });
  };

  const handleButtonPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origRight: pos.right,
      origBottom: pos.bottom,
      moved: false,
    };
  };

  const handleButtonPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.hypot(dx, dy) > 6) {
      d.moved = true;
    }
    if (!d.moved) return;
    const nextRight = Math.max(10, Math.min(window.innerWidth - 78, d.origRight - dx));
    const nextBottom = Math.max(14, Math.min(window.innerHeight - 86, d.origBottom - dy));
    setPos({right: nextRight, bottom: nextBottom});
  };

  const handleButtonPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (d.moved) {
      try {
        localStorage.setItem(POS_KEY, JSON.stringify(pos));
      } catch {
        // ignore
      }
    } else if (d.pointerId === e.pointerId) {
      setOpen((v) => !v);
    }
  };

  const sendPrompt = async (rawPrompt?: string) => {
    const text = (rawPrompt ?? input).trim();
    if (!text || sending) return;
    setInput('');

    const userMsg: AIAssistantMessage = {
      role: 'user',
      text,
      timestamp: Date.now(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setSending(true);

    try {
      const res = await requestAIAssistantReply({
        messages: nextHistory.slice(-8).map((m) => ({role: m.role, text: m.text})),
        teacherId,
        context: {
          activeTab: activeContext.activeTab,
          activeChapter: activeContext.activeChapter,
          activeQuestionSnippet: activeContext.activeQuestionSnippet,
          totalAttempted: activeContext.totalAttempted,
          accuracy: activeContext.accuracy,
        },
        settings: aiSettings,
      });

      const replyMsg: AIAssistantMessage = {
        role: 'assistant',
        text: res.markdown,
        sources: res.sources,
        actions: res.actions,
        teacherId,
        timestamp: Date.now(),
      };
      setMessages((prev) => [...prev, replyMsg]);

      if (res.actions && res.actions.length > 0) {
        for (const act of res.actions) {
          onExecuteAction(act);
        }
      }

      if (voiceEnabled && res.markdown) {
        speakTeacherText(res.markdown, {
          id: `tom_float_${replyMsg.timestamp}`,
          teacherId,
        });
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text:
            err instanceof Error
              ? `Oops! ${err.message}. Please retry in a moment.`
              : 'Could not connect right now. Please try again.',
          teacherId,
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleMicToggle = () => {
    if (listening) {
      stopMicRef.current?.();
      stopMicRef.current = null;
      setListening(false);
      return;
    }
    setListening(true);
    stopMicRef.current = startVoiceInput(
      (transcript) => {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      },
      () => {
        setListening(false);
        stopMicRef.current = null;
      },
    );
  };

  return (
    <>
      {/* Movable Floating Friendly Creature Tom Button */}
      <button
        type="button"
        data-testid="floating-tom-btn"
        onPointerDown={handleButtonPointerDown}
        onPointerMove={handleButtonPointerMove}
        onPointerUp={handleButtonPointerUp}
        onClick={(e) => {
          // Pointer handlers manage toggle; allow keyboard Enter/Space too
          if (e.detail === 0) setOpen((v) => !v);
        }}
        style={{right: `${pos.right}px`, bottom: `${pos.bottom}px`}}
        aria-label="Open Tom friendly study creature & faculty assistant (drag to move)"
        title="Tom — Friendly Study Creature (Drag anywhere or tap to open)"
        className="fixed z-40 group touch-none select-none cursor-grab active:cursor-grabbing flex flex-col items-center focus:outline-none"
      >
        <span className="relative flex items-center justify-center w-14 h-14 rounded-full p-0.5 bg-gradient-to-tr from-blue-700 via-amber-500 to-sky-400 shadow-[0_10px_28px_rgba(15,76,129,0.42)] group-hover:scale-105 transition-transform jc-tom-bob">
          <img
            src={TEACHER_PROFILES.tom.avatar}
            alt="Tom friendly celestial owl-fox study creature"
            className="w-full h-full rounded-full object-cover border-2 border-white dark:border-slate-950"
            draggable={false}
          />
          <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-950" />
        </span>
        <span className="mt-1 px-2 py-0.5 rounded-full text-[10px] font-display font-extrabold tracking-wider uppercase bg-slate-900/90 dark:bg-amber-500 text-white dark:text-slate-950 shadow-sm">
          TOM
        </span>
      </button>

      {/* Quick Doubt & Full-App Control Popover */}
      {open && (
        <div
          data-testid="floating-tom-panel"
          className="fixed z-50 right-3 bottom-20 sm:right-5 sm:bottom-24 w-[calc(100vw-24px)] max-w-[390px] max-h-[76vh] rounded-3xl border border-blue-600/25 dark:border-sky-400/20 bg-white dark:bg-[#0D1322] shadow-[0_22px_60px_rgba(10,14,23,0.34)] flex flex-col overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 py-3 bg-gradient-to-r from-[#0F4C81] via-[#1D4ED8] to-[#0E7490] text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={activeTeacher.avatar}
                alt={activeTeacher.name}
                className="w-10 h-10 rounded-full object-cover border-2 border-amber-300/80 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-display font-bold text-sm truncate">
                    {activeTeacher.name}
                  </span>
                  <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/15 text-amber-200">
                    {teacherId === 'tom' ? 'Creature' : 'Faculty'}
                  </span>
                </div>
                <p className="text-[11px] text-sky-100/90 truncate">{activeTeacher.role}</p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (voiceEnabled) stopSpeaking();
                  onToggleVoice();
                }}
                aria-label={voiceEnabled ? 'Turn voice off' : 'Turn voice on'}
                title={voiceEnabled ? 'Voice replies ON' : 'Voice replies OFF'}
                className={`min-h-[32px] px-2 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                  voiceEnabled
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-white/15 text-white/80 hover:bg-white/25'
                }`}
              >
                {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                {voiceEnabled ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Tom companion panel"
                className="min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center bg-white/12 hover:bg-white/25 text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 4-Character Switcher: Tom Creature + 3 Animated Teachers */}
          <div className="px-3 py-2 bg-[#FAF9F5] dark:bg-[#11182B] border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {TEACHER_LIST.map((t) => {
              const active = t.id === teacherId;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSelectTeacher(t.id)}
                  className={`shrink-0 flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full text-[11px] font-bold border transition-all ${
                    active
                      ? 'border-blue-600 bg-blue-700 text-white shadow-xs'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-blue-400'
                  }`}
                >
                  <img
                    src={t.avatar}
                    alt={t.name}
                    className="w-5 h-5 rounded-full object-cover"
                  />
                  <span>{t.name}</span>
                </button>
              );
            })}
          </div>

          {/* Tom Full App Permissions Quick Controls */}
          <div className="px-3 py-2 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0D1322] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => {
                onExecuteAction({type: 'navigate', value: 'mock'});
                setOpen(false);
              }}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/35 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60 hover:bg-amber-100"
            >
              <ClipboardCheck className="w-3 h-3" />
              ExamPrepKaro Mock
            </button>
            <button
              type="button"
              onClick={() => {
                onExecuteAction({type: 'open_lens'});
                setOpen(false);
              }}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/35 text-blue-800 dark:text-sky-300 border border-blue-200 dark:border-blue-800/60 hover:bg-blue-100"
            >
              <Camera className="w-3 h-3" />
              Lens
            </button>
            <button
              type="button"
              onClick={() => {
                onExecuteAction({type: 'navigate', value: 'web_pyqs'});
                setOpen(false);
              }}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/35 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100"
            >
              <Globe className="w-3 h-3" />
              PYQ Archive
            </button>
            <button
              type="button"
              onClick={() => {
                onExecuteAction({type: 'navigate', value: 'tracker'});
                setOpen(false);
              }}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200"
            >
              <CalendarCheck2 className="w-3 h-3" />
              Plan
            </button>
            <button
              type="button"
              onClick={() => onExecuteAction({type: 'theme', value: 'amoled'})}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200"
            >
              <Moon className="w-3 h-3" />
              AMOLED
            </button>
            {inPractice && (
              <button
                type="button"
                onClick={() => {
                  onExecuteAction({type: 'open_rough'});
                  setOpen(false);
                }}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/50"
              >
                <PenTool className="w-3 h-3" />
                Rough Pad
              </button>
            )}
          </div>

          {/* Messages */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-[#F6F5F0]/70 dark:bg-[#090E1A]"
          >
            {messages.map((m, idx) => {
              const prof = TEACHER_PROFILES[m.teacherId || 'tom'];
              if (m.role === 'user') {
                return (
                  <div key={idx} className="flex justify-end">
                    <div className="max-w-[84%] rounded-2xl rounded-br-sm px-3.5 py-2.5 text-xs font-medium bg-blue-700 text-white shadow-xs">
                      {m.text}
                    </div>
                  </div>
                );
              }
              return (
                <div key={idx} className="flex items-start gap-2">
                  <img
                    src={prof.avatar}
                    alt={prof.name}
                    className="w-7 h-7 rounded-full object-cover border border-blue-500/30 shrink-0 mt-0.5"
                  />
                  <div className="flex-1 min-w-0 rounded-2xl rounded-tl-sm px-3.5 py-2.5 bg-white dark:bg-[#11192D] border border-slate-200/80 dark:border-slate-800 shadow-xs">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-sky-400 mb-1">
                      {prof.name}
                    </div>
                    <AIMarkdown
                      content={m.text}
                      sources={m.sources}
                      showVoiceControls
                      voiceEnabled={voiceEnabled}
                      onToggleVoice={onToggleVoice}
                      teacherId={prof.id}
                      speechId={`float_msg_${idx}_${m.timestamp || idx}`}
                      className="text-xs"
                    />
                  </div>
                </div>
              );
            })}

            {sending && (
              <div className="flex items-center gap-2 text-xs text-blue-700 dark:text-sky-400 px-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {activeTeacher.name} is preparing your reply...
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendPrompt();
            }}
            className="p-2.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0D1322] flex items-center gap-1.5"
          >
            {isVoiceInputSupported() && (
              <button
                type="button"
                onClick={handleMicToggle}
                aria-label={listening ? 'Stop voice input' : 'Speak doubt with microphone'}
                className={`min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center transition-colors shrink-0 ${
                  listening
                    ? 'bg-rose-600 text-white animate-pulse'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask ${activeTeacher.name} a doubt or app command...`}
              className="flex-1 min-w-0 h-[38px] px-3 rounded-xl text-xs bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Send message to Tom"
              className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-40 transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
