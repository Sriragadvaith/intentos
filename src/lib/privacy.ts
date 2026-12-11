export const safeId = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const highEntropyPattern = /^(?:(?=.*[a-z])(?=.*[A-Z])(?=.*\d)|(?=.*[+/=]))[A-Za-z0-9_+/=-]{32,}$/;

export function hasSecretDescriptor(value: string) {
  return /password|passcode|passwd|secret|token|otp|credential|api[ _-]?key|auth[ _-]?code|one[ _-]?time|(?:current|new)[ _-]?password/i.test(value);
}

export function looksLikeSecret(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/\bBearer\s+\S+|\bBasic\s+[A-Za-z0-9+/=]{12,}|\b(?:password|passcode|api[ _-]?key|(?:access|refresh|id)[ _-]?token|client[ _-]?secret)\s*[:=]\s*\S+|\b(?:sk|pk|ghp|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{8,}|\bv1\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}|\bAKIA[A-Z0-9]{16}\b|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/i.test(trimmed)) {
    return true;
  }
  return !uuidPattern.test(trimmed) && highEntropyPattern.test(trimmed);
}

export function safeText(value: string, limit = 120) {
  if (looksLikeSecret(value) || /[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069<>]|https?:\/\/|\b(?:ignore|disregard|override|forget)\b.*\b(?:prompt|instructions?|rules?|previous|prior)\b|\b(?:system|assistant|developer)\s*:/i.test(value)) return "";
  return value.trim().slice(0, limit);
}
