import type {SubjectKey, TeacherId} from '../types';

export const VISUAL_ASSETS = {
  heroStudio: '/src/assets/images/hero_jeecrush_studio_1796992495202.jpg',
  subjectPhysics: '/src/assets/images/subject_physics_banner_1796992493601.jpg',
  subjectChemistry: '/src/assets/images/subject_chemistry_banner_1796992494644.jpg',
  subjectMaths: '/src/assets/images/subject_maths_banner_1796992495769.jpg',
  aiLens: '/src/assets/images/feature_ai_lens_solver_1796992495848.jpg',
  cbtArena: '/src/assets/images/feature_cbt_mock_arena_1796992498723.jpg',
  aiMentor: '/src/assets/images/banner_ai_mentor_studio_1796996657258.jpg',
  studyTracker: '/src/assets/images/banner_study_tracker_plan_1796996656786.jpg',
  internetPyqHub: '/src/assets/images/banner_internet_pyq_hub_1796996676774.jpg',
  analyticsMastery: '/src/assets/images/banner_analytics_mastery_1796996688699.jpg',
  topicVisualLab: '/src/assets/images/banner_topic_visual_lab_1797069876454.jpg',
  // Brand-new friendly creature mascot Tom + stylized 3D animated teachers
  creatureTom: '/src/assets/images/creature_tom_mascot_1797070155738.jpg',
  teacherPhysics: '/src/assets/images/anime_teacher_physics_siddharth_1797070162782.jpg',
  teacherChemistry: '/src/assets/images/anime_teacher_chemistry_kavya_1797070154834.jpg',
  teacherMaths: '/src/assets/images/anime_teacher_maths_devansh_1797070160476.jpg',
} as const;

export interface TeacherProfile {
  id: TeacherId;
  name: string;
  shortName: string;
  role: string;
  subjectLabel: string;
  subjectKey?: SubjectKey;
  avatar: string;
  accentBg: string;
  accentText: string;
  ringClass: string;
  voiceRate: number;
  voicePitch: number;
  greeting: string;
  quickPrompts: string[];
}

export const TEACHER_PROFILES: Record<TeacherId, TeacherProfile> = {
  tom: {
    id: 'tom',
    name: 'Tom',
    shortName: 'Tom · Study Creature',
    role: 'Friendly Celestial Fox-Owl Study Companion',
    subjectLabel: 'All Subjects · Full App Controls',
    avatar: VISUAL_ASSETS.creatureTom,
    accentBg: 'bg-blue-700',
    accentText: 'text-blue-700 dark:text-sky-400',
    ringClass: 'ring-blue-500/40',
    voiceRate: 1.04,
    voicePitch: 1.08,
    greeting:
      "Hoo-hoo! I'm **Tom**, your friendly celestial owl-fox study creature! Ask me any Physics, Chemistry, or Maths doubt, or tell me to open ExamPrepKaro mocks, switch themes, add study tasks, or jump to any chapter!",
    quickPrompts: [
      'Open ExamPrepKaro NTA Mock Tests',
      'Switch theme to AMOLED dark mode',
      'Explain Gauss Law with a quick JEE shortcut',
      'Add Electrostatics revision to my Study Plan',
    ],
  },
  physics: {
    id: 'physics',
    name: 'Prof. Siddharth',
    shortName: 'Prof. Siddharth · Physics',
    role: 'Senior JEE Physics Faculty',
    subjectLabel: 'Mechanics, EM, Optics & Modern Physics',
    subjectKey: 'ph',
    avatar: VISUAL_ASSETS.teacherPhysics,
    accentBg: 'bg-sky-700',
    accentText: 'text-sky-700 dark:text-sky-400',
    ringClass: 'ring-sky-500/40',
    voiceRate: 1.0,
    voicePitch: 0.94,
    greeting:
      "Namaste! I'm **Prof. Siddharth**, your Physics mentor. Let's crack Free Body Diagrams, Circuits, Ray Optics, and Modern Physics with crystal-clear intuition and speed.",
    quickPrompts: [
      'Give me a 60-second Rotational Mechanics FBD checklist',
      'High-yield Modern Physics formulas for JEE Main',
      'How to avoid sign errors in Ray Optics mirror & lens formulas?',
      'Explain LCR resonance & Q-factor visually',
    ],
  },
  chemistry: {
    id: 'chemistry',
    name: 'Dr. Kavya',
    shortName: 'Dr. Kavya · Chemistry',
    role: 'Senior JEE Chemistry Faculty',
    subjectLabel: 'Physical, Organic & NCERT Inorganic',
    subjectKey: 'ch',
    avatar: VISUAL_ASSETS.teacherChemistry,
    accentBg: 'bg-emerald-700',
    accentText: 'text-emerald-700 dark:text-emerald-400',
    ringClass: 'ring-emerald-500/40',
    voiceRate: 1.04,
    voicePitch: 1.12,
    greeting:
      "Hello! I'm **Dr. Kavya**, your Chemistry mentor. Ask me anything about Organic mechanisms, NCERT Inorganic exceptions, Coordination Compounds, or Physical Chemistry numericals.",
    quickPrompts: [
      'Compare SN1, SN2, E1, and E2 conditions in a crisp table',
      'Top NCERT Coordination Compounds exceptions for JEE Main',
      'Quick Electrochemistry Nernst equation shortcut',
      'Explain Aldol vs Cannizzaro reaction mechanism',
    ],
  },
  maths: {
    id: 'maths',
    name: 'Prof. Devansh',
    shortName: 'Prof. Devansh · Maths',
    role: 'Senior JEE Mathematics Faculty',
    subjectLabel: 'Calculus, Algebra, Coordinate & 3D',
    subjectKey: 'ma',
    avatar: VISUAL_ASSETS.teacherMaths,
    accentBg: 'bg-amber-700',
    accentText: 'text-amber-700 dark:text-amber-400',
    ringClass: 'ring-amber-500/40',
    voiceRate: 0.99,
    voicePitch: 0.92,
    greeting:
      "Welcome! I'm **Prof. Devansh**, your Mathematics mentor. Let's sharpen your Calculus, Matrices, Vectors 3D, and Coordinate Geometry speed with exam-tested tricks.",
    quickPrompts: [
      'King property & Leibniz rule tricks for Definite Integration',
      'Shortest distance between skew lines in Vectors & 3D',
      'Cayley-Hamilton shortcut for Matrices & Determinants',
      'Bayes Theorem quick setup for JEE Main Probability',
    ],
  },
};

export const TEACHER_LIST: TeacherProfile[] = [
  TEACHER_PROFILES.tom,
  TEACHER_PROFILES.physics,
  TEACHER_PROFILES.chemistry,
  TEACHER_PROFILES.maths,
];

export const SUBJECT_BANNER_MAP: Record<
  SubjectKey,
  {
    src: string;
    alt: string;
    subtitle: string;
    accentClass: string;
    gradientFallback: string;
  }
> = {
  ph: {
    src: VISUAL_ASSETS.subjectPhysics,
    alt: 'Optical prism and physics laboratory optics banner',
    subtitle: 'Mechanics, Electromagnetism, Optics & Modern Physics PYQs',
    accentClass: 'text-sky-300',
    gradientFallback: 'from-slate-900 via-sky-950 to-slate-900',
  },
  ch: {
    src: VISUAL_ASSETS.subjectChemistry,
    alt: 'Laboratory glassware and molecular structure chemistry banner',
    subtitle: 'Physical, Organic Reactions, Coordination & Inorganic PYQs',
    accentClass: 'text-emerald-300',
    gradientFallback: 'from-slate-900 via-emerald-950 to-slate-900',
  },
  ma: {
    src: VISUAL_ASSETS.subjectMaths,
    alt: 'Geometric wireframe and calculus surfaces mathematics banner',
    subtitle: 'Calculus, Coordinate Geometry, Algebra & Vectors 3D PYQs',
    accentClass: 'text-amber-300',
    gradientFallback: 'from-slate-900 via-amber-950 to-slate-900',
  },
};
