import type { ConfigData, EvalMetrics } from "../types";

const EVAL_KEY = "agentshield-eval-cache-v1";
const CONFIG_KEY = "agentshield-config-cache-v1";

interface CachedEntry<T> {
  data: T;
  savedAt: number;
}

function readCache<T>(key: string): CachedEntry<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedEntry<T>;
    if (!parsed || typeof parsed !== "object" || !parsed.data || typeof parsed.savedAt !== "number") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T): void {
  if (typeof window === "undefined") return;
  try {
    const entry: CachedEntry<T> = { data, savedAt: Date.now() };
    window.localStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // ignore storage quota or privacy-mode errors
  }
}

export function loadCachedEval(): CachedEntry<EvalMetrics> | null {
  const entry = readCache<EvalMetrics>(EVAL_KEY);
  if (
    !entry ||
    typeof entry.data.attack_variants !== "number" ||
    typeof entry.data.asr_shield_off !== "number" ||
    typeof entry.data.asr_shield_on !== "number"
  ) {
    return null;
  }
  return entry;
}

export function saveCachedEval(data: EvalMetrics): void {
  writeCache(EVAL_KEY, data);
}

export function loadCachedConfig(): ConfigData | null {
  return readCache<ConfigData>(CONFIG_KEY)?.data ?? null;
}

export function saveCachedConfig(data: ConfigData): void {
  writeCache(CONFIG_KEY, data);
}
