export function normalizeTotpQrDataUri(raw: string): string {
  const trimmed = raw.trim();
  const prefix = "data:image/svg+xml;utf-8,";
  if (trimmed.startsWith(prefix)) {
    const payload = trimmed.slice(prefix.length);
    if (payload.trimStart().startsWith("<svg")) {
      return `${prefix}${encodeURIComponent(payload)}`;
    }
    return trimmed;
  }
  if (trimmed.startsWith("<svg")) {
    return `${prefix}${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

export function sanitizeTotpCode(input: string): string {
  return input.replace(/\D/g, "").slice(0, 6);
}

export function isMfaChallengeRequired(params: {
  currentLevel?: string | null;
  nextLevel?: string | null;
  hasVerifiedFactor?: boolean;
}): boolean {
  return (
    (params.nextLevel === "aal2" || Boolean(params.hasVerifiedFactor)) &&
    params.currentLevel !== "aal2"
  );
}

export function translateMfaError(message: string): string {
  const lower = message.toLowerCase();
  if (
    lower.includes("invalid totp") ||
    lower.includes("invalid_credentials") ||
    lower.includes("invalid code") ||
    lower.includes("mfa_verification_failed") ||
    lower.includes("mfa_challenge_expired")
  ) {
    return "Código incorrecto o vencido. Revisá los 6 dígitos actuales de tu app.";
  }
  if (lower.includes("aal2")) {
    return "Necesitás completar la verificación en dos pasos (2FA) primero.";
  }
  if (lower.includes("friendly_name") || lower.includes("already exists")) {
    return "Ya existe una app autenticadora con ese nombre. Volvé a intentar.";
  }
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Demasiados intentos seguidos. Esperá un momento antes de volver a probar.";
  }
  return `Error de verificación: ${message}`;
}
