/**
 * Private document storage (Stage 2 §9) — SECURITY §6.
 * Files live under `storage/private/` (outside `public/`), random UUID keys,
 * extension allowlist + size caps + magic-byte MIME sniffing. Access only via
 * authorized streaming endpoints; no public URLs ever exist.
 */
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import { join, dirname } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { AppError } from "@/lib/errors";

const STORAGE_ROOT = join(process.cwd(), "storage", "private");

export const ALLOWED_EXTENSIONS = ["pdf", "jpg", "jpeg", "png", "webp"] as const;
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MB (API_SPEC §4)

/** Magic-byte sniffing — never trust the client Content-Type. */
function sniffMime(buf: Buffer): string | null {
  if (buf.length < 4) return null;
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) return "application/pdf";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.length >= 12 && buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

/** Validation failures map to the standard 400 envelope. */
export class DocumentValidationError extends AppError {
  constructor(message: string, userMessage: string) {
    super("VALIDATION_ERROR", message, userMessage);
  }
}

export interface StoredDocument {
  storagePath: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
}

export const DOCUMENT_KINDS = ["identity", "medical", "financial", "assessment", "contract", "receipt", "other"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];

/** Validate + persist an uploaded file; returns metadata for the DB row. */
export async function savePrivateDocument(
  file: File,
  scope: "people" | "cases" | "beneficiaries" | "employees" | "tasks",
): Promise<StoredDocument> {
  if (file.size <= 0) {
    throw new DocumentValidationError("Empty file", "فایل خالی است.");
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    throw new DocumentValidationError(`File exceeds ${MAX_DOCUMENT_BYTES} bytes`, "حجم فایل بیش از حد مجاز (۱۰ مگابایت) است.");
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = sniffMime(buf);
  if (!mime || !allowedExtensionFor(mime, file.name)) {
    throw new DocumentValidationError(
      `Rejected type for ${file.name} (sniffed ${mime ?? "unknown"})`,
      "نوع فایل مجاز نیست. فقط PDF و تصاویر JPG/PNG/WEBP پذیرفته می‌شود.",
    );
  }
  const ext = mime === "application/pdf" ? "pdf" : mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : "webp";
  const key = `${scope}/${new Date().getUTCFullYear()}/${randomUUID()}.${ext}`;
  const abs = join(STORAGE_ROOT, key);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, buf);
  return {
    storagePath: key,
    mimeType: mime,
    sizeBytes: buf.length,
    checksum: createHash("sha256").update(buf).digest("hex"),
  };
}

function allowedExtensionFor(mime: string, filename: string): boolean {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const mimeExt: Record<string, string[]> = {
    "application/pdf": ["pdf"],
    "image/jpeg": ["jpg", "jpeg"],
    "image/png": ["png"],
    "image/webp": ["webp"],
  };
  return (mimeExt[mime] ?? []).includes(ext);
}

/** Read a stored document for authorized streaming. */
export async function readPrivateDocument(storagePath: string): Promise<Buffer> {
  // storagePath is always a server-generated key; extra hardening anyway:
  if (storagePath.includes("..") || storagePath.startsWith("/")) {
    throw new DocumentValidationError("Invalid storage path", "مسیر فایل نامعتبر است.");
  }
  const abs = join(STORAGE_ROOT, storagePath);
  await stat(abs); // throws if missing
  return readFile(abs);
}

// ---------------------------------------------------------------------------
// Public images (Stage 3 covers + Stage 4 product images) — app-owned public
// bucket, same magic-byte sniffing as private documents; never under the
// mirror's asset families (/images, /custom) so the mirror stays untouched.
// ---------------------------------------------------------------------------
const PUBLIC_IMAGE_ROOTS = {
  covers: join(process.cwd(), "public", "uploads", "covers"),
  products: join(process.cwd(), "public", "uploads", "products"),
  media: join(process.cwd(), "public", "uploads", "media"),
} as const;
export type PublicImageRoot = keyof typeof PUBLIC_IMAGE_ROOTS;
const IMAGE_MAX_BYTES = 2 * 1024 * 1024; // 2 MB

export async function savePublicImage(file: File, root: PublicImageRoot = "covers"): Promise<{ storagePath: string; mimeType: string; sizeBytes: number }> {
  if (file.size <= 0) throw new DocumentValidationError("Empty file", "فایل خالی است.");
  if (file.size > IMAGE_MAX_BYTES) {
    throw new DocumentValidationError(`Image exceeds ${IMAGE_MAX_BYTES} bytes`, "حجم تصویر بیش از حد مجاز (۲ مگابایت) است.");
  }
  const buf = Buffer.from(await file.arrayBuffer());
  const mime = sniffMime(buf);
  if (!mime || !mime.startsWith("image/")) {
    throw new DocumentValidationError("Image must be JPG/PNG/WEBP", "تصویر باید JPG/PNG/WEBP باشد.");
  }
  const ext = mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : "webp";
  const key = `${new Date().getUTCFullYear()}/${randomUUID()}.${ext}`;
  const abs = join(PUBLIC_IMAGE_ROOTS[root], key);
  await mkdir(dirname(abs), { recursive: true });
  await writeFile(abs, buf);
  return { storagePath: `/uploads/${root}/${key}`, mimeType: mime, sizeBytes: buf.length };
}

export async function readPublicImage(storagePath: string, root: PublicImageRoot = "covers"): Promise<Buffer> {
  const rel = storagePath.replace(`/uploads/${root}/`, "");
  if (rel.includes("..") || rel.startsWith("/")) {
    throw new DocumentValidationError("Invalid image path", "مسیر تصویر نامعتبر است.");
  }
  const abs = join(PUBLIC_IMAGE_ROOTS[root], rel);
  await stat(abs);
  return readFile(abs);
}

/** Back-compat aliases (Stage 3 campaign covers). */
export const savePublicCover = (file: File) => savePublicImage(file, "covers");
export const readPublicCover = (storagePath: string) => readPublicImage(storagePath, "covers");
