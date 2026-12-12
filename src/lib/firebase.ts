import {initializeApp} from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AIHistoryEntry,
  AIServiceSettings,
  MistakeTag,
  QuestionNoteRecord,
  StudyTask,
  SubjectKey,
} from '../types';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({prompt: 'select_account'});

// Startup connection check (mandatory per firebase-integration-rpc)
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function subscribeToAuth(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || `id_${Date.now()}`;
}

export interface CloudUserProfile {
  uid: string;
  displayName: string;
  email: string;
  targetExam: string;
  targetDate: string;
  targetPercentile: string;
  dailyGoal: number;
  aiSearchGrounding: boolean;
  aiReasoningMode: AIServiceSettings['reasoningMode'];
  aiSolutionStyle: AIServiceSettings['solutionStyle'];
}

export const DEFAULT_AI_SETTINGS: AIServiceSettings = {
  searchGrounding: true,
  reasoningMode: 'fast',
  solutionStyle: 'exam_shortcut',
};

export async function ensureUserProfile(
  user: User,
  defaults: {
    targetExam: string;
    targetDate: string;
    targetPercentile: string;
    dailyGoal: number;
    aiSettings: AIServiceSettings;
  },
): Promise<CloudUserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        uid: user.uid,
        displayName: String(data.displayName || user.displayName || 'JEE Aspirant').slice(0, 120),
        email: String(data.email || user.email || '').slice(0, 200),
        targetExam: String(data.targetExam || defaults.targetExam).slice(0, 80),
        targetDate: String(data.targetDate || defaults.targetDate).slice(0, 20),
        targetPercentile: String(data.targetPercentile || defaults.targetPercentile).slice(0, 20),
        dailyGoal: Number(data.dailyGoal) || defaults.dailyGoal,
        aiSearchGrounding:
          typeof data.aiSearchGrounding === 'boolean'
            ? data.aiSearchGrounding
            : defaults.aiSettings.searchGrounding,
        aiReasoningMode: data.aiReasoningMode === 'deep' ? 'deep' : 'fast',
        aiSolutionStyle:
          data.aiSolutionStyle === 'detailed_steps' || data.aiSolutionStyle === 'concept_first'
            ? data.aiSolutionStyle
            : 'exam_shortcut',
      };
    }

    const payload = {
      uid: user.uid,
      displayName: (user.displayName || 'JEE Aspirant').slice(0, 120),
      email: (user.email || '').slice(0, 200),
      targetExam: defaults.targetExam.slice(0, 80),
      targetDate: defaults.targetDate.slice(0, 20),
      targetPercentile: defaults.targetPercentile.slice(0, 20),
      dailyGoal: Math.min(300, Math.max(1, Math.round(defaults.dailyGoal))),
      aiSearchGrounding: Boolean(defaults.aiSettings.searchGrounding),
      aiReasoningMode: defaults.aiSettings.reasoningMode,
      aiSolutionStyle: defaults.aiSettings.solutionStyle,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      uid: payload.uid,
      displayName: payload.displayName,
      email: payload.email,
      targetExam: payload.targetExam,
      targetDate: payload.targetDate,
      targetPercentile: payload.targetPercentile,
      dailyGoal: payload.dailyGoal,
      aiSearchGrounding: payload.aiSearchGrounding,
      aiReasoningMode: payload.aiReasoningMode,
      aiSolutionStyle: payload.aiSolutionStyle,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudAISettings(
  userId: string,
  settings: AIServiceSettings,
): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      aiSearchGrounding: Boolean(settings.searchGrounding),
      aiReasoningMode: settings.reasoningMode === 'deep' ? 'deep' : 'fast',
      aiSolutionStyle: settings.solutionStyle,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudStudyGoal(
  userId: string,
  goal: {targetExam: string; targetDate: string; targetPercentile: string; dailyGoal: number},
): Promise<void> {
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      targetExam: goal.targetExam.slice(0, 80),
      targetDate: goal.targetDate.slice(0, 20),
      targetPercentile: goal.targetPercentile.slice(0, 20),
      dailyGoal: Math.min(300, Math.max(1, Math.round(goal.dailyGoal))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchCloudTasks(userId: string): Promise<StudyTask[]> {
  const path = `users/${userId}/tasks`;
  try {
    const q = query(
      collection(db, 'users', userId, 'tasks'),
      where('ownerId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title || ''),
        subject: (data.subject as SubjectKey | 'all') || 'all',
        chapter: String(data.chapter || ''),
        dueDate: String(data.dueDate || ''),
        priority: (data.priority as StudyTask['priority']) || 'medium',
        completed: Boolean(data.completed),
        createdAt:
          typeof data.createdAt?.toMillis === 'function' ? data.createdAt.toMillis() : Date.now(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudTask(userId: string, task: StudyTask): Promise<void> {
  const safeId = sanitizeId(task.id);
  const path = `users/${userId}/tasks/${safeId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'tasks', safeId), {
      ownerId: userId,
      title: task.title.trim().slice(0, 180) || 'Study Task',
      subject: ['ph', 'ch', 'ma', 'all'].includes(task.subject) ? task.subject : 'all',
      chapter: task.chapter.trim().slice(0, 120),
      dueDate: task.dueDate.slice(0, 20),
      priority: ['high', 'medium', 'low'].includes(task.priority) ? task.priority : 'medium',
      completed: Boolean(task.completed),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCloudTask(
  userId: string,
  taskId: string,
  completed: boolean,
): Promise<void> {
  const safeId = sanitizeId(taskId);
  const path = `users/${userId}/tasks/${safeId}`;
  try {
    await updateDoc(doc(db, 'users', userId, 'tasks', safeId), {
      completed: Boolean(completed),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudTask(userId: string, taskId: string): Promise<void> {
  const safeId = sanitizeId(taskId);
  const path = `users/${userId}/tasks/${safeId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'tasks', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCloudNotes(
  userId: string,
): Promise<Record<string, QuestionNoteRecord>> {
  const path = `users/${userId}/notes`;
  try {
    const q = query(
      collection(db, 'users', userId, 'notes'),
      where('ownerId', '==', userId),
      limit(150),
    );
    const snap = await getDocs(q);
    const out: Record<string, QuestionNoteRecord> = {};
    for (const d of snap.docs) {
      const data = d.data();
      const qUid = String(data.questionUid || d.id);
      out[qUid] = {
        questionUid: qUid,
        note: String(data.note || ''),
        mistakeTag: (data.mistakeTag as MistakeTag) || 'none',
        updatedAt:
          typeof data.updatedAt?.toMillis === 'function' ? data.updatedAt.toMillis() : Date.now(),
      };
    }
    return out;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudNote(
  userId: string,
  record: QuestionNoteRecord,
): Promise<void> {
  const safeId = sanitizeId(record.questionUid);
  const path = `users/${userId}/notes/${safeId}`;
  const ref = doc(db, 'users', userId, 'notes', safeId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        note: record.note.slice(0, 1200),
        mistakeTag: record.mistakeTag,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: userId,
        questionUid: safeId,
        note: record.note.slice(0, 1200),
        mistakeTag: record.mistakeTag,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchCloudAIHistory(userId: string): Promise<AIHistoryEntry[]> {
  const path = `users/${userId}/aiHistory`;
  try {
    const q = query(
      collection(db, 'users', userId, 'aiHistory'),
      where('ownerId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        kind: (data.kind as AIHistoryEntry['kind']) || 'solve',
        title: String(data.title || ''),
        summary: String(data.summary || ''),
        createdAt:
          typeof data.createdAt?.toMillis === 'function' ? data.createdAt.toMillis() : Date.now(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudAIHistory(
  userId: string,
  entry: AIHistoryEntry,
): Promise<void> {
  const safeId = sanitizeId(entry.id);
  const path = `users/${userId}/aiHistory/${safeId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'aiHistory', safeId), {
      ownerId: userId,
      kind: entry.kind,
      title: entry.title.trim().slice(0, 160) || 'Gemini AI Solution',
      summary: entry.summary.slice(0, 4000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncCloudProgressSummary(
  userId: string,
  summary: {
    totalAttempted: number;
    totalCorrect: number;
    bookmarkCount: number;
    mockCount: number;
    streakDays: number;
  },
): Promise<void> {
  const path = `users/${userId}/progress/summary`;
  const ref = doc(db, 'users', userId, 'progress', 'summary');
  try {
    const existing = await getDoc(ref);
    const payload = {
      ownerId: userId,
      totalAttempted: Math.max(0, Math.min(50000, summary.totalAttempted)),
      totalCorrect: Math.max(0, Math.min(50000, summary.totalCorrect)),
      bookmarkCount: Math.max(0, Math.min(50000, summary.bookmarkCount)),
      mockCount: Math.max(0, Math.min(10000, summary.mockCount)),
      streakDays: Math.max(0, Math.min(5000, summary.streakDays)),
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(ref, {
        totalAttempted: payload.totalAttempted,
        totalCorrect: payload.totalCorrect,
        bookmarkCount: payload.bookmarkCount,
        mockCount: payload.mockCount,
        streakDays: payload.streakDays,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
