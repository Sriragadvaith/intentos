export const safeId = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/;

export function hasSecretDescriptor(value: string) {
  return /password|passcode|passwd|secret|token|otp|credential|api[ _-]?key|auth[ _-]?code|one[ _-]?time|(?:current|new)[ _-]?password/i.test(value);
}

export function looksLikeSecret(value: string) {
  return /\bBearer\s+\S+|\b(?:sk|pk|ghp|github_pat|xox[baprs])[-_][A-Za-z0-9_-]{8,}|\bAKIA[A-Z0-9]{16}\b|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b|-----BEGIN [A-Z ]*PRIVATE KEY-----/i.test(value)
    || /^[A-Za-z0-9_+/=-]{32,}$/.test(value);
}

export function safeText(value: string, limit = 120) {
  return looksLikeSecret(value) ? "" : value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, limit);
}
