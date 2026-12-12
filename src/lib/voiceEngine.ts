import type {TeacherId} from '../types';

export function latexToSpeechText(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';

  let text = raw;

  text = text.replace(/```(?:svg|xml|html|json|js|ts|python)?[\s\S]*?```/gi, ' ');
  text = text.replace(/<svg[\s\S]*?<\/svg>/gi, ' ');
  text = text.replace(/\[\[ACTION:[^\]]+\]\]/g, ' ');

  for (let pass = 0; pass < 2; pass++) {
    text = text.replace(/\\d?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '$1 over $2');
  }
  text = text.replace(/\\sqrt\s*\{([^{}]+)\}/g, 'square root of $1');
  text = text.replace(/\\vec\s*\{([^{}]+)\}/g, 'vector $1');
  text = text.replace(/\\hat\s*\{([^{}]+)\}/g, '$1 cap');
  text = text.replace(/\\bar\s*\{([^{}]+)\}/g, '$1 bar');
  text = text.replace(/\\text\s*\{([^{}]+)\}/g, '$1');
  text = text.replace(/\\mathrm\s*\{([^{}]+)\}/g, '$1');
  text = text.replace(/\\mathbf\s*\{([^{}]+)\}/g, '$1');

  const symbolMap: Array<[RegExp, string]> = [
    [/\\times/g, ' times '],
    [/\\cdot/g, ' dot '],
    [/\\div/g, ' divided by '],
    [/\\pm/g, ' plus or minus '],
    [/\\mp/g, ' minus or plus '],
    [/\\leq|\\le\b/g, ' less than or equal to '],
    [/\\geq|\\ge\b/g, ' greater than or equal to '],
    [/\\neq|\\ne\b/g, ' not equal to '],
    [/\\approx/g, ' approximately equal to '],
    [/\\propto/g, ' proportional to '],
    [/\\infty/g, ' infinity '],
    [/\\rightarrow|\\to\b/g, ' gives '],
    [/\\Rightarrow/g, ' implies '],
    [/\\rightleftharpoons|\\leftrightarrow/g, ' in equilibrium with '],
    [/\\int/g, ' integral of '],
    [/\\sum/g, ' sum of '],
    [/\\partial/g, ' partial '],
    [/\\Delta/g, ' delta '],
    [/\\delta/g, ' delta '],
    [/\\theta/g, ' theta '],
    [/\\phi|\\varphi/g, ' phi '],
    [/\\alpha/g, ' alpha '],
    [/\\beta/g, ' beta '],
    [/\\gamma/g, ' gamma '],
    [/\\lambda/g, ' lambda '],
    [/\\mu/g, ' mu '],
    [/\\omega/g, ' omega '],
    [/\\Omega/g, ' ohm '],
    [/\\pi/g, ' pi '],
    [/\\sigma/g, ' sigma '],
    [/\\rho/g, ' rho '],
    [/\\epsilon|\\varepsilon/g, ' epsilon '],
    [/\\eta/g, ' eta '],
    [/\\nu/g, ' nu '],
    [/\\tau/g, ' tau '],
    [/\\degree|\^\\circ/g, ' degrees '],
    [/\\sin\b/g, ' sine '],
    [/\\cos\b/g, ' cosine '],
    [/\\tan\b/g, ' tangent '],
    [/\\ln\b/g, ' natural log '],
    [/\\log\b/g, ' log '],
    [/\\left|\\right/g, ' '],
  ];

  for (const [pattern, replacement] of symbolMap) {
    text = text.replace(pattern, replacement);
  }

  text = text.replace(/\^2\b|\^\{2\}/g, ' squared');
  text = text.replace(/\^3\b|\^\{3\}/g, ' cubed');
  text = text.replace(/\^\{([^{}]+)\}/g, ' to the power $1');
  text = text.replace(/\^([a-zA-Z0-9-]+)/g, ' to the power $1');
  text = text.replace(/_\{([^{}]+)\}/g, ' $1');
  text = text.replace(/_([a-zA-Z0-9]+)/g, ' $1');

  text = text
    .replace(/\$\$|\\\[|\\\]|\\\(|\\\)/g, ' ')
    .replace(/\$/g, ' ')
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[{}]/g, ' ')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();

  return text.slice(0, 1600);
}

const PERSONA_VOICE_TUNING: Record<TeacherId, {rate: number; pitch: number; preferFemale?: boolean}> = {
  tom: {rate: 1.05, pitch: 1.08},
  physics: {rate: 1.0, pitch: 0.94},
  chemistry: {rate: 1.04, pitch: 1.12, preferFemale: true},
  maths: {rate: 0.99, pitch: 0.92},
};

type SpeakingListener = (speakingId: string | null) => void;
const listeners = new Set<SpeakingListener>();
let currentSpeakingId: string | null = null;

function notifySpeaking(id: string | null) {
  currentSpeakingId = id;
  listeners.forEach((fn) => fn(id));
}

export function subscribeSpeakingState(fn: SpeakingListener): () => void {
  listeners.add(fn);
  fn(currentSpeakingId);
  return () => {
    listeners.delete(fn);
  };
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking(): void {
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  notifySpeaking(null);
}

export function speakTeacherText(
  rawText: string,
  options?: {
    id?: string;
    teacherId?: TeacherId;
    onEnd?: () => void;
  },
): boolean {
  if (!isSpeechSynthesisSupported()) return false;
  const spoken = latexToSpeechText(rawText);
  if (!spoken) return false;

  stopSpeaking();

  const utterance = new SpeechSynthesisUtterance(spoken);
  const tuning = PERSONA_VOICE_TUNING[options?.teacherId || 'tom'];
  utterance.rate = tuning.rate;
  utterance.pitch = tuning.pitch;
  utterance.lang = 'en-IN';

  try {
    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      const englishVoices = voices.filter((v) => /^en/i.test(v.lang));
      const picked =
        englishVoices.find((v) =>
          tuning.preferFemale
            ? /female|samantha|victoria|google uk english female|heera|neerja|veena/i.test(v.name)
            : /en-IN|rishi|daniel|google us english|alex|david/i.test(`${v.lang} ${v.name}`),
        ) ||
        englishVoices.find((v) => /en-IN/i.test(v.lang)) ||
        englishVoices[0];
      if (picked) utterance.voice = picked;
    }
  } catch {
    // default voice
  }

  const speakId = options?.id || `tts_${Date.now()}`;
  utterance.onstart = () => notifySpeaking(speakId);
  utterance.onend = () => {
    if (currentSpeakingId === speakId) notifySpeaking(null);
    options?.onEnd?.();
  };
  utterance.onerror = () => {
    if (currentSpeakingId === speakId) notifySpeaking(null);
    options?.onEnd?.();
  };

  notifySpeaking(speakId);
  try {
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    notifySpeaking(null);
    return false;
  }
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: {results: ArrayLike<ArrayLike<{transcript: string}>>}) => void) | null;
  onerror: ((ev: {error?: string}) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function isVoiceInputSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startVoiceInput(
  onTranscript: (text: string) => void,
  onEnd: (errorMsg?: string) => void,
): (() => void) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRecognition;
    webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) {
    onEnd('Voice microphone input is not supported in this browser.');
    return null;
  }

  try {
    const rec = new Ctor();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let finished = false;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) onTranscript(transcript);
    };
    rec.onerror = (ev) => {
      if (!finished) {
        finished = true;
        onEnd(ev.error === 'not-allowed' ? 'Microphone permission denied.' : undefined);
      }
    };
    rec.onend = () => {
      if (!finished) {
        finished = true;
        onEnd();
      }
    };
    rec.start();
    return () => {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    };
  } catch {
    onEnd('Could not start microphone.');
    return null;
  }
}
