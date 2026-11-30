"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, Lock, Mail, Sparkles, User } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type AuthMode = "signin" | "signup" | "magic";

function translateAuthError(msg: string): string {
  const lower = msg.toLowerCase();
  if (lower.includes("invalid login credentials")) {
    return "Email o contraseña incorrectos.";
  }
  if (lower.includes("email not confirmed")) {
    return "Todavía falta confirmar tu email. Revisá tu casilla de correo (o Spam).";
  }
  if (lower.includes("user already registered")) {
    return "Ya existe una cuenta registrada con ese email. Probá en Ingresar.";
  }
  if (lower.includes("password should be at least")) {
    return "La contraseña debe tener al menos 6 caracteres.";
  }
  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Demasiados intentos seguidos. Esperá un minuto antes de volver a probar.";
  }
  return `Error: ${msg}`;
}

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => createClient(), []);

  const rawNext = searchParams.get("next") ?? "/";
  const nextPath =
    rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/";
  const urlError = searchParams.get("error");

  const [mode, setMode] = useState<AuthMode>("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<{
    kind: "info" | "success" | "error";
    text: string;
  } | null>(() => {
    if (urlError === "auth_callback_error" || urlError === "confirm_error") {
      return {
        kind: "error",
        text: "El enlace de acceso venció o ya fue usado. Pedí uno nuevo o ingresá con tu contraseña.",
      };
    }
    return null;
  });
  const [loading, setLoading] = useState(false);

  const handleSignInPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setLoading(true);
    setStatus(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setStatus({ kind: "error", text: translateAuthError(error.message) });
        return;
      }
      router.push(nextPath);
      router.refresh();
    } finally {
      setLoading(false);
    }
  };

  const handleSignUpPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    if (password.length < 8) {
      setStatus({
        kind: "error",
        text: "Elegí una contraseña de al menos 8 caracteres.",
      });
      return;
    }
    setLoading(true);
    setStatus(null);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim() || email.trim().split("@")[0],
          },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        },
      });
      if (error) {
        setStatus({ kind: "error", text: translateAuthError(error.message) });
        return;
      }
      if (data.session) {
        router.push(nextPath);
        router.refresh();
        return;
      }
      setStatus({
        kind: "success",
        text: "Cuenta creada. Te enviamos un correo de confirmación: hacé clic en el enlace para activar tu cuenta e ingresar.",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setLoading(true);
    setStatus(null);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}`,
        },
      });
      if (error) {
        setStatus({ kind: "error", text: translateAuthError(error.message) });
      } else {
        setStatus({
          kind: "success",
          text: "Listo: revisá tu casilla de correo y hacé clic en el Magic Link para entrar.",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!supabase) return;
    if (!email.trim()) {
      setStatus({
        kind: "error",
        text: "Escribí tu email primero para enviarte el enlace de recuperación.",
      });
      return;
    }
    setLoading(true);
    setStatus(null);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback`,
      });
      if (error) {
        setStatus({ kind: "error", text: translateAuthError(error.message) });
      } else {
        setStatus({
          kind: "success",
          text: "Si tu email está registrado, te enviamos un enlace para restablecer tu contraseña.",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f4f0] p-4 dark:bg-[#0a0d12]">
      <div className="w-full max-w-md rounded-2xl border border-[#e2dfd6] bg-white p-6 shadow-xs dark:border-[#1f2735] dark:bg-[#11161f]">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#111318] text-xs font-bold text-emerald-400 dark:bg-[#171d29]">
            BF
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#111318] dark:text-[#f3f4f6]">
              Bitácora Financiera
            </h1>
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Sincronizá tus finanzas personales y el fondo común en PC y celular
            </p>
          </div>
        </div>

        {!supabase && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-semibold">
              Variables de Supabase no detectadas en el entorno.
            </p>
            <Link
              href="/"
              className="mt-2 inline-flex items-center gap-1 font-bold text-indigo-700 underline dark:text-indigo-300"
            >
              <Sparkles className="h-3.5 w-3.5" /> Continuar con guardado local (sin cuenta)
            </Link>
          </div>
        )}

        <div className="mb-4 grid grid-cols-3 rounded-xl border border-[#e2dfd6] bg-[#f5f4f0] p-1 text-xs font-semibold dark:border-[#1f2735] dark:bg-[#0d1118]">
          {(
            [
              { id: "signin", label: "Ingresar" },
              { id: "signup", label: "Crear cuenta" },
              { id: "magic", label: "Magic Link" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setStatus(null);
              }}
              className={`rounded-lg px-2 py-1.5 transition ${
                mode === tab.id
                  ? "bg-white text-[#111318] shadow-2xs dark:bg-[#171d29] dark:text-[#f3f4f6]"
                  : "text-[#747b88] hover:text-[#111318] dark:text-[#9ca3af] dark:hover:text-[#f3f4f6]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={
            mode === "signin"
              ? handleSignInPassword
              : mode === "signup"
                ? handleSignUpPassword
                : handleMagicLink
          }
          className="space-y-3.5"
        >
          {mode === "signup" && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Tu nombre
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#747b88]" />
                <input
                  type="text"
                  required
                  placeholder="Ej: Facundo"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-[#e2dfd6] bg-white py-2.5 pr-3.5 pl-9 text-sm text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Email
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#747b88]" />
              <input
                type="email"
                required
                autoComplete="email"
                placeholder="tu@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-[#e2dfd6] bg-white py-2.5 pr-3.5 pl-9 text-sm text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400"
              />
            </div>
          </div>

          {mode !== "magic" && (
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                  Contraseña
                </label>
                {mode === "signin" && (
                  <button
                    type="button"
                    onClick={handleResetPassword}
                    disabled={loading || !supabase}
                    className="text-[11px] font-semibold text-indigo-600 hover:underline disabled:opacity-50 dark:text-indigo-400"
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                )}
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#747b88]" />
                <input
                  type="password"
                  required
                  minLength={mode === "signup" ? 8 : 6}
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                  placeholder={
                    mode === "signup" ? "Mínimo 8 caracteres" : "Tu contraseña"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#e2dfd6] bg-white py-2.5 pr-3.5 pl-9 text-sm text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !supabase}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#111318] py-2.5 text-sm font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-50 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
          >
            <KeyRound className="h-4 w-4" />
            {loading
              ? "Procesando..."
              : mode === "signin"
                ? "Ingresar"
                : mode === "signup"
                  ? "Crear cuenta"
                  : "Enviar Magic Link"}
          </button>
        </form>

        {status && (
          <p
            className={`mt-4 rounded-xl border p-3 text-xs font-medium ${
              status.kind === "error"
                ? "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/70 dark:bg-rose-950/50 dark:text-rose-200"
                : status.kind === "success"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-200"
                  : "border-[#e2dfd6] bg-[#eceae3] text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
            }`}
          >
            {status.text}
          </p>
        )}

        <p className="mt-4 text-center text-[11px] text-[#747b88] dark:text-[#9ca3af]">
          Tus espacios personales son privados bajo cifrado y Row Level Security (RLS).
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#f5f4f0] p-4 dark:bg-[#0a0d12]" />
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
