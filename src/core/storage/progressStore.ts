export type AppLang = 'ar' | 'en' | 'fr';

export interface SavedCustomLimit {
  id: string;
  title: string;
  expr_raw: string;
  var_name: 'x' | 'n';
  point_raw: string;
  side: 'both' | 'right' | 'left';
  createdAt: number;
}

export interface TechniqueStats {
  attempts: number;
  shattered: number;
  pureSolo: number;
  trapsCaught: number;
  bestSteps: number | null;
}

export interface EulerProgressData {
  lang: AppLang;
  soundEnabled: boolean;
  xrayEnabled: boolean;
  strictMode: boolean;
  totalShattered: number;
  pureSoloCount: number;
  perfect20Count: number;
  trapsImmunity: number;
  streak: number;
  bestStreak: number;
  byTechnique: Record<string, TechniqueStats>;
  customVault: SavedCustomLimit[];
}

const STORAGE_KEY = 'euler_forge_progress_v1';

const DEFAULT_STATS: TechniqueStats = {
  attempts: 0,
  shattered: 0,
  pureSolo: 0,
  trapsCaught: 0,
  bestSteps: null,
};

export const LIMITS_TECHNIQUE_IDS = [
  'poly_factor',
  'sqrt_conjugate',
  'trig',
  'nth_root',
  'ln_limits',
  'exp_limits',
  'add_sub_zero',
  'hybrid',
  'seq_limits',
] as const;

export function createDefaultProgress(): EulerProgressData {
  const byTech: Record<string, TechniqueStats> = {};
  for (const t of LIMITS_TECHNIQUE_IDS) {
    byTech[t] = { ...DEFAULT_STATS };
  }
  return {
    lang: 'ar',
    soundEnabled: true,
    xrayEnabled: true,
    strictMode: true,
    totalShattered: 0,
    pureSoloCount: 0,
    perfect20Count: 0,
    trapsImmunity: 0,
    streak: 0,
    bestStreak: 0,
    byTechnique: byTech,
    customVault: [],
  };
}

export function loadProgress(): EulerProgressData {
  if (typeof window === 'undefined') return createDefaultProgress();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<EulerProgressData>;
    const def = createDefaultProgress();
    return {
      ...def,
      ...parsed,
      byTechnique: { ...def.byTechnique, ...(parsed.byTechnique ?? {}) },
      customVault: Array.isArray(parsed.customVault) ? parsed.customVault : [],
    };
  } catch {
    return createDefaultProgress();
  }
}

export function saveProgress(data: EulerProgressData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordBossVictory(
  data: EulerProgressData,
  technique: string,
  steps: number,
  usedReveal: boolean,
  isPerfect20 = false
): EulerProgressData {
  const prevTech = data.byTechnique[technique] ?? { ...DEFAULT_STATS };
  const nextTech: TechniqueStats = {
    attempts: prevTech.attempts + 1,
    shattered: prevTech.shattered + 1,
    pureSolo: prevTech.pureSolo + (usedReveal ? 0 : 1),
    trapsCaught: prevTech.trapsCaught,
    bestSteps: prevTech.bestSteps === null ? steps : Math.min(prevTech.bestSteps, steps),
  };
  const streak = data.streak + 1;
  const next: EulerProgressData = {
    ...data,
    totalShattered: data.totalShattered + 1,
    pureSoloCount: data.pureSoloCount + (usedReveal ? 0 : 1),
    perfect20Count: (data.perfect20Count ?? 0) + (isPerfect20 && !usedReveal ? 1 : 0),
    streak,
    bestStreak: Math.max(data.bestStreak, streak),
    byTechnique: {
      ...data.byTechnique,
      [technique]: nextTech,
    },
  };
  saveProgress(next);
  return next;
}

export function recordTrapCaught(data: EulerProgressData, technique: string): EulerProgressData {
  const prevTech = data.byTechnique[technique] ?? { ...DEFAULT_STATS };
  const next: EulerProgressData = {
    ...data,
    trapsImmunity: data.trapsImmunity + 1,
    byTechnique: {
      ...data.byTechnique,
      [technique]: { ...prevTech, trapsCaught: prevTech.trapsCaught + 1 },
    },
  };
  saveProgress(next);
  return next;
}

export function saveCustomLimitToVault(
  data: EulerProgressData,
  item: Omit<SavedCustomLimit, 'id' | 'createdAt'>
): EulerProgressData {
  const entry: SavedCustomLimit = {
    ...item,
    id: `custom_${Date.now()}`,
    createdAt: Date.now(),
  };
  const next: EulerProgressData = {
    ...data,
    customVault: [entry, ...data.customVault.filter((c) => c.expr_raw !== item.expr_raw || c.point_raw !== item.point_raw)].slice(0, 60),
  };
  saveProgress(next);
  return next;
}

export function deleteCustomLimit(data: EulerProgressData, id: string): EulerProgressData {
  const next: EulerProgressData = {
    ...data,
    customVault: data.customVault.filter((c) => c.id !== id),
  };
  saveProgress(next);
  return next;
}
