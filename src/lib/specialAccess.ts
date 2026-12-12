/**
 * Special Access Pass Controller for JEE CRUSH ♥️
 * Unlocks restricted AI Visual Solutions & Premium Resources strictly for users
 * who activate the official access code in Login / Settings.
 */

export const SPECIAL_ACCESS_STORAGE_KEY = 'jeecrush.specialAccess.v1';

// Official special access code (matched case-insensitively after trimming)
const OFFICIAL_CODE_NORMALIZED = 'iitwallah';

export function normalizeAccessCode(input: string): string {
  return String(input || '').trim().toLowerCase();
}

export function isValidSpecialAccessCode(input: string): boolean {
  return normalizeAccessCode(input) === OFFICIAL_CODE_NORMALIZED;
}

export function loadSpecialAccessUnlocked(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(SPECIAL_ACCESS_STORAGE_KEY) === 'unlocked:iitwallah';
  } catch {
    return false;
  }
}

export function saveSpecialAccessUnlocked(unlocked: boolean): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (unlocked) {
      localStorage.setItem(SPECIAL_ACCESS_STORAGE_KEY, 'unlocked:iitwallah');
    } else {
      localStorage.removeItem(SPECIAL_ACCESS_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function attemptSpecialAccessUnlock(codeInput: string): {
  ok: boolean;
  message: string;
} {
  const cleaned = normalizeAccessCode(codeInput);
  if (!cleaned) {
    return {ok: false, message: 'Please enter your Special Access code.'};
  }
  if (!isValidSpecialAccessCode(cleaned)) {
    return {
      ok: false,
      message: 'Invalid access code. Only authorized students with the special code can unlock this pass.',
    };
  }
  saveSpecialAccessUnlocked(true);
  return {
    ok: true,
    message: 'Special Access unlocked! All AI Visual Solutions & premium resources are now active.',
  };
}
