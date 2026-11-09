/**
 * Provider seam (STAGE 6 §6) — thin re-export so callers keep a stable import
 * path (`providers`) while the implementation lives in communication.service.
 */
export { activeTransport, sendViaProvider, deliverMessage, runDueMessages } from "./communication.service";
export type { SmsTransport, EmailTransport, TransportResult, SendInput } from "./communication.service";
