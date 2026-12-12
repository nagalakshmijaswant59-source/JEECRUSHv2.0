import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {User} from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  BookOpen,
  Bookmark,
  Bot,
  CalendarCheck,
  ChevronLeft,
  Globe,
  Lock,
  LogIn,
  Moon,
  ScanSearch,
  Settings,
  ShieldCheck,
  Sun,
  Timer,
} from 'lucide-react';
import {AnimatedLogo} from './components/AnimatedLogo';
import {FloatingTomWidget} from './components/FloatingTomWidget';
import {OfflineIndicator, PWAInstallButton} from './components/PWAControls';
import {SubjectsView} from './components/SubjectsView';

const AIAssistantView = lazy(() =>
  import('./components/AIAssistantView').then((m) => ({default: m.AIAssistantView})),
);
const AILensView = lazy(() =>
  import('./components/AILensView').then((m) => ({default: m.AILensView})),
);
const InternetPYQView = lazy(() =>
  import('./components/InternetPYQView').then((m) => ({default: m.InternetPYQView})),
);
const MockTestView = lazy(() =>
  import('./components/MockTestView').then((m) => ({default: m.MockTestView})),
);
const PracticeView = lazy(() =>
  import('./components/PracticeView').then((m) => ({default: m.PracticeView})),
);
const QuestionListView = lazy(() =>
  import('./components/QuestionListView').then((m) => ({default: m.QuestionListView})),
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({default: m.SettingsView})),
);
const StatsView = lazy(() =>
  import('./components/StatsView').then((m) => ({default: m.StatsView})),
);
const TrackerView = lazy(() =>
  import('./components/TrackerView').then((m) => ({default: m.TrackerView})),
);
const VaultView = lazy(() =>
  import('./components/VaultView').then((m) => ({default: m.VaultView})),
);
import {loadChapterQuestions, loadPYQIndex, loadQuestionsByUids} from './lib/dataLoader';
import {
  createCloudTask,
  deleteCloudTask,
  ensureUserProfile,
  fetchCloudAIHistory,
  fetchCloudNotes,
  fetchCloudTasks,
  saveCloudAIHistory,
  saveCloudNote,
  signInWithGoogle,
  signOutUser,
  subscribeToAuth,
  syncCloudProgressSummary,
  toggleCloudTask,
  updateCloudAISettings,
  updateCloudStudyGoal,
} from './lib/firebase';
import {
  applyTheme,
  computeDailyActivity,
  computeUidStats,
  createEmptyProgress,
  loadAIHistory,
  loadAISettings,
  loadFontScale,
  loadModernPrefs,
  loadProgress,
  loadQuestionNotes,
  loadSavedInternetPYQs,
  loadStudyGoal,
  loadStudyTasks,
  loadTheme,
  saveAIHistory,
  saveAISettings,
  saveFontScale,
  saveInternetPYQs,
  saveModernPrefs,
  saveProgress,
  saveQuestionNotes,
  saveStudyGoal,
  saveStudyTasks,
} from './lib/progressStore';
import {selectTop1500Uids} from './lib/questionClassifier';
import {loadSpecialAccessUnlocked, saveSpecialAccessUnlocked} from './lib/specialAccess';
import type {
  AIHistoryEntry,
  AIServiceSettings,
  BankMode,
  ChapterIndex,
  EnrichedQuestion,
  FontScale,
  LastSessionPointer,
  MainTab,
  MockHistoryEntry,
  ModernPreferences,
  PYQIndex,
  ProgressState,
  QuestionNoteRecord,
  StudyGoalConfig,
  StudyTask,
  SubjectKey,
  ThemeMode,
  TomAction,
} from './types';

const TAB_TITLES: Record<MainTab, string> = {
  subjects: 'PYQ Chapters',
  web_pyqs: '80-PYQ Chapter Fetch & Lab',
  mock: 'ExamPrepKaro & CBT Mocks',
  lens: 'In-App Optical Lens',
  assistant: 'Teachers & Tom',
  tracker: 'Study Plan & Tracker',
  saved: 'Saved Questions',
  mistakes: 'Mistakes Notebook',
  stats: 'Progress Analytics',
  settings: 'Login, Special Access & Settings',
};

const THEME_CYCLE: ThemeMode[] = ['light', 'dark', 'amoled', 'sepia'];

interface ListOverlayState {
  title: string;
  subtitle: string;
  questions: EnrichedQuestion[];
  loading: boolean;
  error: string | null;
  showSubjectMeta: boolean;
  initialBankMode: BankMode | 'all';
  returnTab: MainTab;
}

interface PracticeOverlayState {
  contextTitle: string;
  questions: EnrichedQuestion[];
  initialIndex: number;
  returnToList: boolean;
}

export default function App() {
  const [index, setIndex] = useState<PYQIndex | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<MainTab>('subjects');
  const [tabHistory, setTabHistory] = useState<MainTab[]>([]);
  const [activeSub, setActiveSub] = useState<SubjectKey>('ph');
  const [bankMode, setBankMode] = useState<BankMode>('top1500');
  const [sidebarMini, setSidebarMini] = useState(false);

  const [progress, setProgress] = useState<ProgressState>(() => loadProgress());
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [fontScale, setFontScale] = useState<FontScale>(() => loadFontScale());
  const [aiSettings, setAiSettings] = useState<AIServiceSettings>(() => loadAISettings());
  const [modernPrefs, setModernPrefs] = useState<ModernPreferences>(() => loadModernPrefs());
  const [specialAccessUnlocked, setSpecialAccessUnlocked] = useState<boolean>(() =>
    loadSpecialAccessUnlocked(),
  );
  const [savedInternetPyqs, setSavedInternetPyqs] = useState<EnrichedQuestion[]>(() =>
    loadSavedInternetPYQs(),
  );
  const [mentorPrefillPrompt, setMentorPrefillPrompt] = useState<string | null>(null);
  const [studyGoal, setStudyGoal] = useState<StudyGoalConfig>(() => loadStudyGoal());
  const [tasks, setTasks] = useState<StudyTask[]>(() => loadStudyTasks());
  const [notes, setNotes] = useState<Record<string, QuestionNoteRecord>>(() =>
    loadQuestionNotes(),
  );
  const [aiHistory, setAiHistory] = useState<AIHistoryEntry[]>(() => loadAIHistory());

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);

  const [listState, setListState] = useState<ListOverlayState | null>(null);
  const [practiceState, setPracticeState] = useState<PracticeOverlayState | null>(null);
  const [activePracticeSnippet, setActivePracticeSnippet] = useState<string | undefined>(undefined);
  const [openScratchpadSignal, setOpenScratchpadSignal] = useState(0);
  const [mockExamActive, setMockExamActive] = useState(false);

  const [toastState, setToastState] = useState<{
    message: string;
    tone: 'ok' | 'bad' | 'neutral';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, tone: 'ok' | 'bad' | 'neutral' = 'neutral') => {
    setToastState({message, tone});
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastState(null), 2600);
  }, []);

  const fetchIndex = useCallback(() => {
    setIndexError(null);
    loadPYQIndex()
      .then((data) => setIndex(data))
      .catch((err) => {
        setIndexError(err instanceof Error ? err.message : 'Unable to load PYQ database.');
      });
  }, []);

  useEffect(() => {
    fetchIndex();
  }, [fetchIndex]);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    const unsubscribe = subscribeToAuth((nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setCloudSynced(false);
        return;
      }

      void (async () => {
        try {
          const profile = await ensureUserProfile(nextUser, {
            targetExam: studyGoal.targetExam,
            targetDate: studyGoal.targetDate,
            targetPercentile: studyGoal.targetPercentile,
            dailyGoal: studyGoal.dailyGoal,
            aiSettings,
          });

          const nextAISettings: AIServiceSettings = {
            searchGrounding: profile.aiSearchGrounding,
            reasoningMode: profile.aiReasoningMode,
            solutionStyle: profile.aiSolutionStyle,
          };
          setAiSettings(nextAISettings);
          saveAISettings(nextAISettings);

          const nextGoal: StudyGoalConfig = {
            targetExam: profile.targetExam,
            targetDate: profile.targetDate,
            targetPercentile: profile.targetPercentile,
            dailyGoal: profile.dailyGoal,
          };
          setStudyGoal(nextGoal);
          saveStudyGoal(nextGoal);

          const [cloudTasks, cloudNotes, cloudHistory] = await Promise.all([
            fetchCloudTasks(nextUser.uid),
            fetchCloudNotes(nextUser.uid),
            fetchCloudAIHistory(nextUser.uid),
          ]);

          if (cloudTasks.length > 0) {
            setTasks(cloudTasks);
            saveStudyTasks(cloudTasks);
          }
          if (Object.keys(cloudNotes).length > 0) {
            setNotes((prev) => {
              const merged = {...prev, ...cloudNotes};
              saveQuestionNotes(merged);
              return merged;
            });
          }
          if (cloudHistory.length > 0) {
            setAiHistory(cloudHistory);
            saveAIHistory(cloudHistory);
          }
          setCloudSynced(true);
        } catch (err) {
          console.error('Cloud hydration warning:', err);
          setCloudSynced(false);
        }
      })();
    });
    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSignInGoogle = useCallback(async () => {
    if (authLoading) return;
    setAuthLoading(true);
    try {
      const signedIn = await signInWithGoogle();
      showToast(`Signed in as ${signedIn.displayName || signedIn.email || 'Google User'}`, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        showToast('Could not complete Google Sign-In', 'bad');
      }
    } finally {
      setAuthLoading(false);
    }
  }, [authLoading, showToast]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOutUser();
      setCloudSynced(false);
      showToast('Signed out of Google account', 'neutral');
    } catch {
      showToast('Sign-out failed', 'bad');
    }
  }, [showToast]);

  const handleUnlockSpecialAccess = useCallback(() => {
    setSpecialAccessUnlocked(true);
    saveSpecialAccessUnlocked(true);
    showToast('Special Access Unlocked! All AI Visual Solutions & Premium Resources active.', 'ok');
  }, [showToast]);

  const handleLockSpecialAccess = useCallback(() => {
    setSpecialAccessUnlocked(false);
    saveSpecialAccessUnlocked(false);
    showToast('Special Access locked', 'neutral');
  }, [showToast]);

  const top1500Uids = useMemo(() => {
    if (!index) return new Set<string>();
    return selectTop1500Uids(index, 1500);
  }, [index]);

  const dailyActivity = useMemo(() => computeDailyActivity(progress.att, 14), [progress.att]);

  const weakChapters = useMemo(() => {
    if (!index) return [];
    const list: Array<{name: string; acc: number}> = [];
    for (const s of index.subjects) {
      for (const ch of s.chs) {
        const st = computeUidStats(ch.uids, progress.att);
        if (st.attempted >= 2 && st.accuracy < 65) {
          list.push({name: `${ch.name} (${s.short})`, acc: st.accuracy});
        }
      }
    }
    list.sort((a, b) => a.acc - b.acc);
    return list.slice(0, 6).map((x) => x.name);
  }, [index, progress.att]);

  const totalAttempted = useMemo(() => Object.keys(progress.att).length, [progress.att]);
  const totalCorrect = useMemo(
    () => Object.values(progress.att).filter((a) => a.f === 'c').length,
    [progress.att],
  );
  const overallAccuracy =
    totalAttempted > 0 ? Math.round((100 * totalCorrect) / totalAttempted) : 0;

  useEffect(() => {
    if (!user || !cloudSynced) return;
    const timer = window.setTimeout(() => {
      void syncCloudProgressSummary(user.uid, {
        totalAttempted,
        totalCorrect,
        bookmarkCount: Object.keys(progress.bm).length,
        mockCount: progress.mockHistory?.length || 0,
        streakDays: dailyActivity.streak,
      }).catch(() => {});
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [user, cloudSynced, totalAttempted, totalCorrect, progress.bm, progress.mockHistory, dailyActivity.streak]);

  const updateProgress = useCallback((updater: (prev: ProgressState) => ProgressState) => {
    setProgress((prev) => {
      const next = updater(prev);
      saveProgress(next);
      return next;
    });
  }, []);

  const handleUpdateAISettings = useCallback(
    (next: AIServiceSettings) => {
      setAiSettings(next);
      saveAISettings(next);
      if (user) {
        void updateCloudAISettings(user.uid, next).catch(() => {});
      }
      showToast('AI settings updated', 'ok');
    },
    [user, showToast],
  );

  const handleUpdateStudyGoal = useCallback(
    (next: StudyGoalConfig) => {
      setStudyGoal(next);
      saveStudyGoal(next);
      if (user) {
        void updateCloudStudyGoal(user.uid, next).catch(() => {});
      }
    },
    [user],
  );

  const handleAddTask = useCallback(
    (task: StudyTask) => {
      setTasks((prev) => {
        const next = [task, ...prev].slice(0, 80);
        saveStudyTasks(next);
        return next;
      });
      if (user) {
        void createCloudTask(user.uid, task).catch(() => {});
      }
    },
    [user],
  );

  const handleAddTasksBatch = useCallback(
    (batch: StudyTask[]) => {
      setTasks((prev) => {
        const next = [...batch, ...prev].slice(0, 80);
        saveStudyTasks(next);
        return next;
      });
      if (user) {
        for (const t of batch) {
          void createCloudTask(user.uid, t).catch(() => {});
        }
      }
    },
    [user],
  );

  const handleToggleTask = useCallback(
    (taskId: string) => {
      let nextCompleted = false;
      setTasks((prev) => {
        const next = prev.map((t) => {
          if (t.id === taskId) {
            nextCompleted = !t.completed;
            return {...t, completed: nextCompleted};
          }
          return t;
        });
        saveStudyTasks(next);
        return next;
      });
      if (user) {
        void toggleCloudTask(user.uid, taskId, nextCompleted).catch(() => {});
      }
    },
    [user],
  );

  const handleDeleteTask = useCallback(
    (taskId: string) => {
      setTasks((prev) => {
        const next = prev.filter((t) => t.id !== taskId);
        saveStudyTasks(next);
        return next;
      });
      if (user) {
        void deleteCloudTask(user.uid, taskId).catch(() => {});
      }
    },
    [user],
  );

  const handleSaveNote = useCallback(
    (record: QuestionNoteRecord) => {
      setNotes((prev) => {
        const next = {...prev, [record.questionUid]: record};
        saveQuestionNotes(next);
        return next;
      });
      if (user) {
        void saveCloudNote(user.uid, record).catch(() => {});
      }
    },
    [user],
  );

  const handleRecordAIHistory = useCallback(
    (entry: Omit<AIHistoryEntry, 'id' | 'createdAt'>) => {
      const full: AIHistoryEntry = {
        ...entry,
        id: `ai_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        createdAt: Date.now(),
      };
      setAiHistory((prev) => {
        const next = [full, ...prev].slice(0, 30);
        saveAIHistory(next);
        return next;
      });
      if (user) {
        void saveCloudAIHistory(user.uid, full).catch(() => {});
      }
    },
    [user],
  );

  const handleRecordAttempt = useCallback(
    (q: EnrichedQuestion, response: string, ok: boolean, elapsedSec: number) => {
      updateProgress((prev) => {
        const existing = prev.att[q.i];
        const nextAtt = {...prev.att};
        const nextBm = {...prev.bm};

        if (!existing) {
          nextAtt[q.i] = {
            f: ok ? 'c' : 'w',
            r: response,
            n: 1,
            s: elapsedSec,
            d: Date.now(),
          };
          if (!ok) {
            nextBm[q.i] = 1;
          }
        } else {
          nextAtt[q.i] = {
            ...existing,
            n: existing.n + 1,
            l: ok ? 'c' : 'w',
            d: Date.now(),
          };
        }

        return {...prev, att: nextAtt, bm: nextBm};
      });
    },
    [updateProgress],
  );

  const handleToggleBookmark = useCallback(
    (uid: string) => {
      updateProgress((prev) => {
        const nextBm = {...prev.bm};
        if (nextBm[uid]) {
          delete nextBm[uid];
        } else {
          nextBm[uid] = 1;
        }
        return {...prev, bm: nextBm};
      });
    },
    [updateProgress],
  );

  const handleQuestionChange = useCallback(
    (q: EnrichedQuestion, _idxInList: number) => {
      setActivePracticeSnippet(q.snip || q.chName);
      if (!index) return;
      const meta = index.qMeta[q.i];
      if (!meta) return;
      const ch = index.subjects[meta[0]]?.chs[meta[1]];
      if (!ch) return;
      const idxInChapter = Math.max(0, ch.uids.indexOf(q.i));

      updateProgress((prev) => ({
        ...prev,
        lastSession: {
          chId: ch.id,
          chName: ch.name,
          subKey: q.subKey,
          uid: q.i,
          indexInChapter: idxInChapter,
          updatedAt: Date.now(),
        },
      }));
    },
    [index, updateProgress],
  );

  const handleCompleteMock = useCallback(
    (
      entry: MockHistoryEntry,
      batch: Array<{q: EnrichedQuestion; response: string; ok: boolean; sec: number}>,
    ) => {
      updateProgress((prev) => {
        const nextAtt = {...prev.att};
        const nextBm = {...prev.bm};
        for (const item of batch) {
          const existing = nextAtt[item.q.i];
          if (!existing) {
            nextAtt[item.q.i] = {
              f: item.ok ? 'c' : 'w',
              r: item.response,
              n: 1,
              s: item.sec,
              d: Date.now(),
            };
            if (!item.ok) nextBm[item.q.i] = 1;
          } else {
            nextAtt[item.q.i] = {
              ...existing,
              n: existing.n + 1,
              l: item.ok ? 'c' : 'w',
              d: Date.now(),
            };
          }
        }
        return {
          ...prev,
          att: nextAtt,
          bm: nextBm,
          mockHistory: [entry, ...(prev.mockHistory || [])].slice(0, 30),
        };
      });
      showToast(`Mock submitted · Score ${entry.score}/${entry.maxScore}`, 'ok');
    },
    [updateProgress, showToast],
  );

  const openChapter = useCallback(
    async (ch: ChapterIndex, mode: BankMode | 'all' = bankMode) => {
      if (!index) return;
      setPracticeState(null);
      setListState({
        title: ch.name,
        subtitle: `${
          index.subjects.find((s) => s.k === ch.subKey)?.n || ''
        } · ${ch.count} JEE Main PYQs`,
        questions: [],
        loading: true,
        error: null,
        showSubjectMeta: false,
        initialBankMode: mode,
        returnTab: activeTab,
      });
      window.scrollTo({top: 0});
      try {
        const qs = await loadChapterQuestions(index, ch.id);
        setListState((prev) => (prev ? {...prev, questions: qs, loading: false} : null));
      } catch (err) {
        setListState((prev) =>
          prev
            ? {
                ...prev,
                loading: false,
                error: err instanceof Error ? err.message : 'Failed to load chapter.',
              }
            : null,
        );
      }
    },
    [index, activeTab, bankMode],
  );

  const openUidSet = useCallback(
    async (title: string, subtitle: string, uids: string[]) => {
      if (!index) return;
      setPracticeState(null);
      setListState({
        title,
        subtitle,
        questions: [],
        loading: true,
        error: null,
        showSubjectMeta: true,
        initialBankMode: 'all',
        returnTab: activeTab,
      });
      window.scrollTo({top: 0});
      try {
        const qs = await loadQuestionsByUids(index, uids);
        setListState((prev) => (prev ? {...prev, questions: qs, loading: false} : null));
      } catch (err) {
        setListState((prev) =>
          prev
            ? {
                ...prev,
                loading: false,
                error: err instanceof Error ? err.message : 'Failed to load questions.',
              }
            : null,
        );
      }
    },
    [index, activeTab],
  );

  const handleResumeLast = useCallback(
    async (ptr: LastSessionPointer) => {
      if (!index) return;
      try {
        const qs = await loadChapterQuestions(index, ptr.chId);
        const startIdx = Math.max(
          0,
          qs.findIndex((q) => q.i === ptr.uid),
        );
        setListState({
          title: ptr.chName,
          subtitle: `${qs.length} JEE Main PYQs`,
          questions: qs,
          loading: false,
          error: null,
          showSubjectMeta: false,
          initialBankMode: 'all',
          returnTab: 'subjects',
        });
        setPracticeState({
          contextTitle: ptr.chName,
          questions: qs,
          initialIndex: startIdx,
          returnToList: true,
        });
      } catch {
        showToast('Could not resume last chapter', 'bad');
      }
    },
    [index, showToast],
  );

  const handleUpdateModernPrefs = useCallback(
    (next: ModernPreferences) => {
      setModernPrefs(next);
      saveModernPrefs(next);
      showToast('Study preferences saved', 'ok');
    },
    [showToast],
  );

  const handleToggleVoice = useCallback(() => {
    setModernPrefs((prev) => {
      const nextVoice = !(prev.voiceEnabled ?? true);
      const next: ModernPreferences = {...prev, voiceEnabled: nextVoice};
      saveModernPrefs(next);
      showToast(nextVoice ? 'Voice replies ON' : 'Voice replies OFF', 'neutral');
      return next;
    });
  }, [showToast]);

  const handleSaveInternetPyqs = useCallback((next: EnrichedQuestion[]) => {
    setSavedInternetPyqs(next);
    saveInternetPYQs(next);
  }, []);

  const cycleTheme = useCallback(() => {
    setTheme((curr) => {
      const next = THEME_CYCLE[(THEME_CYCLE.indexOf(curr) + 1) % THEME_CYCLE.length];
      showToast(
        `Theme: ${
          next === 'amoled'
            ? 'AMOLED Black'
            : next === 'sepia'
              ? 'Warm Sepia'
              : next === 'dark'
                ? 'Deep Obsidian'
                : 'Warm Paper'
        }`,
        'neutral',
      );
      return next;
    });
  }, [showToast]);

  const handleNavSelect = useCallback((tab: MainTab) => {
    setPracticeState(null);
    setListState(null);
    setActiveTab((prev) => {
      if (prev !== tab) {
        setTabHistory((hist) => [...hist.slice(-19), prev]);
        try {
          window.history.pushState({jeeCrushTab: tab}, '');
        } catch {
          // ignore iframe restrictions
        }
      }
      return tab;
    });
    window.scrollTo({top: 0});
  }, []);

  const handleGlobalBack = useCallback(() => {
    if (practiceState) {
      setPracticeState(null);
      if (!practiceState.returnToList) {
        setListState(null);
      }
      window.scrollTo({top: 0});
      return;
    }
    if (listState) {
      const target = listState.returnTab;
      setListState(null);
      setActiveTab(target);
      window.scrollTo({top: 0});
      return;
    }
    if (tabHistory.length > 0) {
      const prevTab = tabHistory[tabHistory.length - 1];
      setTabHistory((hist) => hist.slice(0, -1));
      setActiveTab(prevTab);
      window.scrollTo({top: 0});
      return;
    }
    if (activeTab !== 'subjects') {
      setActiveTab('subjects');
      window.scrollTo({top: 0});
    }
  }, [practiceState, listState, tabHistory, activeTab]);

  useEffect(() => {
    const onPopState = () => {
      handleGlobalBack();
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [handleGlobalBack]);

  // Tom Full-App Permissions Action Dispatcher
  const handleExecuteTomAction = useCallback(
    (action: TomAction) => {
      switch (action.type) {
        case 'navigate': {
          const validTabs: MainTab[] = [
            'subjects',
            'web_pyqs',
            'mock',
            'lens',
            'assistant',
            'tracker',
            'saved',
            'mistakes',
            'stats',
            'settings',
          ];
          if (action.value && validTabs.includes(action.value as MainTab)) {
            handleNavSelect(action.value as MainTab);
            showToast(`Tom opened ${TAB_TITLES[action.value as MainTab]}`, 'ok');
          }
          break;
        }
        case 'theme': {
          if (
            action.value === 'light' ||
            action.value === 'dark' ||
            action.value === 'amoled' ||
            action.value === 'sepia'
          ) {
            setTheme(action.value);
            showToast(`Tom switched theme to ${action.value}`, 'ok');
          }
          break;
        }
        case 'font': {
          if (
            action.value === 'compact' ||
            action.value === 'standard' ||
            action.value === 'large'
          ) {
            setFontScale(action.value);
            saveFontScale(action.value);
            showToast(`Tom updated font size to ${action.value}`, 'ok');
          }
          break;
        }
        case 'voice': {
          const enabled = action.value !== 'off';
          setModernPrefs((prev) => {
            const next = {...prev, voiceEnabled: enabled};
            saveModernPrefs(next);
            return next;
          });
          showToast(enabled ? 'Tom turned Voice ON' : 'Tom turned Voice OFF', 'neutral');
          break;
        }
        case 'open_lens':
          handleNavSelect('lens');
          break;
        case 'start_mock':
          handleNavSelect('mock');
          break;
        case 'open_rough':
          if (practiceState) {
            setOpenScratchpadSignal((n) => n + 1);
            showToast('Tom opened Split Rough Pad', 'ok');
          } else {
            showToast('Open any chapter question first to use Split Rough Pad', 'neutral');
          }
          break;
        case 'open_chapter': {
          if (index && action.value) {
            const q = action.value.toLowerCase();
            const found = index.subjects
              .flatMap((s) => s.chs)
              .find((c) => c.name.toLowerCase().includes(q));
            if (found) {
              void openChapter(found, 'all');
              showToast(`Tom opened ${found.name}`, 'ok');
            }
          }
          break;
        }
        case 'add_task': {
          const title = (action.value || 'Revise weak JEE Main chapter').trim();
          const due = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
          handleAddTask({
            id: `tom_task_${Date.now()}`,
            title,
            subject: 'all',
            chapter: 'Tom Recommended',
            dueDate: due,
            priority: 'high',
            completed: false,
            createdAt: Date.now(),
          });
          showToast(`Tom added "${title}" to your Study Plan`, 'ok');
          break;
        }
      }
    },
    [handleNavSelect, showToast, practiceState, index, openChapter, handleAddTask],
  );

  const handleAskMentorFromPractice = useCallback(
    (promptText: string) => {
      setMentorPrefillPrompt(promptText);
      handleNavSelect('assistant');
    },
    [handleNavSelect],
  );

  const savedCount = useMemo(() => Object.keys(progress.bm).length, [progress.bm]);
  const mistakeCount = useMemo(
    () => Object.values(progress.att).filter((a) => a.f === 'w').length,
    [progress.att],
  );
  const pendingTasksCount = useMemo(() => tasks.filter((t) => !t.completed).length, [tasks]);

  const isFullFocus = Boolean(practiceState) || mockExamActive;
  const isDarkTheme = theme === 'dark' || theme === 'amoled';
  const canGoBack = Boolean(listState) || tabHistory.length > 0 || activeTab !== 'subjects';
  const voiceEnabled = modernPrefs.voiceEnabled ?? true;

  const desktopNavItems: Array<{
    id: MainTab;
    label: string;
    icon: React.FC<{className?: string}>;
    count?: number;
  }> = [
    {id: 'subjects', label: 'PYQ Chapters', icon: BookOpen},
    {id: 'web_pyqs', label: '80-PYQ Fetch', icon: Globe, count: savedInternetPyqs.length},
    {id: 'mock', label: 'Mock Tests', icon: Timer},
    {id: 'lens', label: 'In-App Lens', icon: ScanSearch},
    {id: 'assistant', label: 'Teachers & Tom', icon: Bot},
    {id: 'tracker', label: 'Study Plan', icon: CalendarCheck, count: pendingTasksCount},
    {id: 'saved', label: 'Saved', icon: Bookmark, count: savedCount},
    {id: 'mistakes', label: 'Mistakes', icon: AlertTriangle, count: mistakeCount},
    {id: 'stats', label: 'Analytics', icon: BarChart3},
  ];

  const mobileBottomItems: Array<{
    id: MainTab;
    label: string;
    icon: React.FC<{className?: string}>;
  }> = [
    {id: 'subjects', label: 'PYQs', icon: BookOpen},
    {id: 'web_pyqs', label: '80-PYQ', icon: Globe},
    {id: 'mock', label: 'Mocks', icon: Timer},
    {id: 'lens', label: 'Lens', icon: ScanSearch},
    {id: 'assistant', label: 'Teachers', icon: Bot},
  ];

  if (!index) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 editorial-canvas">
        <div className="w-full max-w-sm rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11182B] p-7 text-center shadow-lg">
          <div className="flex justify-center">
            <AnimatedLogo size="lg" showText={false} />
          </div>
          <h1 className="mt-4 font-display text-xl font-extrabold text-slate-900 dark:text-white">
            JEE CRUSH ♥️
          </h1>
          <p className="text-xs text-blue-700 dark:text-sky-400 font-semibold mt-0.5">
            Created by Jaswant P · JEE CENTRE SIVAGANGAI
          </p>
          {indexError ? (
            <>
              <p className="mt-2 text-sm text-rose-600 dark:text-rose-400">{indexError}</p>
              <button
                type="button"
                onClick={fetchIndex}
                className="mt-4 min-h-[42px] px-5 rounded-xl bg-[#0F4C81] text-white text-sm font-semibold cursor-pointer"
              >
                Retry
              </button>
            </>
          ) : (
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              Loading 4,294+ JEE Main PYQs...
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen editorial-canvas text-[#0F172A] dark:text-[#F1F5F9] flex">
      <OfflineIndicator />

      {/* Desktop Collapsible Left App Rail */}
      {!mockExamActive && (
        <aside
          className={`hidden lg:flex flex-col sticky top-0 h-screen shrink-0 border-r border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-[#0D1322] transition-[width] duration-200 ${
            sidebarMini ? 'w-[76px]' : 'w-64'
          }`}
        >
          {/* Brand Row with Animated Hexagonal Prism Crest */}
          <div
            className={`h-16 px-4 flex items-center border-b border-slate-100 dark:border-slate-800/80 ${
              sidebarMini ? 'justify-center' : 'gap-2.5'
            }`}
          >
            <AnimatedLogo size="sm" showText={false} />
            {!sidebarMini && (
              <div className="min-w-0">
                <div className="font-display font-extrabold text-[15px] tracking-tight text-slate-900 dark:text-white leading-tight whitespace-nowrap truncate">
                  JEE CRUSH ♥️
                </div>
                <div className="text-[10px] font-bold text-blue-700 dark:text-sky-400 truncate">
                  by Jaswant P
                </div>
              </div>
            )}
          </div>

          {/* Primary Navigation */}
          <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Main navigation">
            {desktopNavItems.map((item) => {
              const Icon = item.icon;
              const active = !practiceState && !listState && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavSelect(item.id)}
                  title={sidebarMini ? item.label : undefined}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full min-h-[42px] rounded-xl px-3 flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    sidebarMini ? 'justify-center px-0' : ''
                  } ${
                    active
                      ? 'bg-[#0F4C81] text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#151E35] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  {!sidebarMini && <span className="flex-1 text-left">{item.label}</span>}
                  {!sidebarMini && item.count !== undefined && item.count > 0 && (
                    <span
                      className={`font-mono text-xs tabular-nums ${
                        active ? 'text-sky-100' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => handleNavSelect('settings')}
              title={sidebarMini ? 'Settings & Special Access' : undefined}
              aria-current={
                !practiceState && !listState && activeTab === 'settings' ? 'page' : undefined
              }
              className={`w-full min-h-[42px] rounded-xl px-3 flex items-center gap-3 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                sidebarMini ? 'justify-center px-0' : ''
              } ${
                !practiceState && !listState && activeTab === 'settings'
                  ? 'bg-[#0F4C81] text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#151E35] hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Settings className="w-[18px] h-[18px] shrink-0" />
              {!sidebarMini && <span className="flex-1 text-left">Login &amp; Settings</span>}
            </button>
          </nav>

          {/* Bottom Utility Controls */}
          <div className="p-3 border-t border-slate-100 dark:border-slate-800/80 space-y-1.5">
            {user ? (
              <button
                type="button"
                onClick={() => handleNavSelect('settings')}
                className={`w-full min-h-[40px] rounded-xl px-2.5 flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#151E35] transition-colors cursor-pointer ${
                  sidebarMini ? 'justify-center px-0' : ''
                }`}
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Account'}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full shrink-0"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-[#0F4C81] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                    {(user.displayName || 'J')[0].toUpperCase()}
                  </span>
                )}
                {!sidebarMini && (
                  <span className="truncate flex-1 text-left">
                    {user.displayName || user.email}
                  </span>
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={authLoading}
                onClick={() => void handleSignInGoogle()}
                title="Sign in with Google"
                className={`w-full min-h-[40px] rounded-xl px-3 flex items-center gap-2.5 text-xs font-semibold bg-blue-600/10 dark:bg-blue-500/15 text-blue-700 dark:text-sky-300 hover:bg-blue-600/20 transition-colors cursor-pointer whitespace-nowrap ${
                  sidebarMini ? 'justify-center px-0' : ''
                }`}
              >
                <LogIn className="w-4 h-4 shrink-0" />
                {!sidebarMini && <span>Google Sign-In</span>}
              </button>
            )}

            <div className={sidebarMini ? 'flex justify-center' : ''}>
              <PWAInstallButton compact={sidebarMini} fullWidth={!sidebarMini} />
            </div>

            <button
              type="button"
              onClick={cycleTheme}
              title="Cycle theme (Paper / Obsidian / AMOLED / Sepia)"
              className={`w-full min-h-[38px] rounded-xl px-3 flex items-center gap-3 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#151E35] transition-colors whitespace-nowrap cursor-pointer ${
                sidebarMini ? 'justify-center px-0' : ''
              }`}
            >
              {isDarkTheme ? (
                <Sun className="w-4 h-4 shrink-0 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 shrink-0 text-blue-700" />
              )}
              {!sidebarMini && (
                <span>
                  {theme === 'amoled'
                    ? 'AMOLED Theme'
                    : theme === 'sepia'
                      ? 'Sepia Theme'
                      : theme === 'dark'
                        ? 'Obsidian Dark'
                        : 'Warm Paper'}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSidebarMini((m) => !m)}
              title={sidebarMini ? 'Expand sidebar' : 'Collapse sidebar'}
              className={`w-full min-h-[36px] rounded-xl px-3 flex items-center gap-3 text-xs font-medium text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#151E35] transition-colors whitespace-nowrap cursor-pointer ${
                sidebarMini ? 'justify-center px-0' : ''
              }`}
            >
              <ChevronLeft
                className={`w-4 h-4 shrink-0 transition-transform ${sidebarMini ? 'rotate-180' : ''}`}
              />
              {!sidebarMini && <span>Collapse</span>}
            </button>
          </div>
        </aside>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Universal Desktop Sticky Top Bar */}
        {!isFullFocus && (
          <header className="hidden lg:flex sticky top-0 z-30 h-14 px-6 border-b border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-[#0D1322]/90 backdrop-blur-md items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {canGoBack && (
                <button
                  type="button"
                  onClick={handleGlobalBack}
                  data-testid="global-back-btn"
                  aria-label="Go back to previous tab"
                  className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#FAF9F5] dark:bg-[#151E35] hover:border-blue-600 text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back</span>
                </button>
              )}

              <div className="flex items-center gap-2 min-w-0">
                <span className="font-display font-extrabold text-sm tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
                  JEE CRUSH ♥️
                </span>
                <span className="text-[11px] font-bold text-blue-700 dark:text-sky-400 whitespace-nowrap">
                  by Jaswant P
                </span>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                  {listState ? listState.title : TAB_TITLES[activeTab]}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {/* Special Access Status Button */}
              <button
                type="button"
                onClick={() => handleNavSelect('settings')}
                data-testid="header-access-btn"
                className={`min-h-[36px] px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                  specialAccessUnlocked
                    ? 'border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/35 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/35 text-amber-800 dark:text-amber-300 hover:bg-amber-100'
                }`}
              >
                {specialAccessUnlocked ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Special Access</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    <span>Unlock Access</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={cycleTheme}
                title="Switch theme"
                aria-label="Cycle theme"
                className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-600 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isDarkTheme ? (
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                ) : (
                  <Moon className="w-3.5 h-3.5 text-blue-700" />
                )}
                <span className="capitalize">{theme}</span>
              </button>

              {user ? (
                <button
                  type="button"
                  onClick={() => handleNavSelect('settings')}
                  className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-blue-600 inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Google user'}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full"
                    />
                  ) : (
                    <span className="w-5 h-5 rounded-full bg-[#0F4C81] text-white text-[10px] font-bold flex items-center justify-center">
                      {(user.displayName || 'J')[0].toUpperCase()}
                    </span>
                  )}
                  <span className="max-w-[120px] truncate">{user.displayName || 'Google'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void handleSignInGoogle()}
                  className="min-h-[36px] px-3 rounded-xl bg-[#0F4C81] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Google Login</span>
                </button>
              )}
            </div>
          </header>
        )}

        {/* Compact Mobile Top App Bar (54px) */}
        {!isFullFocus && (
          <header className="lg:hidden sticky top-0 z-30 h-[54px] px-3 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0D1322]/95 backdrop-blur-md flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              {canGoBack && (
                <button
                  type="button"
                  onClick={handleGlobalBack}
                  data-testid="mobile-back-btn"
                  aria-label="Go back"
                  className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => handleNavSelect('subjects')}
                className="flex items-center gap-2 min-w-0 cursor-pointer text-left"
              >
                <AnimatedLogo size="sm" showText={false} />
                <div className="min-w-0 leading-tight">
                  <div className="font-display font-extrabold text-[13px] tracking-tight text-slate-900 dark:text-white whitespace-nowrap truncate">
                    JEE CRUSH ♥️
                  </div>
                  <div className="text-[10px] font-bold text-blue-700 dark:text-sky-400 truncate">
                    by Jaswant P
                  </div>
                </div>
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => handleNavSelect('tracker')}
                aria-label="Study Plan"
                className={`min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center transition-colors ${
                  activeTab === 'tracker' && !listState
                    ? 'bg-[#0F4C81] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <CalendarCheck className="w-[17px] h-[17px]" />
              </button>
              <button
                type="button"
                onClick={() => handleNavSelect('stats')}
                aria-label="Analytics"
                className={`min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center transition-colors ${
                  activeTab === 'stats' && !listState
                    ? 'bg-[#0F4C81] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <BarChart3 className="w-[17px] h-[17px]" />
              </button>
              <button
                type="button"
                onClick={cycleTheme}
                aria-label="Switch theme"
                className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {isDarkTheme ? (
                  <Sun className="w-[17px] h-[17px] text-amber-400" />
                ) : (
                  <Moon className="w-[17px] h-[17px]" />
                )}
              </button>
              <button
                type="button"
                onClick={() => handleNavSelect('settings')}
                aria-label="Login, Special Access and Settings"
                className={`min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center transition-colors ${
                  activeTab === 'settings' && !listState
                    ? 'bg-[#0F4C81] text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Settings className="w-[17px] h-[17px]" />
              </button>
            </div>
          </header>
        )}

        {/* Active Screen */}
        <main className={`flex-1 ${!isFullFocus ? 'pb-20 lg:pb-8' : ''}`}>
          <Suspense
            fallback={
              <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] p-8 flex items-center justify-center gap-3 text-sm font-medium text-slate-500 dark:text-slate-400">
                  <div className="w-5 h-5 rounded-full border-2 border-slate-300 border-t-[#0F4C81] animate-spin" />
                  Loading workspace...
                </div>
              </div>
            }
          >
          {practiceState ? (
            <PracticeView
              questions={practiceState.questions}
              initialIndex={practiceState.initialIndex}
              contextTitle={practiceState.contextTitle}
              attempts={progress.att}
              bookmarks={progress.bm}
              notes={notes}
              aiSettings={aiSettings}
              aiHistory={aiHistory}
              modernPrefs={modernPrefs}
              fontScale={fontScale}
              specialAccessUnlocked={specialAccessUnlocked}
              openScratchpadSignal={openScratchpadSignal}
              onUnlockSpecialAccess={handleUnlockSpecialAccess}
              onGoToSettings={() => handleNavSelect('settings')}
              onToggleVoice={handleToggleVoice}
              onBack={() => {
                setPracticeState(null);
                setActivePracticeSnippet(undefined);
                if (!practiceState.returnToList) {
                  setListState(null);
                }
              }}
              onRecordAttempt={handleRecordAttempt}
              onToggleBookmark={handleToggleBookmark}
              onSaveNote={handleSaveNote}
              onRecordAIHistory={handleRecordAIHistory}
              onAskMentor={handleAskMentorFromPractice}
              onQuestionChange={handleQuestionChange}
              onToast={showToast}
            />
          ) : listState ? (
            <QuestionListView
              title={listState.title}
              subtitle={listState.subtitle}
              questions={listState.questions}
              loading={listState.loading}
              error={listState.error}
              years={index.years}
              attempts={progress.att}
              bookmarks={progress.bm}
              top1500Uids={top1500Uids}
              initialBankMode={listState.initialBankMode}
              showSubjectMeta={listState.showSubjectMeta}
              onBack={() => {
                const target = listState.returnTab;
                setListState(null);
                setActiveTab(target);
              }}
              onOpenQuestion={(filteredList, startIdx) => {
                setPracticeState({
                  contextTitle: listState.title,
                  questions: filteredList,
                  initialIndex: startIdx,
                  returnToList: true,
                });
              }}
            />
          ) : activeTab === 'subjects' ? (
            <SubjectsView
              index={index}
              activeSub={activeSub}
              bankMode={bankMode}
              top1500Uids={top1500Uids}
              attempts={progress.att}
              todayCount={dailyActivity.todayCount}
              streak={dailyActivity.streak}
              studyGoal={studyGoal}
              lastSession={progress.lastSession}
              onSelectSub={setActiveSub}
              onSelectBankMode={setBankMode}
              onOpenChapter={(ch, mode) => void openChapter(ch, mode)}
              onResumeLast={(ptr) => void handleResumeLast(ptr)}
              onNavigateTab={handleNavSelect}
            />
          ) : activeTab === 'web_pyqs' ? (
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7">
              <InternetPYQView
                index={index}
                savedQuestions={savedInternetPyqs}
                modernPrefs={modernPrefs}
                specialAccessUnlocked={specialAccessUnlocked}
                onUnlockSpecialAccess={handleUnlockSpecialAccess}
                onGoToSettings={() => handleNavSelect('settings')}
                onToggleVoice={handleToggleVoice}
                onSaveQuestions={handleSaveInternetPyqs}
                onPracticeQuestions={(qs, title) => {
                  setPracticeState({
                    contextTitle: title,
                    questions: qs,
                    initialIndex: 0,
                    returnToList: false,
                  });
                }}
                onShowToast={(msg) => showToast(msg, 'ok')}
              />
            </div>
          ) : activeTab === 'mock' ? (
            <MockTestView
              index={index}
              attempts={progress.att}
              history={progress.mockHistory || []}
              top1500Uids={top1500Uids}
              aiSettings={aiSettings}
              voiceEnabled={voiceEnabled}
              specialAccessUnlocked={specialAccessUnlocked}
              onUnlockSpecialAccess={handleUnlockSpecialAccess}
              onGoToSettings={() => handleNavSelect('settings')}
              onToggleVoice={handleToggleVoice}
              onCompleteMock={handleCompleteMock}
              onRecordAIHistory={handleRecordAIHistory}
              onActiveChange={setMockExamActive}
            />
          ) : activeTab === 'lens' ? (
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7">
              <AILensView
                aiSettings={aiSettings}
                aiHistory={aiHistory}
                autoCopyOnSearch={modernPrefs.autoCopyOnSearch}
                voiceEnabled={voiceEnabled}
                onToggleVoice={handleToggleVoice}
                specialAccessUnlocked={specialAccessUnlocked}
                onUnlockSpecialAccess={handleUnlockSpecialAccess}
                onGoToSettings={() => handleNavSelect('settings')}
                onRecordAIHistory={handleRecordAIHistory}
              />
            </div>
          ) : activeTab === 'assistant' ? (
            <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7">
              <AIAssistantView
                aiSettings={aiSettings}
                studyGoal={studyGoal}
                totalAttempted={totalAttempted}
                accuracy={overallAccuracy}
                weakChapters={weakChapters}
                voiceEnabled={voiceEnabled}
                onToggleVoice={handleToggleVoice}
                onExecuteAction={handleExecuteTomAction}
                initialPrompt={mentorPrefillPrompt}
                onConsumeInitialPrompt={() => setMentorPrefillPrompt(null)}
                autoCopyOnSearch={modernPrefs.autoCopyOnSearch}
                onRecordAIHistory={handleRecordAIHistory}
              />
            </div>
          ) : activeTab === 'tracker' ? (
            <TrackerView
              studyGoal={studyGoal}
              tasks={tasks}
              todayCount={dailyActivity.todayCount}
              streak={dailyActivity.streak}
              weakChapters={weakChapters}
              mistakeCount={mistakeCount}
              bookmarkCount={savedCount}
              onUpdateStudyGoal={handleUpdateStudyGoal}
              onAddTask={handleAddTask}
              onAddTasksBatch={handleAddTasksBatch}
              onToggleTask={handleToggleTask}
              onDeleteTask={handleDeleteTask}
              onOpenMistakes={() => handleNavSelect('mistakes')}
              onOpenSaved={() => handleNavSelect('saved')}
              onToast={showToast}
            />
          ) : activeTab === 'saved' ? (
            <VaultView
              mode="saved"
              index={index}
              attempts={progress.att}
              bookmarks={progress.bm}
              onOpenUids={(t, s, u) => void openUidSet(t, s, u)}
            />
          ) : activeTab === 'mistakes' ? (
            <VaultView
              mode="mistakes"
              index={index}
              attempts={progress.att}
              bookmarks={progress.bm}
              onOpenUids={(t, s, u) => void openUidSet(t, s, u)}
            />
          ) : activeTab === 'stats' ? (
            <StatsView
              index={index}
              attempts={progress.att}
              bookmarks={progress.bm}
              onOpenChapter={(ch) => void openChapter(ch, 'all')}
            />
          ) : (
            <SettingsView
              index={index}
              progress={progress}
              theme={theme}
              fontScale={fontScale}
              user={user}
              authLoading={authLoading}
              cloudSynced={cloudSynced}
              aiSettings={aiSettings}
              modernPrefs={modernPrefs}
              aiHistory={aiHistory}
              specialAccessUnlocked={specialAccessUnlocked}
              onUnlockSpecialAccess={handleUnlockSpecialAccess}
              onLockSpecialAccess={handleLockSpecialAccess}
              onSignInGoogle={() => void handleSignInGoogle()}
              onSignOut={() => void handleSignOut()}
              onUpdateAISettings={handleUpdateAISettings}
              onUpdateModernPrefs={handleUpdateModernPrefs}
              onChangeTheme={setTheme}
              onChangeFontScale={(s) => {
                setFontScale(s);
                saveFontScale(s);
              }}
              onRestoreProgress={(next) => {
                setProgress(next);
                saveProgress(next);
              }}
              onResetProgress={() => {
                const empty = createEmptyProgress();
                setProgress(empty);
                saveProgress(empty);
              }}
              onToast={showToast}
            />
          )}
          </Suspense>
        </main>

        {/* Mobile Fixed Bottom Tab Bar */}
        {!isFullFocus && (
          <nav
            aria-label="Mobile navigation"
            className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0D1322]/95 backdrop-blur-md pb-safe"
          >
            <div className="grid grid-cols-5 h-[56px]">
              {mobileBottomItems.map((item) => {
                const Icon = item.icon;
                const active = !listState && activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavSelect(item.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                      active
                        ? 'text-blue-700 dark:text-sky-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    <Icon
                      className={`w-[19px] h-[19px] ${active ? 'stroke-[2.3]' : 'stroke-[1.8]'}`}
                    />
                    <span className="text-[10px] font-semibold tracking-tight leading-none whitespace-nowrap">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </div>

      {/* Movable Floating Friendly Creature Tom across ALL pages */}
      {!mockExamActive && (
        <FloatingTomWidget
          aiSettings={aiSettings}
          voiceEnabled={voiceEnabled}
          onToggleVoice={handleToggleVoice}
          onExecuteAction={handleExecuteTomAction}
          inPractice={Boolean(practiceState)}
          activeContext={{
            activeTab: TAB_TITLES[activeTab],
            activeChapter: practiceState?.contextTitle || listState?.title,
            activeQuestionSnippet: activePracticeSnippet,
            totalAttempted,
            accuracy: overallAccuracy,
          }}
        />
      )}

      {/* Transient Toast Notification */}
      {toastState && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold shadow-xl border transition-all whitespace-nowrap ${
            isFullFocus ? 'bottom-20 sm:bottom-6' : 'bottom-20 lg:bottom-6'
          } ${
            toastState.tone === 'ok'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : toastState.tone === 'bad'
                ? 'bg-rose-600 text-white border-rose-500'
                : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-800 dark:border-slate-200'
          }`}
        >
          {toastState.message}
        </div>
      )}
    </div>
  );
}
