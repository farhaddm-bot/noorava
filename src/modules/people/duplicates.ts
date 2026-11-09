/**
 * Duplicate detection (Stage 2 §1) — configurable matching rules stored in
 * SystemSetting `people.duplicate_rules` (seeded defaults in scripts/seed.ts).
 * Score = Σ weights of satisfied rules, bounded to [0, 1]; a candidate pair is
 * a duplicate when score ≥ threshold AND at least one strong identifier
 * (nationalId/phone/email) matches OR the fuzzy name is very close.
 */
import { db } from "@/lib/db";
import { normalizeFaDigits } from "@/lib/jalali";

export interface DuplicateRule {
  field: "nationalId" | "phone" | "email" | "fullName";
  method: "exact" | "fuzzy";
  weight: number;
  enabled: boolean;
}

export interface DuplicateRulesConfig {
  threshold: number;
  rules: DuplicateRule[];
}

const DEFAULT_RULES: DuplicateRulesConfig = {
  threshold: 0.75,
  rules: [
    { field: "nationalId", method: "exact", weight: 1.0, enabled: true },
    { field: "phone", method: "exact", weight: 0.7, enabled: true },
    { field: "email", method: "exact", weight: 0.7, enabled: true },
    { field: "fullName", method: "fuzzy", weight: 0.6, enabled: true },
  ],
};

export async function getDuplicateRules(): Promise<DuplicateRulesConfig> {
  const row = await db.systemSetting.findUnique({ where: { key: "people.duplicate_rules" } });
  if (!row) return DEFAULT_RULES;
  try {
    const parsed = JSON.parse(row.valueJson) as DuplicateRulesConfig;
    return parsed && Array.isArray(parsed.rules) ? parsed : DEFAULT_RULES;
  } catch {
    return DEFAULT_RULES;
  }
}

// ---------------------------------------------------------------------------
// Persian text normalization (yeh/kaf variants, ZWNJ, digits) — DATA_MODEL §7
// ---------------------------------------------------------------------------
export function normalizePersianName(s: string): string {
  return s
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/\u200c/g, " ") // ZWNJ -> space
    .replace(/[أإآ]/g, "ا")
    .replace(/ۀ|ة/g, "ه")
    .replace(/[ؤ]/g, "و")
    .replace(normalizeFaDigits, "")
    .replace(/[^\p{L}\s]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Levenshtein-based similarity in [0, 1]. */
export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  const m = a.length;
  const n = b.length;
  if (m === 0 || n === 0) return 0;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const curr = [i];
    for (let j = 1; j <= n; j++) {
      curr[j] = Math.min(
        prev[j]! + 1,
        curr[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = curr;
  }
  return 1 - prev[n]! / Math.max(m, n);
}

export interface PersonCandidate {
  id: string;
  firstName: string;
  lastName: string;
  nationalId: string | null;
  phone: string | null;
  email: string | null;
}

export interface DuplicateMatch {
  person: PersonCandidate;
  score: number;
  matchedRules: Array<{ field: string; method: string; weight: number }>;
}

/** Score one candidate against the subject using the active rule set. */
export function scoreCandidate(
  subject: { firstName: string; lastName: string; nationalId: string | null; phone: string | null; email: string | null },
  candidate: PersonCandidate,
  config: DuplicateRulesConfig,
): DuplicateMatch | null {
  let score = 0;
  const matched: DuplicateMatch["matchedRules"] = [];
  let strongMatch = false;
  let fuzzyNameMatch = false;

  for (const rule of config.rules) {
    if (!rule.enabled) continue;
    const sv = fieldOf(subject, rule.field);
    const cv = fieldOf(candidate, rule.field);
    if (!sv || !cv) continue;
    if (rule.method === "exact") {
      if (sv === cv) {
        score += rule.weight;
        matched.push({ field: rule.field, method: rule.method, weight: rule.weight });
        if (rule.field !== "fullName") strongMatch = true;
      }
    } else {
      const sim = similarity(normalizePersianName(sv), normalizePersianName(cv));
      if (sim >= 0.85) {
        score += rule.weight;
        matched.push({ field: rule.field, method: rule.method, weight: rule.weight });
        fuzzyNameMatch = true;
      }
    }
  }

  score = Math.min(1, score);
  const isDuplicate = score >= config.threshold && (strongMatch || fuzzyNameMatch);
  if (!isDuplicate || matched.length === 0) return null;
  return { person: candidate, score: Number(score.toFixed(2)), matchedRules: matched };
}

function fieldOf(
  p: { firstName: string; lastName: string; nationalId: string | null; phone: string | null; email: string | null },
  field: DuplicateRule["field"],
): string | null {
  switch (field) {
    case "nationalId": return p.nationalId;
    case "phone": return p.phone;
    case "email": return p.email?.toLowerCase() ?? null;
    case "fullName": return `${p.firstName} ${p.lastName}`;
  }
}

/** Find duplicates for an existing person (or a pre-save draft). */
export async function findDuplicates(
  subject: { id?: string; firstName: string; lastName: string; nationalId?: string | null; phone?: string | null; email?: string | null },
  limit = 10,
): Promise<DuplicateMatch[]> {
  const config = await getDuplicateRules();
  const candidates = await db.person.findMany({
    where: {
      deletedAt: null,
      ...(subject.id ? { id: { not: subject.id } } : {}),
      OR: [
        ...(subject.nationalId ? [{ nationalId: subject.nationalId }] : []),
        ...(subject.phone ? [{ phone: subject.phone }] : []),
        ...(subject.email ? [{ email: subject.email }] : []),
        { firstName: { contains: subject.firstName.trim() } },
        { lastName: { contains: subject.lastName.trim() } },
      ],
    },
    select: { id: true, firstName: true, lastName: true, nationalId: true, phone: true, email: true },
    take: 200, // bounded candidate pool for scoring
  });
  const norm = {
    firstName: subject.firstName,
    lastName: subject.lastName,
    nationalId: subject.nationalId ?? null,
    phone: subject.phone ?? null,
    email: subject.email ?? null,
  };
  return candidates
    .map((c) => scoreCandidate(norm, c, config))
    .filter((m): m is DuplicateMatch => m !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
