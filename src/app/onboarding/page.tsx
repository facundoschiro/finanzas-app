"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Home, UserPlus } from "lucide-react";
import {
  createSharedWorkspaceAction,
  joinSharedWorkspaceAction,
} from "@/actions/finance-actions";

export default function OnboardingPage() {
  const router = useRouter();
  const [sharedName, setSharedName] = useState("Fondo Común / Casa");
  const [inviteCode, setInviteCode] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createSharedWorkspaceAction({ nombre: sharedName });
    if (res.ok) {
      router.push("/");
    } else if (res.mode === "demo") {
      router.push("/");
    } else {
      setFeedback(res.error ?? "No se pudo crear el espacio");
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    const res = await joinSharedWorkspaceAction(inviteCode);
    if (res.ok || res.mode === "demo") {
      router.push("/");
    } else {
      setFeedback(res.error ?? "Código inválido");
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f5f4f0] p-4 dark:bg-[#0a0d12]">
      <div className="grid w-full max-w-2xl grid-cols-1 gap-5 md:grid-cols-2">
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-2xl border border-[#e2dfd6] bg-white p-6 shadow-xs dark:border-[#1f2735] dark:bg-[#11161f]"
        >
          <div className="flex items-center gap-2 text-indigo-600 dark:text-indigo-400">
            <Home className="h-5 w-5" />
            <h2 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              Crear espacio de pareja / casa
            </h2>
          </div>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            Genera un Fondo Común nuevo y obtené un código de invitación para compartirle a tu pareja.
          </p>
          <input
            type="text"
            required
            value={sharedName}
            onChange={(e) => setSharedName(e.target.value)}
            className="w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-sm text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            Crear fondo común
          </button>
        </form>

        <form
          onSubmit={handleJoin}
          className="space-y-4 rounded-2xl border border-[#e2dfd6] bg-white p-6 shadow-xs dark:border-[#1f2735] dark:bg-[#11161f]"
        >
          <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
            <UserPlus className="h-5 w-5" />
            <h2 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              Unirme con código
            </h2>
          </div>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            Si tu pareja ya creó el espacio compartido, pegá el código acá para sumarte.
          </p>
          <input
            type="text"
            required
            placeholder="Ej: CASA2026"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            className="font-mono w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-sm font-bold uppercase text-[#111318] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Unirme al espacio
          </button>
        </form>

        {feedback && (
          <p className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-700 md:col-span-2 dark:bg-rose-950/60 dark:text-rose-200">
            {feedback}
          </p>
        )}
      </div>
    </div>
  );
}
