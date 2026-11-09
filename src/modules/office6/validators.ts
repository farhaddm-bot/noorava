/**
 * Stage 6 validators — org, HR, tasks, calendar, CMS, communication,
 * settings, monitoring and the admin dashboard.
 */
import { z } from "zod";

const safeText = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional().or(z.literal(""));

// --- Org -----------------------------------------------------------------------
export const locationSchema = z.object({
  id: z.string().optional(),
  code: z.string().trim().min(2).max(20),
  nameFa: safeText(120),
  city: optionalText(60),
  address: optionalText(300),
  phone: optionalText(20),
  timezone: optionalText(40),
  isPrimary: z.boolean().optional(),
  isActive: z.boolean().optional(),
  note: optionalText(300),
});

export const teamSchema = z.object({
  id: z.string().optional(),
  code: z.string().trim().min(2).max(20),
  nameFa: safeText(120),
  departmentId: optionalText(64),
  locationId: optionalText(64),
  leadUserId: optionalText(64),
  isActive: z.boolean().optional(),
});

export const positionSchema = z.object({
  id: z.string().optional(),
  code: z.string().trim().min(2).max(20),
  titleFa: safeText(120),
  level: z.enum(["executive", "manager", "supervisor", "staff", "volunteer"]).optional(),
  family: optionalText(40),
  descriptionFa: optionalText(500),
  isActive: z.boolean().optional(),
});

export const policySchema = z.object({
  code: safeText(60),
  titleFa: safeText(160),
  bodyFa: z.string().min(10).max(20000),
  category: optionalText(40),
  effectiveFrom: z.string().optional(),
});

export const policyStatusSchema = z.object({
  status: z.enum(["draft", "active", "retired"]),
});

// --- HR -------------------------------------------------------------------------
export const employeeSchema = z.object({
  userId: z.string().min(10),
  positionId: optionalText(64),
  departmentId: optionalText(64),
  locationId: optionalText(64),
  managerId: optionalText(64),
  employmentType: z.enum(["full_time", "part_time", "contract", "volunteer"]).optional(),
  status: z.enum(["probation", "active", "on_leave", "suspended", "terminated", "resigned"]).optional(),
  hiredAt: z.string().optional(),
  contractKind: z.enum(["permanent", "fixed_term", "project"]).optional(),
  contractStart: z.string().optional(),
  contractEnd: z.string().optional(),
  baseSalaryToman: z.number().int().min(0).max(9_000_000_000).optional(),
  workPhone: optionalText(20),
  notes: optionalText(1000),
  version: z.number().int().optional(),
});

export const employeeUpdateSchema = employeeSchema.partial().omit({ userId: true });

export const skillSchema = z.object({
  skill: safeText(80),
  level: z.enum(["basic", "intermediate", "advanced", "expert"]).optional(),
  note: optionalText(200),
});

export const trainingSchema = z.object({
  titleFa: safeText(160),
  description: optionalText(1000),
  providerFa: optionalText(120),
  startsAt: z.string().optional(),
  endsAt: z.string().optional(),
  capacity: z.number().int().min(1).max(1000).optional(),
});

export const enrollmentSchema = z.object({ employeeId: z.string().min(10) });
export const participantStatusSchema = z.object({ status: z.enum(["enrolled", "attended", "completed", "absent"]) });

export const historySchema = z.object({
  kind: z.enum(["hired", "promotion", "transfer", "department_change", "status_change", "salary_change", "contract", "termination"]),
  fromValue: optionalText(120),
  toValue: optionalText(120),
  note: optionalText(300),
});

// --- Tasks ------------------------------------------------------------------------
export const taskCreateSchema = z.object({
  titleFa: safeText(200),
  descriptionFa: optionalText(2000),
  assigneeUserId: optionalText(64),
  departmentId: optionalText(64),
  priority: z.enum(["low", "normal", "high", "urgent"]).optional(),
  dueAt: z.string().optional(),
  relatedEntityType: optionalText(40),
  relatedEntityId: optionalText(64),
  relatedLabel: optionalText(120),
});

export const taskTransitionSchema = z.object({
  toStatus: z.enum(["todo", "in_progress", "blocked", "done", "cancelled"]),
});
export const taskReassignSchema = z.object({ assigneeUserId: optionalText(64) });
export const taskPrioritySchema = z.object({ priority: z.enum(["low", "normal", "high", "urgent"]) });
export const taskCommentSchema = z.object({ bodyFa: z.string().trim().min(1).max(2000) });
export const taskReminderSchema = z.object({ remindAt: z.string().min(10) });

// --- Calendar ----------------------------------------------------------------------
export const eventSchema = z.object({
  kind: z.enum(["meeting", "appointment", "beneficiary_visit", "follow_up", "campaign", "production", "reminder", "internal"]),
  titleFa: safeText(200),
  descriptionFa: optionalText(2000),
  startAt: z.string().min(10),
  endAt: z.string().optional(),
  allDay: z.boolean().optional(),
  locationFa: optionalText(160),
  locationId: optionalText(64),
  attendeeUserIds: z.array(z.string()).max(50).optional(),
  relatedEntityType: optionalText(40),
  relatedEntityId: optionalText(64),
  recurrence: z.enum(["none", "daily", "weekly", "monthly"]).optional(),
  recurrenceUntil: z.string().optional(),
});

export const eventStatusSchema = z.object({ status: z.enum(["planned", "confirmed", "done", "cancelled"]) });
export const inviteResponseSchema = z.object({ response: z.enum(["accepted", "declined", "pending"]) });

// --- CMS --------------------------------------------------------------------------
export const pageSchema = z.object({
  slug: optionalText(120),
  kind: z.enum(["page", "article", "news", "success_story"]),
  titleFa: safeText(200),
  excerptFa: optionalText(500),
  bodyFa: z.string().min(1).max(100_000),
  coverImagePath: optionalText(300),
  seoTitleFa: optionalText(160),
  seoDescriptionFa: optionalText(300),
  seoKeywords: optionalText(300),
  pinned: z.boolean().optional(),
  scheduledPublishAt: z.string().optional(),
});

export const pageUpdateSchema = pageSchema.partial();
export const pageTransitionSchema = z.object({
  toStatus: z.enum(["draft", "in_review", "approved", "scheduled", "published", "archived"]),
  scheduledPublishAt: z.string().optional(),
});

export const faqSchema = z.object({
  questionFa: safeText(300),
  answerFa: z.string().min(1).max(4000),
  category: optionalText(60),
  sortOrder: z.number().int().min(0).max(999).optional(),
  isActive: z.boolean().optional(),
});

export const bannerSchema = z.object({
  titleFa: safeText(160),
  subtitleFa: optionalText(200),
  imagePath: safeText(300),
  link: optionalText(300),
  placement: z.enum(["home_hero", "home_strip", "shop_side", "content"]).optional(),
  sortOrder: z.number().int().min(0).max(99).optional(),
  isActive: z.boolean().optional(),
  startsAt: z.string().optional(),
  endsAt: z.string().optional(),
});

export const testimonialModerateSchema = z.object({
  status: z.enum(["approved", "published", "rejected"]),
});

export const menuItemSchema = z.object({
  id: z.string().optional(),
  menuId: z.string().min(10),
  labelFa: safeText(80),
  href: safeText(200),
  sortOrder: z.number().int().min(0).max(99).optional(),
  isActive: z.boolean().optional(),
});

// --- Communication ------------------------------------------------------------------
export const templateSchema = z.object({
  code: z.string().trim().regex(/^[a-z0-9]+(\.[a-z0-9]+)+$/, "قالب کد باید مانند donation.success.sms باشد"),
  channel: z.enum(["sms", "email", "in_app"]),
  subjectPattern: optionalText(200),
  bodyPattern: z.string().min(1).max(4000),
  variables: z.array(z.string().max(40)).max(20).optional(),
  isActive: z.boolean().optional(),
});

export const announcementSchema = z
  .object({
    titleFa: safeText(200),
    bodyFa: z.string().min(1).max(5000),
    audienceKind: z.enum(["all", "department", "role"]),
    audienceRef: optionalText(60),
    pinned: z.boolean().optional(),
    publishNow: z.boolean().optional(),
  })
  .refine((v) => v.audienceKind === "all" || (v.audienceRef ?? "").length > 0, {
    message: "audienceRef is required for department/role audiences",
  });

export const prefsSchema = z.object({
  prefs: z.record(
    z.string().max(60),
    z.object({ in_app: z.boolean(), email: z.boolean(), sms: z.boolean() }),
  ),
});

export const sendTestSchema = z.object({
  channel: z.enum(["sms", "email"]),
  recipient: safeText(200),
  kind: safeText(60),
  subjectFa: optionalText(200),
  bodyFa: z.string().min(1).max(2000),
  scheduledFor: z.string().optional(),
});

// --- Settings ----------------------------------------------------------------------
export const settingUpdateSchema = z.object({
  key: safeText(80),
  value: z.unknown(),
});

// --- Monitoring ----------------------------------------------------------------------
export const backupRecordSchema = z.object({
  kind: z.enum(["db_full", "db_incremental", "files_full"]),
  storageLabel: safeText(160),
  sizeBytes: z.number().int().min(0).optional(),
  checksum: optionalText(200),
  status: z.enum(["success", "failed", "unverified"]).optional(),
  startedAt: z.string().optional(),
  finishedAt: z.string().optional(),
  note: optionalText(300),
});

export const jobRunSchema = z.object({
  jobKind: z.enum(["recurring_charges", "message_dispatch", "task_escalation", "task_reminders", "cms_sweep", "ledger_sync", "campaign_sweep"]),
});

// --- Admin dashboard ------------------------------------------------------------------
export const widgetsSchema = z.object({
  widgets: z.array(z.string().max(40)).max(20),
});

export function zodIssues(err: z.ZodError) {
  return err.issues.map((i) => ({ field: i.path.join("."), rule: i.message }));
}
