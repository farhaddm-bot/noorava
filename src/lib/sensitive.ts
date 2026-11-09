/**
 * Field-level sensitive-data gating (Stage 2) — DATA_MODEL §4 / SECURITY §5.
 * P3 fields are stripped at serialization time unless the actor holds
 * `beneficiary.sensitive.view`; every unmasked *detail view* is audit-logged
 * by the calling service. Masked shape keeps keys with null values so the UI
 * can render «●●●» chips.
 */
export const BENEFICIARY_P3_FIELDS = [
  "healthStatus",
  "healthNotes",
  "socialCircumstances",
  "economicCircumstances",
  "needsSummary",
] as const;

export const PERSON_P3_FIELDS = ["nationalId"] as const;

export type Maskable = Record<string, unknown>;

export function maskBeneficiary<T extends Maskable>(row: T, canSeeSensitive: boolean): T & { sensitiveMasked: boolean } {
  if (canSeeSensitive) return { ...row, sensitiveMasked: false };
  const out: Record<string, unknown> = { ...row };
  for (const f of BENEFICIARY_P3_FIELDS) out[f] = null;
  return { ...out, sensitiveMasked: true } as T & { sensitiveMasked: boolean };
}

export function maskPersonNationalId<T extends Maskable>(row: T, canSee: boolean): T {
  if (canSee) return row;
  const out: Record<string, unknown> = { ...row };
  out.nationalId = null;
  return out as T;
}

/** Persian display hint for masked fields. */
export const MASKED_DISPLAY = "●●● محدود";
