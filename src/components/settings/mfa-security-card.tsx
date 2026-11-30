"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Loader2, ShieldCheck, Trash2 } from "lucide-react";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { createClient } from "@/lib/supabase/client";
import {
  normalizeTotpQrDataUri,
  sanitizeTotpCode,
  translateMfaError,
} from "@/lib/supabase/mfa";

interface VerifiedTotpFactor {
  id: string;
  friendly_name?: string;
}

interface PendingTotpEnrollment {
  factorId: string;
  qrDataUri: string;
  secret: string;
}

export function MfaSecurityCard() {
  const supabase = useMemo(() => createClient(), []);
  const [loadingFactors, setLoadingFactors] = useState(true);
  const [verifiedFactor, setVerifiedFactor] =
    useState<VerifiedTotpFactor | null>(null);
  const [pending, setPending] = useState<PendingTotpEnrollment | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [status, setStatus] = useState<{
    kind: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const loadFactors = useCallback(async () => {
    if (!supabase) {
      setLoadingFactors(false);
      return;
    }
    try {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) {
        setStatus({ kind: "error", text: translateMfaError(error.message) });
        return;
      }
      const verified = data?.totp?.find((f) => f.status === "verified") ?? null;
      setVerifiedFactor(
        verified
          ? { id: verified.id, friendly_name: verified.friendly_name }
          : null
      );
    } finally {
      setLoadingFactors(false);
    }
  }, [supabase]);

  useEffect(() => {
    void loadFactors();
  }, [loadFactors]);

  const handleStartEnroll = async () => {
    if (!supabase || busy) return;
    setBusy(true);
    setStatus(null);
    setCode("");
    try {
      const { data: existingData } = await supabase.auth.mfa.listFactors();
      const staleUnverified = (existingData?.all ?? []).filter(
        (f) => f.factor_type === "totp" && f.status === "unverified"
      );
      for (const stale of staleUnverified) {
        await supabase.auth.mfa.unenroll({ factorId: stale.id });
      }

      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        issuer: "Bitácora Financiera",
        friendlyName: "App Authenticator",
      });
      if (error || !data) {
        setStatus({
          kind: "error",
          text: translateMfaError(error?.message ?? "No se pudo iniciar 2FA."),
        });
        return;
      }

      setPending({
        factorId: data.id,
        qrDataUri: normalizeTotpQrDataUri(data.totp.qr_code),
        secret: data.totp.secret,
      });
    } catch {
      setStatus({
        kind: "error",
        text: "No se pudo conectar para generar el código QR.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !pending || busy) return;
    const cleanCode = sanitizeTotpCode(code);
    if (cleanCode.length !== 6) {
      setStatus({
        kind: "error",
        text: "Ingresá el código de 6 dígitos que muestra tu app.",
      });
      return;
    }

    setBusy(true);
    setStatus(null);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: pending.factorId,
        code: cleanCode,
      });
      if (error) {
        setStatus({ kind: "error", text: translateMfaError(error.message) });
        return;
      }
      setPending(null);
      setCode("");
      await loadFactors();
      setStatus({ kind: "success", text: "2FA activado." });
    } catch {
      setStatus({
        kind: "error",
        text: "No se pudo verificar el código. Intentá de nuevo.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelEnroll = async () => {
    if (!supabase || !pending || busy) return;
    setBusy(true);
    try {
      await supabase.auth.mfa.unenroll({ factorId: pending.factorId });
    } finally {
      setPending(null);
      setCode("");
      setStatus(null);
      setBusy(false);
    }
  };

  const handleCopySecret = async () => {
    if (!pending) return;
    try {
      await navigator.clipboard.writeText(pending.secret);
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleDisableMfa = async () => {
    if (!supabase || !verifiedFactor || busy) return;
    if (
      !window.confirm(
        "¿Seguro que querés desactivar la doble autenticación (2FA)?"
      )
    ) {
      return;
    }

    setBusy(true);
    setStatus(null);
    try {
      const { error } = await supabase.auth.mfa.unenroll({
        factorId: verifiedFactor.id,
      });
      if (error) {
        setStatus({ kind: "error", text: translateMfaError(error.message) });
        return;
      }
      await supabase.auth.refreshSession();
      await loadFactors();
      setStatus({ kind: "info", text: "2FA desactivado." });
    } catch {
      setStatus({
        kind: "error",
        text: "No se pudo desactivar el 2FA. Intentá de nuevo.",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="lg:col-span-6">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              Doble autenticación (2FA)
            </h3>
          </div>
          {!loadingFactors && (
            <Badge variant={verifiedFactor ? "success" : "default"}>
              {verifiedFactor ? "Activo" : "Desactivado"}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {loadingFactors ? (
          <div className="flex items-center gap-2 text-xs text-[#747b88] dark:text-[#9ca3af]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Verificando estado...
          </div>
        ) : pending ? (
          <form onSubmit={handleConfirmEnroll} className="space-y-3">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
              <div className="inline-block w-fit shrink-0 rounded-xl border border-[#e2dfd6] bg-white p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pending.qrDataUri}
                  alt="Código QR 2FA"
                  className="h-40 w-40"
                />
              </div>

              <div className="flex-1 space-y-3">
                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[#747b88] dark:text-[#9ca3af]">
                    Clave manual
                  </p>
                  <div className="flex items-center gap-2 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] px-2.5 py-1.5 dark:border-[#2a3446] dark:bg-[#0d1118]">
                    <code
                      data-testid="mfa-manual-secret"
                      className="flex-1 break-all font-mono text-xs text-[#111318] dark:text-[#f3f4f6]"
                    >
                      {pending.secret}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopySecret}
                      aria-label="Copiar clave manual"
                      className="shrink-0 rounded-lg border border-[#e2dfd6] bg-white p-1.5 text-[#49505b] hover:text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                    >
                      {copiedSecret ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                    Código de 6 dígitos
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    disabled={busy}
                    placeholder="000000"
                    value={code}
                    onChange={(e) => setCode(sanitizeTotpCode(e.target.value))}
                    className="w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 font-mono text-sm tracking-[0.2em] text-[#111318] focus:border-[#111318] focus:outline-none disabled:opacity-60 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    disabled={busy || code.length !== 6}
                    className="flex items-center gap-1.5 rounded-xl bg-[#111318] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-60 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
                  >
                    {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Confirmar
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCancelEnroll}
                    className="rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#49505b] hover:bg-[#faf9f6] disabled:opacity-60 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db]"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </div>
          </form>
        ) : verifiedFactor ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#49505b] dark:text-[#d1d5db]">
              {verifiedFactor.friendly_name || "App Authenticator"}
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={handleDisableMfa}
              className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              Desactivar 2FA
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy || !supabase}
            onClick={handleStartEnroll}
            className="flex items-center gap-2 rounded-xl bg-[#111318] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-60 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="h-3.5 w-3.5" />
            )}
            Activar 2FA
          </button>
        )}

        {status && (
          <p
            className={`rounded-xl border px-3 py-2 text-xs font-medium ${
              status.kind === "error"
                ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200"
                : status.kind === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                  : "border-[#e2dfd6] bg-[#faf9f6] text-[#49505b] dark:border-[#2a3446] dark:bg-[#0d1118] dark:text-[#d1d5db]"
            }`}
          >
            {status.text}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
