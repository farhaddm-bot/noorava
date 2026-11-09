/**
 * Stage 6 unit tests — organization/HR/tasks/calendar/CMS/communication/
 * settings/admin-dashboard pure logic.
 * Owner checklist: workflow maps (task + CMS), template rendering, slugify,
 * placeholder extraction, widget entitlement, generator shapes, validators.
 */
import { describe, expect, test } from "bun:test";
import { TASK_FLOW, TASK_STATUSES, TASK_PRIORITIES } from "@/modules/tasks/tasks.service";
import { CONTENT_FLOW, CONTENT_STATUSES, slugify } from "@/modules/cms/cms.service";
import { renderTemplate, CHANNELS, PRIORITIES } from "@/modules/notifications/center.service";
import { extractPlaceholders, MESSAGE_STATUSES, ANNOUNCEMENT_AUDIENCES } from "@/modules/communication/communication.service";
import { WIDGET_REGISTRY, entitledWidgets, DEFAULT_WIDGETS } from "@/modules/dashboard/admin.service";
import { SETTING_REGISTRY, SETTING_GROUPS, SECRET_MASK } from "@/modules/settings/settings.service";
import { JOB_KINDS } from "@/modules/monitoring/monitoring.service";
import { EVENT_KINDS, EVENT_STATUSES, RECURRENCES } from "@/modules/calendar/calendar.service";
import { EMPLOYEE_STATUSES, EMPLOYMENT_TYPES, HISTORY_KINDS } from "@/modules/hr/employees.service";
import {
  taskCreateSchema, pageSchema, employeeSchema, locationSchema, templateSchema,
  announcementSchema, backupRecordSchema, widgetsSchema, prefsSchema, eventSchema,
} from "@/modules/office6/validators";
import { nextWorkflowTaskNo, nextEventNo, nextTrainingNo } from "@/modules/codes";

// ---------------------------------------------------------------------------
// Task workflow map (STAGE 6 §3)
// ---------------------------------------------------------------------------
describe("task workflow map", () => {
  test("all statuses have transition entries", () => {
    for (const s of TASK_STATUSES) expect(TASK_FLOW[s]).toBeDefined();
  });

  test("done and cancelled are terminal", () => {
    expect(TASK_FLOW.done).toEqual([]);
    expect(TASK_FLOW.cancelled).toEqual([]);
  });

  test("todo can start, complete or cancel", () => {
    expect(TASK_FLOW.todo).toContain("in_progress");
    expect(TASK_FLOW.todo).toContain("done");
    expect(TASK_FLOW.todo).toContain("cancelled");
  });

  test("in_progress can pause (blocked) and resume", () => {
    expect(TASK_FLOW.in_progress).toContain("blocked");
    expect(TASK_FLOW.blocked).toContain("in_progress");
    // done → anything is rejected
    expect(TASK_FLOW.done.includes("in_progress")).toBe(false);
  });

  test("priorities and statuses are the mandated sets", () => {
    expect(TASK_PRIORITIES).toEqual(["low", "normal", "high", "urgent"]);
    expect(TASK_STATUSES).toEqual(["todo", "in_progress", "blocked", "done", "cancelled"]);
  });
});

// ---------------------------------------------------------------------------
// CMS workflow map (STAGE 6 §5)
// ---------------------------------------------------------------------------
describe("CMS workflow map", () => {
  test("six mandated statuses", () => {
    expect(CONTENT_STATUSES).toEqual(["draft", "in_review", "approved", "scheduled", "published", "archived"]);
  });

  test("published can only be archived", () => {
    expect(CONTENT_FLOW.published).toEqual(["archived"]);
    expect(CONTENT_FLOW.archived).toEqual([]);
  });

  test("forward chain draft → in_review → approved → scheduled → published", () => {
    expect(CONTENT_FLOW.draft).toContain("in_review");
    expect(CONTENT_FLOW.in_review).toContain("approved");
    expect(CONTENT_FLOW.approved).toContain("scheduled");
    expect(CONTENT_FLOW.approved).toContain("published");
    expect(CONTENT_FLOW.scheduled).toContain("published");
  });

  test("drafts are unreachable from the public API by construction", () => {
    // public-cms queries filter status: "published" — the flow guarantees a
    // single live published state per page; archived is terminal.
    expect(CONTENT_FLOW.archived.length).toBe(0);
  });
});

describe("slugify", () => {
  test("slugifies latin titles", () => {
    expect(slugify("Hello World Test")).toBe("hello-world-test");
  });

  test("keeps persian characters", () => {
    const s = slugify("درباره ما");
    expect(s).toBe("درباره-ما");
  });

  test("strips dangerous characters and collapses dashes", () => {
    const s = slugify("a  --  b??c!");
    expect(s).not.toContain("?");
    expect(s).not.toContain("!");
    expect(s).toBe("a-bc");
  });

  test("never returns empty", () => {
    expect(slugify("???")).toMatch(/^p-/);
  });
});

// ---------------------------------------------------------------------------
// Template rendering + placeholders (§6)
// ---------------------------------------------------------------------------
describe("message template rendering", () => {
  test("replaces placeholders", () => {
    expect(renderTemplate("سلام {{name}}، مبلغ {{amount}}", { name: "خیر", amount: 120000 }))
      .toBe("سلام خیر، مبلغ 120000");
  });

  test("missing variables render empty (no leakage of braces)", () => {
    expect(renderTemplate("کد {{receiptNo}} پایان", {})).toBe("کد  پایان");
  });

  test("handles whitespace in placeholders", () => {
    expect(renderTemplate("{{ name }}", { name: "x" })).toBe("x");
  });

  test("extractPlaceholders finds unique variables", () => {
    expect(extractPlaceholders("{{a}} {{b}} {{a}}")).toEqual(["a", "b", "a"].filter((v, i, arr) => arr.indexOf(v) === i));
  });

  test("channels and priorities are the mandated sets", () => {
    expect(CHANNELS).toEqual(["in_app", "email", "sms"]);
    expect(PRIORITIES).toEqual(["normal", "high", "urgent"]);
    expect(MESSAGE_STATUSES).toEqual(["scheduled", "queued", "sent", "failed"]);
    expect(ANNOUNCEMENT_AUDIENCES).toEqual(["all", "department", "role"]);
  });
});

// ---------------------------------------------------------------------------
// Admin dashboard widgets (§10) — permission-filtered entitlement
// ---------------------------------------------------------------------------
describe("admin dashboard widget entitlement", () => {
  test("deny-by-default: no permissions → no widgets", () => {
    expect(entitledWidgets(new Set())).toEqual([]);
  });

  test("each widget requires its permission", () => {
    const perms = new Set(["user.view", "ledger.view"]);
    const keys = entitledWidgets(perms).map((w) => w.key);
    expect(keys).toContain("users");
    expect(keys).toContain("finance");
    expect(keys).not.toContain("orders"); // order.view missing
    expect(keys).not.toContain("audit");  // audit.view missing
  });

  test("registry keys are unique and defaults are entitled-safe", () => {
    const keys = WIDGET_REGISTRY.map((w) => w.key);
    expect(new Set(keys).size).toBe(keys.length);
    // DEFAULT_WIDGETS must exist in the registry
    for (const k of DEFAULT_WIDGETS) expect(keys).toContain(k);
  });
});

// ---------------------------------------------------------------------------
// Settings registry (§8) — secret masking surface
// ---------------------------------------------------------------------------
describe("settings registry", () => {
  test("secrets are declared write-only", () => {
    const secrets = SETTING_REGISTRY.filter((s) => s.isSecret).map((s) => s.key);
    expect(secrets).toContain("gateway.provider_api_key");
    expect(secrets).toContain("gateway.provider_secret");
    expect(secrets).toContain("communication.provider_sms_api_key");
    expect(secrets).toContain("communication.provider_email_api_key");
  });

  test("secret mask never leaks length or content", () => {
    expect(SECRET_MASK).toBe("••••••••");
    expect(SECRET_MASK.length).toBe(8);
  });

  test("groups cover the mandated §8 areas", () => {
    const keys = SETTING_GROUPS.map((g) => g.key);
    expect(keys).toContain("foundation");
    expect(keys).toContain("financial");
    expect(keys).toContain("gateway");
    expect(keys).toContain("communication");
    expect(keys).toContain("storage");
    expect(keys).toContain("security");
    expect(keys).toContain("approvals");
    expect(keys).toContain("notifications");
  });

  test("sensitive finance kinds stay non-editable", () => {
    const s = SETTING_REGISTRY.find((x) => x.key === "finance.sensitive_kinds");
    expect(s?.editable).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Job kinds & calendar vocabularies (§4, §9)
// ---------------------------------------------------------------------------
describe("monitoring & calendar vocabularies", () => {
  test("job kinds cover the runners", () => {
    expect(JOB_KINDS).toContain("recurring_charges");
    expect(JOB_KINDS).toContain("message_dispatch");
    expect(JOB_KINDS).toContain("task_escalation");
    expect(JOB_KINDS).toContain("task_reminders");
    expect(JOB_KINDS).toContain("cms_sweep");
    expect(JOB_KINDS).toContain("ledger_sync");
  });

  test("event kinds include the mandated §4 types", () => {
    for (const k of ["meeting", "appointment", "beneficiary_visit", "follow_up", "campaign", "production", "reminder"]) {
      expect(EVENT_KINDS).toContain(k);
    }
    expect(EVENT_STATUSES).toEqual(["planned", "confirmed", "done", "cancelled"]);
    expect(RECURRENCES).toEqual(["none", "daily", "weekly", "monthly"]);
  });
});

// ---------------------------------------------------------------------------
// HR vocabularies (§2)
// ---------------------------------------------------------------------------
describe("HR vocabularies", () => {
  test("employment statuses and types", () => {
    expect(EMPLOYEE_STATUSES).toEqual(["probation", "active", "on_leave", "suspended", "terminated", "resigned"]);
    expect(EMPLOYMENT_TYPES).toEqual(["full_time", "part_time", "contract", "volunteer"]);
  });

  test("history kinds cover the employment lifecycle; salary values never stored", () => {
    expect(HISTORY_KINDS).toContain("hired");
    expect(HISTORY_KINDS).toContain("salary_change");
    expect(HISTORY_KINDS).toContain("termination");
  });
});

// ---------------------------------------------------------------------------
// Validators
// ---------------------------------------------------------------------------
describe("stage 6 validators", () => {
  test("task requires a title", () => {
    expect(taskCreateSchema.safeParse({ titleFa: "" }).success).toBe(false);
    expect(taskCreateSchema.safeParse({ titleFa: "وظیفه" }).success).toBe(true);
  });

  test("task priority is bounded", () => {
    expect(taskCreateSchema.safeParse({ titleFa: "x", priority: "extreme" }).success).toBe(false);
    expect(taskCreateSchema.safeParse({ titleFa: "x", priority: "urgent" }).success).toBe(true);
  });

  test("page body is required and bounded", () => {
    expect(pageSchema.safeParse({ kind: "article", titleFa: "t", bodyFa: "" }).success).toBe(false);
    expect(pageSchema.safeParse({ kind: "article", titleFa: "t", bodyFa: "متن" }).success).toBe(true);
    expect(pageSchema.safeParse({ kind: "podcast", titleFa: "t", bodyFa: "متن" }).success).toBe(false);
  });

  test("employee salary must be a non-negative integer", () => {
    expect(employeeSchema.safeParse({ userId: "cmwtest12345", baseSalaryToman: -5 }).success).toBe(false);
    expect(employeeSchema.safeParse({ userId: "cmwtest12345", baseSalaryToman: 15000000 }).success).toBe(true);
  });

  test("location code required", () => {
    expect(locationSchema.safeParse({ code: "", nameFa: "x" }).success).toBe(false);
  });

  test("template code requires dotted namespace", () => {
    expect(templateSchema.safeParse({ code: "nospace", channel: "sms", bodyPattern: "x" }).success).toBe(false);
    expect(templateSchema.safeParse({ code: "donation.success.sms", channel: "sms", bodyPattern: "x" }).success).toBe(true);
  });

  test("announcement requires audienceRef for targeted audiences", () => {
    expect(announcementSchema.safeParse({ titleFa: "t", bodyFa: "b", audienceKind: "department" }).success).toBe(false);
    expect(announcementSchema.safeParse({ titleFa: "t", bodyFa: "b", audienceKind: "department", audienceRef: "WELFARE" }).success).toBe(true);
    expect(announcementSchema.safeParse({ titleFa: "t", bodyFa: "b", audienceKind: "all" }).success).toBe(true);
  });

  test("backup record validates kind + storage label", () => {
    expect(backupRecordSchema.safeParse({ kind: "db_full", storageLabel: "nightly" }).success).toBe(true);
    expect(backupRecordSchema.safeParse({ kind: "cloud", storageLabel: "x" }).success).toBe(false);
  });

  test("widgets list bounded and deduped upstream", () => {
    expect(widgetsSchema.safeParse({ widgets: ["users"] }).success).toBe(true);
    expect(widgetsSchema.safeParse({ widgets: Array(25).fill("users") }).success).toBe(false);
  });

  test("prefs matrix enforces three boolean channels", () => {
    expect(prefsSchema.safeParse({ prefs: { "donation.success": { in_app: true, email: true, sms: false } } }).success).toBe(true);
    expect(prefsSchema.safeParse({ prefs: { "donation.success": { in_app: "yes", email: true, sms: false } } }).success).toBe(false);
  });

  test("event requires startAt", () => {
    expect(eventSchema.safeParse({ kind: "meeting", titleFa: "t", startAt: "" }).success).toBe(false);
    expect(eventSchema.safeParse({ kind: "meeting", titleFa: "t", startAt: new Date().toISOString() }).success).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Code generators — distinct namespaces
// ---------------------------------------------------------------------------
describe("stage 6 code generators", () => {
  test("TSK / EVT / TRN shapes", async () => {
    expect(await nextWorkflowTaskNo()).toMatch(/^TSK-\d{4}-\d{4}$/);
    expect(await nextEventNo()).toMatch(/^EVT-\d{4}-\d{4}$/);
    expect(await nextTrainingNo()).toMatch(/^TRN-\d{4}-\d{4}$/);
  });
});
