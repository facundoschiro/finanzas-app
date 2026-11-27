"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Mail, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const supabase = createClient();

  const handleMagicLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) {
      setStatus(
        "Supabase aún no está configurado en .env.local. Podés continuar con guardado local desde el inicio."
      );
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        setStatus(`Error: ${error.message}`);
      } else {
        setStatus("Listo: revisá tu casilla de correo y hacé clic en el Magic Link.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleOAuth = async () => {
    if (!supabase) return;
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f4f0] p-4 dark:bg-[#0a0d12]">
      <div className="w-full max-w-md rounded-2xl border border-[#e2dfd6] bg-white p-6 shadow-xs dark:border-[#1f2735] dark:bg-[#11161f]">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#111318] text-xs font-bold text-emerald-400 dark:bg-[#171d29]">
            BF
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#111318] dark:text-[#f3f4f6]">
              Bitácora Financiera
            </h1>
            <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
              Ingresá para sincronizar tu espacio personal y fondo común
            </p>
          </div>
        </div>

        {!supabase && (
          <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-semibold">
              Variables de Supabase no detectadas en <code className="font-mono">.env.local</code>.
            </p>
            <Link
              href="/"
              className="mt-2 inline-flex items-center gap-1 font-bold text-indigo-700 underline dark:text-indigo-300"
            >
              <Sparkles className="h-3.5 w-3.5" /> Continuar con guardado local (sin cuenta)
            </Link>
          </div>
        )}

        <form onSubmit={handleMagicLink} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
              Email
            </label>
            <input
              type="email"
              required
              placeholder="tu@email.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-[#e2dfd6] bg-white px-3.5 py-2.5 text-sm text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#111318] py-2.5 text-sm font-semibold text-white hover:bg-[#252a34] disabled:opacity-50 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
          >
            <Mail className="h-4 w-4" />
            {loading ? "Enviando enlace..." : "Ingresar con Magic Link"}
          </button>
        </form>

        <div className="my-4 flex items-center gap-2 text-xs text-[#747b88] dark:text-[#6b7280]">
          <div className="h-px flex-1 bg-[#e2dfd6] dark:bg-[#1f2735]" />
          <span>o</span>
          <div className="h-px flex-1 bg-[#e2dfd6] dark:bg-[#1f2735]" />
        </div>

        <button
          type="button"
          onClick={handleGoogleOAuth}
          disabled={!supabase}
          className="w-full rounded-xl border border-[#e2dfd6] bg-white py-2.5 text-sm font-semibold text-[#49505b] hover:bg-[#faf9f6] disabled:opacity-50 dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db] dark:hover:bg-[#1f2735]"
        >
          Continuar con Google
        </button>

        {status && (
          <p className="mt-4 rounded-xl bg-[#eceae3] p-3 text-xs font-medium text-[#111318] dark:bg-[#171d29] dark:text-[#f3f4f6]">
            {status}
          </p>
        )}
      </div>
    </div>
  );
}
