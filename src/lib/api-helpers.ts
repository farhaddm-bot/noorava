/**
 * API helpers (Stage 1) — thin conveniences shared by /api/v1/office routes.
 */
import { authenticateApi } from "@/lib/auth/guards";
import type { Actor } from "@/lib/auth/rbac";

/** Office-portal authentication (401 / PORTAL_MISMATCH on failure). */
export async function authenticateOffice(): Promise<Actor> {
  return authenticateApi("office");
}
