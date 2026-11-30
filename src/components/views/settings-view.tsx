"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  Cloud,
  Copy,
  Download,
  FileText,
  HardDrive,
  Home,
  LogOut,
  Plus,
  RefreshCw,
  Save,
  Tag,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import { downloadTextFile } from "@/lib/finance/browser-download";
import {
  parseAndValidateLocalBackup,
  type LocalBackupSummary,
} from "@/lib/finance/cloud-migration";
import { generateTransactionsCsv } from "@/lib/finance/export-csv";
import { generateFinancialRadiographyMarkdown } from "@/lib/finance/export-markdown";
import { getTodayIso } from "@/lib/utils";
import type { FinanceStateSnapshot } from "@/lib/demo-data";
import type { ExchangeRateType } from "@/types/finance";

const inputClass =
  "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-sm text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400";

const CATEGORY_COLORS = [
  "#059669",
  "#0284c7",
  "#4f46e5",
  "#d97706",
  "#e11d48",
  "#7c3aed",
  "#0d9488",
  "#475569",
];

export function SettingsView() {
  const {
    state,
    activeWorkspace,
    selectedPeriod,
    budgetSummary,
    futureCommitments,
    cashWallet,
    householdFund,
    reimbursements,
    updateWorkspaceConfig,
    updateMemberContributionPct,
    updateProfileTelegramId,
    addKeywordRule,
    deleteKeywordRule,
    addCategory,
    deleteCategory,
    createSharedWorkspace,
    joinSharedWorkspace,
    regenerateInviteCode,
    leaveSharedWorkspace,
    removeWorkspaceMember,
    importLocalBackupToCloud,
    signOutAccount,
    resetDemoData,
  } = useFinance();

  // Estado Cuenta, Nube y Migración localStorage -> Nube
  const [backupCandidate, setBackupCandidate] = useState<{
    snapshot: FinanceStateSnapshot;
    summary: LocalBackupSummary;
    sourceLabel: string;
  } | null>(null);
  const [includeSharedInImport, setIncludeSharedInImport] = useState(true);
  const [migrationLoading, setMigrationLoading] = useState(false);
  const [migrationStatus, setMigrationStatus] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  // Estado Fondo Común compartido
  const [newSharedName, setNewSharedName] = useState("Fondo Común / Casa");
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [sharedActionLoading, setSharedActionLoading] = useState(false);
  const [sharedStatus, setSharedStatus] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (state.mode !== "supabase") return;
    try {
      const raw = window.localStorage.getItem("finanzas_local_v1");
      if (!raw) return;
      const parsed = parseAndValidateLocalBackup(raw);
      if (parsed.ok && parsed.summary.hasAnyData) {
        setBackupCandidate({
          snapshot: parsed.snapshot,
          summary: parsed.summary,
          sourceLabel: "Datos detectados en este navegador (finanzas_local_v1)",
        });
      }
    } catch {
      // Ignore storage read errors
    }
  }, [state.mode]);

  const [pctAhorro, setPctAhorro] = useState(String(activeWorkspace.pct_ahorro));
  const [pctNecesarios, setPctNecesarios] = useState(
    String(activeWorkspace.pct_necesarios)
  );
  const [pctEvitables, setPctEvitables] = useState(
    String(activeWorkspace.pct_evitables)
  );
  const [dolarRef, setDolarRef] = useState<ExchangeRateType>(
    activeWorkspace.tipo_dolar_referencia
  );
  const [telegramId, setTelegramId] = useState(
    state.currentUser.telegram_chat_id ?? ""
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [kwWord, setKwWord] = useState("");
  const [kwCatId, setKwCatId] = useState(state.categories[0]?.id ?? "");
  const [kwFijo, setKwFijo] = useState(false);
  const [kwNecesario, setKwNecesario] = useState(true);

  const [catName, setCatName] = useState("");
  const [catColor, setCatColor] = useState(CATEGORY_COLORS[0]);
  const [catFijo, setCatFijo] = useState(false);
  const [catNecesario, setCatNecesario] = useState(true);

  useEffect(() => {
    setPctAhorro(String(activeWorkspace.pct_ahorro));
    setPctNecesarios(String(activeWorkspace.pct_necesarios));
    setPctEvitables(String(activeWorkspace.pct_evitables));
    setDolarRef(activeWorkspace.tipo_dolar_referencia);
  }, [activeWorkspace]);

  const pctSum =
    (Number(pctAhorro) || 0) +
    (Number(pctNecesarios) || 0) +
    (Number(pctEvitables) || 0);

  const handleSaveWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (Math.abs(pctSum - 100) > 0.01) return;
    await updateWorkspaceConfig({
      pct_ahorro: Number(pctAhorro),
      pct_necesarios: Number(pctNecesarios),
      pct_evitables: Number(pctEvitables),
      tipo_dolar_referencia: dolarRef,
    });
    await updateProfileTelegramId(telegramId);
    setSavedNotice("Configuración guardada correctamente.");
    setTimeout(() => setSavedNotice(null), 3000);
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kwWord.trim() || !kwCatId) return;
    await addKeywordRule({
      palabra_clave: kwWord.trim().toLowerCase(),
      category_id: kwCatId,
      es_fijo: kwFijo,
      es_necesario: kwNecesario,
    });
    setKwWord("");
  };

  const wsMembers = state.members.filter(
    (m) => m.workspace_id === activeWorkspace.id
  );
  const wsRules = state.keywordRules.filter(
    (r) => r.workspace_id === activeWorkspace.id
  );
  const visibleCategories = state.categories.filter(
    (c) => c.workspace_id === null || c.workspace_id === activeWorkspace.id
  );
  const catMap = new Map(state.categories.map((c) => [c.id, c.nombre]));

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const created = await addCategory({
      nombre: catName.trim(),
      color: catColor,
      es_fijo_default: catFijo,
      es_necesario_default: catNecesario,
    });
    if (created) {
      setCatName("");
    }
  };

  const handleExportCsv = () => {
    const csv = generateTransactionsCsv({
      transactions: state.transactions.filter(
        (t) => t.workspace_id === activeWorkspace.id
      ),
      installmentItems: budgetSummary.gastosDelMes,
      categories: state.categories,
      period: selectedPeriod,
    });
    downloadTextFile(
      `movimientos-${activeWorkspace.tipo.toLowerCase()}-${selectedPeriod}.csv`,
      csv,
      "text/csv"
    );
  };

  const handleExportMarkdown = () => {
    const md = generateFinancialRadiographyMarkdown({
      workspace: activeWorkspace,
      summary: budgetSummary,
      futureCommitments,
      cashWallet,
      householdFund:
        activeWorkspace.tipo === "SHARED" ? householdFund : undefined,
      reimbursements:
        activeWorkspace.tipo === "SHARED" ? reimbursements : undefined,
      goals: state.savingsGoals.filter((g) => g.workspace_id === activeWorkspace.id),
    });
    downloadTextFile(
      `radiografia-financiera-${selectedPeriod}.md`,
      md,
      "text/markdown"
    );
  };

  const sharedWorkspace =
    state.workspaces.find((w) => w.tipo === "SHARED") ?? null;
  const sharedMembers = sharedWorkspace
    ? state.members.filter((m) => m.workspace_id === sharedWorkspace.id)
    : [];
  const isOwnerOfShared = Boolean(
    sharedMembers.find(
      (m) => m.user_id === state.currentUser.id && m.rol === "OWNER"
    )
  );

  const handleExportJsonBackup = () => {
    const json = JSON.stringify(state, null, 2);
    downloadTextFile(
      `finanzas-respaldo-${getTodayIso()}.json`,
      json,
      "application/json"
    );
  };

  const handleUploadBackupFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setMigrationStatus(null);
    const text = await file.text();
    const parsed = parseAndValidateLocalBackup(text);
    if (!parsed.ok) {
      setMigrationStatus({ kind: "error", text: parsed.error });
      return;
    }
    setBackupCandidate({
      snapshot: parsed.snapshot,
      summary: parsed.summary,
      sourceLabel: `Archivo cargado: ${file.name}`,
    });
  };

  const handleImportBackupToCloud = async () => {
    if (!backupCandidate) return;
    setMigrationLoading(true);
    setMigrationStatus(null);
    try {
      const res = await importLocalBackupToCloud(backupCandidate.snapshot, {
        importShared: includeSharedInImport,
      });
      if (!res.ok) {
        setMigrationStatus({
          kind: "error",
          text: res.error ?? "No se pudieron importar los datos.",
        });
        return;
      }
      const c = res.counts ?? {};
      setMigrationStatus({
        kind: "success",
        text: `Importación completada: ${c.transactions ?? 0} movimientos, ${c.creditCards ?? 0} tarjetas, ${c.installmentPlans ?? 0} planes en cuotas (${c.installments ?? 0} cuotas) y ${c.savingsGoals ?? 0} metas.`,
      });
    } finally {
      setMigrationLoading(false);
    }
  };

  const handleCreateShared = async (e: React.FormEvent) => {
    e.preventDefault();
    setSharedActionLoading(true);
    setSharedStatus(null);
    try {
      const res = await createSharedWorkspace(newSharedName.trim() || "Fondo Común / Casa");
      if (!res.ok) {
        setSharedStatus({
          kind: "error",
          text: res.error ?? "No se pudo crear el espacio compartido.",
        });
      } else {
        setSharedStatus({
          kind: "success",
          text: "Fondo Común creado. Compartí el código de invitación con tu pareja para que se sume.",
        });
      }
    } finally {
      setSharedActionLoading(false);
    }
  };

  const handleJoinShared = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCodeInput.trim()) return;
    setSharedActionLoading(true);
    setSharedStatus(null);
    try {
      const res = await joinSharedWorkspace(joinCodeInput.trim());
      if (!res.ok) {
        setSharedStatus({
          kind: "error",
          text: res.error ?? "Código inválido o inexistente.",
        });
      } else {
        setJoinCodeInput("");
        setSharedStatus({
          kind: "success",
          text: "¡Te uniste al Fondo Común! Ya podés alternar entre tu espacio personal y el compartido.",
        });
      }
    } finally {
      setSharedActionLoading(false);
    }
  };

  const handleCopyInviteCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleRegenerateCode = async () => {
    if (!sharedWorkspace) return;
    setSharedActionLoading(true);
    setSharedStatus(null);
    try {
      const res = await regenerateInviteCode(sharedWorkspace.id);
      if (!res.ok) {
        setSharedStatus({
          kind: "error",
          text: res.error ?? "No se pudo regenerar el código.",
        });
      } else {
        setSharedStatus({
          kind: "success",
          text: `Código regenerado (${res.code}). El código anterior dejó de funcionar.`,
        });
      }
    } finally {
      setSharedActionLoading(false);
    }
  };

  const handleLeaveShared = async () => {
    if (!sharedWorkspace) return;
    if (
      !window.confirm(
        `¿Seguro que querés salir de "${sharedWorkspace.nombre}"?`
      )
    ) {
      return;
    }
    setSharedActionLoading(true);
    setSharedStatus(null);
    try {
      const res = await leaveSharedWorkspace(sharedWorkspace.id);
      if (!res.ok) {
        setSharedStatus({
          kind: "error",
          text: res.error ?? "No se pudo salir del espacio.",
        });
      }
    } finally {
      setSharedActionLoading(false);
    }
  };

  const handleRemoveMember = async (memberUserId: string, name: string) => {
    if (!sharedWorkspace) return;
    if (
      !window.confirm(
        `¿Quitar a ${name} de "${sharedWorkspace.nombre}"?`
      )
    ) {
      return;
    }
    setSharedActionLoading(true);
    setSharedStatus(null);
    try {
      const res = await removeWorkspaceMember(sharedWorkspace.id, memberUserId);
      if (!res.ok) {
        setSharedStatus({
          kind: "error",
          text: res.error ?? "No se pudo quitar al miembro.",
        });
      }
    } finally {
      setSharedActionLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* CUENTA, NUBE Y MIGRACIÓN DE DATOS LOCALES */}
      <Card className="lg:col-span-6">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {state.mode === "supabase" ? (
                <Cloud className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <HardDrive className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              )}
              <h2 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
                Cuenta y Sincronización
              </h2>
            </div>
            <Badge variant={state.mode === "supabase" ? "success" : "info"}>
              {state.mode === "supabase" ? "Nube (Supabase)" : "Guardado local"}
            </Badge>
          </div>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            {state.mode === "supabase"
              ? "Tus datos se sincronizan automáticamente entre tu PC y tu celular"
              : "Los datos se guardan solo en este navegador. Exportá o migrálos cuando quieras."}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {state.mode === "supabase" && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-[#111318] dark:text-[#f3f4f6]">
                  {state.currentUser.nombre}
                </p>
                <p className="truncate text-xs text-[#747b88] dark:text-[#9ca3af]">
                  {state.currentUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={() => signOutAccount()}
                className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800/70 dark:bg-[#11161f] dark:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" /> Cerrar sesión
              </button>
            </div>
          )}

          <div className="space-y-2.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3.5 dark:border-[#1f2735] dark:bg-[#171d29]">
            <p className="text-xs font-bold text-[#111318] dark:text-[#f3f4f6]">
              Respaldo y migración de datos locales
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleExportJsonBackup}
                className="flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#111318] hover:bg-[#eceae3]/60 dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#f3f4f6]"
              >
                <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Exportar respaldo (.json)
              </button>

              {state.mode === "supabase" && (
                <label className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#111318] hover:bg-[#eceae3]/60 dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#f3f4f6]">
                  <Upload className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                  Cargar respaldo (.json)
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={handleUploadBackupFile}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            {state.mode === "supabase" && backupCandidate && (
              <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-800/70 dark:bg-emerald-950/30">
                <p className="font-semibold text-emerald-950 dark:text-emerald-200">
                  {backupCandidate.sourceLabel}
                </p>
                <p className="text-[11px] text-emerald-900 dark:text-emerald-300">
                  {backupCandidate.summary.totalTransactions} movimientos ·{" "}
                  {backupCandidate.summary.creditCards} tarjetas ·{" "}
                  {backupCandidate.summary.installmentPlans} planes en cuotas (
                  {backupCandidate.summary.installments} cuotas) ·{" "}
                  {backupCandidate.summary.savingsGoals} metas
                </p>
                {backupCandidate.summary.hasSharedData && (
                  <label className="flex items-center gap-2 text-[11px] font-medium text-emerald-950 dark:text-emerald-200">
                    <input
                      type="checkbox"
                      checked={includeSharedInImport}
                      onChange={(e) => setIncludeSharedInImport(e.target.checked)}
                    />
                    Incluir datos del Fondo Común local (
                    {backupCandidate.summary.sharedName ?? "Compartido"})
                  </label>
                )}
                <button
                  type="button"
                  disabled={migrationLoading}
                  onClick={handleImportBackupToCloud}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-500 dark:text-[#0a0d12]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {migrationLoading
                    ? "Importando a la nube..."
                    : "Importar a mi cuenta en la nube"}
                </button>
              </div>
            )}

            {migrationStatus && (
              <p
                className={`rounded-lg p-2.5 text-xs font-semibold ${
                  migrationStatus.kind === "error"
                    ? "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-200"
                    : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                }`}
              >
                {migrationStatus.text}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* FONDO COMÚN Y MIEMBROS COMPARTIDOS */}
      <Card className="lg:col-span-6">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
                Fondo Común / Espacio Compartido
              </h2>
            </div>
            {sharedWorkspace && (
              <Badge variant="indigo">
                {sharedMembers.length}{" "}
                {sharedMembers.length === 1 ? "miembro" : "miembros"}
              </Badge>
            )}
          </div>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            Compartí gastos de casa, cuotas y pozo común con tu pareja en tiempo real
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {state.mode === "demo" ? (
            <div className="rounded-xl border border-dashed border-[#e2dfd6] p-4 text-xs text-[#747b88] dark:border-[#2a3446] dark:text-[#9ca3af]">
              En modo local ya podés alternar entre{" "}
              <strong className="text-[#111318] dark:text-[#f3f4f6]">
                Personal
              </strong>{" "}
              y{" "}
              <strong className="text-[#111318] dark:text-[#f3f4f6]">
                Fondo Común
              </strong>
              . Para invitar a otra persona desde otro celular o PC, conectá tu cuenta en la nube.
            </div>
          ) : !sharedWorkspace ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <form
                onSubmit={handleCreateShared}
                className="space-y-2.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]"
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300">
                  <Home className="h-3.5 w-3.5" /> Crear Fondo Común
                </div>
                <input
                  type="text"
                  required
                  value={newSharedName}
                  onChange={(e) => setNewSharedName(e.target.value)}
                  placeholder="Ej: Casa / Pareja"
                  className="w-full rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-xs text-[#111318] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#f3f4f6]"
                />
                <button
                  type="submit"
                  disabled={sharedActionLoading}
                  className="w-full rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  Crear espacio compartido
                </button>
              </form>

              <form
                onSubmit={handleJoinShared}
                className="space-y-2.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]"
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  <UserPlus className="h-3.5 w-3.5" /> Unirme con código
                </div>
                <input
                  type="text"
                  required
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="Código de invitación"
                  className="font-mono w-full rounded-lg border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-xs font-bold uppercase text-[#111318] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#f3f4f6]"
                />
                <button
                  type="submit"
                  disabled={sharedActionLoading}
                  className="w-full rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  Unirme al espacio
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-800/70 dark:bg-indigo-950/30">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-indigo-950 dark:text-indigo-200">
                    {sharedWorkspace.nombre}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <code className="font-mono rounded-md border border-indigo-200 bg-white px-2 py-0.5 font-bold text-indigo-700 dark:border-indigo-800 dark:bg-[#11161f] dark:text-indigo-300">
                      {sharedWorkspace.invite_code ?? "—"}
                    </code>
                    {sharedWorkspace.invite_code && (
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyInviteCode(sharedWorkspace.invite_code!)
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-[#11161f] dark:text-indigo-200"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="h-3 w-3" /> Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" /> Copiar
                          </>
                        )}
                      </button>
                    )}
                    {isOwnerOfShared && (
                      <button
                        type="button"
                        disabled={sharedActionLoading}
                        onClick={handleRegenerateCode}
                        className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800 dark:bg-[#11161f] dark:text-indigo-200"
                        title="Generar nuevo código (invalida el anterior)"
                      >
                        <RefreshCw className="h-3 w-3" /> Rotar
                      </button>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-indigo-200/70 rounded-lg border border-indigo-200/70 bg-white/80 dark:divide-indigo-900/60 dark:border-indigo-900/60 dark:bg-[#11161f]/80">
                  {sharedMembers.map((m) => {
                    const isSelf = m.user_id === state.currentUser.id;
                    const displayName = m.profile?.nombre ?? "Miembro";
                    return (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-semibold text-[#111318] dark:text-[#f3f4f6]">
                            {displayName} {isSelf ? "(vos)" : ""}
                          </span>
                          <span className="ml-1.5 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
                            {m.rol === "OWNER" ? "Admin" : "Miembro"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              max="100"
                              value={m.porcentaje_aporte}
                              onChange={(e) =>
                                updateMemberContributionPct(
                                  m.id,
                                  Number(e.target.value) || 0
                                )
                              }
                              aria-label={`Porcentaje aporte de ${displayName}`}
                              className="font-mono-num w-14 rounded-lg border border-indigo-200 bg-white px-2 py-0.5 text-right font-bold dark:border-indigo-800 dark:bg-[#171d29] dark:text-[#f3f4f6]"
                            />
                            <span>%</span>
                          </div>
                          {isOwnerOfShared && !isSelf && (
                            <button
                              type="button"
                              disabled={sharedActionLoading}
                              onClick={() =>
                                handleRemoveMember(m.user_id, displayName)
                              }
                              className="rounded-md p-1 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/60"
                              title={`Quitar a ${displayName}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={sharedActionLoading}
                  onClick={handleLeaveShared}
                  className="rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800/70 dark:bg-[#171d29] dark:text-rose-300"
                >
                  Salir de este Fondo Común
                </button>
              </div>
            </div>
          )}

          {sharedStatus && (
            <p
              className={`rounded-lg p-2.5 text-xs font-semibold ${
                sharedStatus.kind === "error"
                  ? "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-200"
                  : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
              }`}
            >
              {sharedStatus.text}
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="lg:col-span-6">
        <CardHeader>
          <h2 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
            Configuración de {activeWorkspace.nombre}
          </h2>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            Regla presupuestaria inversa, dólar histórico y vinculación Telegram
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveWorkspace} className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  % Ahorro
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={pctAhorro}
                  onChange={(e) => setPctAhorro(e.target.value)}
                  className={`${inputClass} font-mono-num font-bold`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-sky-700 dark:text-sky-400">
                  % Necesarios
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={pctNecesarios}
                  onChange={(e) => setPctNecesarios(e.target.value)}
                  className={`${inputClass} font-mono-num font-bold`}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-amber-700 dark:text-amber-400">
                  % Evitables
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={pctEvitables}
                  onChange={(e) => setPctEvitables(e.target.value)}
                  className={`${inputClass} font-mono-num font-bold`}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-[#747b88] dark:text-[#9ca3af]">
                Suma total objetivo:
              </span>
              <Badge variant={Math.abs(pctSum - 100) < 0.01 ? "success" : "danger"}>
                {pctSum}% (debe ser 100%)
              </Badge>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Dólar de referencia para histórico
              </label>
              <select
                value={dolarRef}
                onChange={(e) => setDolarRef(e.target.value as ExchangeRateType)}
                className={`${inputClass} font-semibold`}
              >
                <option value="MEP">Dólar MEP (Bolsa)</option>
                <option value="BLUE">Dólar Blue</option>
                <option value="CRIPTO">Dólar Cripto (USDT)</option>
                <option value="OFICIAL">Dólar Oficial</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#49505b] dark:text-[#d1d5db]">
                Tu Telegram Chat ID personal
              </label>
              <input
                type="text"
                placeholder="Ej: 100200300 (escribile /start al bot para verlo)"
                value={telegramId}
                onChange={(e) => setTelegramId(e.target.value)}
                className={`${inputClass} font-mono-num`}
              />
            </div>

            {activeWorkspace.tipo === "SHARED" && (
              <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-800/70 dark:bg-indigo-950/30">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-indigo-950 dark:text-indigo-200">
                    Código de invitación / grupo:
                  </span>
                  <code className="font-mono rounded-md border border-indigo-200 bg-white px-2 py-0.5 font-bold text-indigo-700 dark:border-indigo-800 dark:bg-[#11161f] dark:text-indigo-300">
                    {activeWorkspace.invite_code ?? "CASA2026"}
                  </code>
                </div>
                <span className="block text-[11px] font-semibold text-indigo-900 dark:text-indigo-300">
                  Porcentaje de aporte acordado por miembro:
                </span>
                {wsMembers.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-medium text-[#111318] dark:text-[#f3f4f6]">
                      {m.profile?.nombre ?? "Miembro"}
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={m.porcentaje_aporte}
                        onChange={(e) =>
                          updateMemberContributionPct(
                            m.id,
                            Number(e.target.value) || 0
                          )
                        }
                        className="font-mono-num w-16 rounded-lg border border-indigo-200 bg-white px-2 py-1 text-right font-bold dark:border-indigo-800 dark:bg-[#11161f] dark:text-[#f3f4f6]"
                      />
                      <span>%</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {savedNotice && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {savedNotice}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={Math.abs(pctSum - 100) > 0.01}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#111318] py-2.5 text-xs font-semibold text-white transition hover:bg-[#252a34] disabled:opacity-50 dark:bg-emerald-500 dark:text-[#0a0d12] dark:hover:bg-emerald-400"
              >
                <Save className="h-4 w-4" /> Guardar cambios
              </button>
              {state.mode === "demo" && (
                <button
                  type="button"
                  onClick={() => {
                    if (
                      window.confirm(
                        "¿Seguro que querés borrar todos los datos guardados en este navegador y empezar en cero?"
                      )
                    ) {
                      resetDemoData();
                    }
                  }}
                  className="flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800/70 dark:bg-[#171d29] dark:text-rose-300 dark:hover:bg-rose-950/40"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Borrar datos locales
                </button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="lg:col-span-6">
        <CardHeader>
          <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
            Reglas de autocompletado
          </h3>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            Clasifican automáticamente tus gastos de la web y del Bot de Telegram
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={handleAddRule}
            className="space-y-2.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                required
                placeholder="Palabra clave (ej: farmacia)"
                value={kwWord}
                onChange={(e) => setKwWord(e.target.value)}
                className="rounded-lg border border-[#e2dfd6] bg-white px-3 py-2 text-xs text-[#111318] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#f3f4f6]"
              />
              <select
                value={kwCatId}
                onChange={(e) => setKwCatId(e.target.value)}
                className="rounded-lg border border-[#e2dfd6] bg-white px-3 py-2 text-xs font-semibold text-[#111318] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#f3f4f6]"
              >
                {state.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-xs text-[#49505b] dark:text-[#d1d5db]">
                <label className="flex items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={kwFijo}
                    onChange={(e) => setKwFijo(e.target.checked)}
                  />
                  Es fijo
                </label>
                <label className="flex items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={kwNecesario}
                    onChange={(e) => setKwNecesario(e.target.checked)}
                  />
                  Es necesario
                </label>
              </div>
              <button
                type="submit"
                className="flex items-center gap-1 rounded-lg bg-[#111318] px-3 py-1.5 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-[#0a0d12]"
              >
                <Plus className="h-3.5 w-3.5" /> Agregar regla
              </button>
            </div>
          </form>

          <div className="divide-y divide-[#e2dfd6] rounded-xl border border-[#e2dfd6] dark:divide-[#1f2735] dark:border-[#1f2735]">
            {wsRules.length === 0 ? (
              <p className="p-4 text-xs text-[#747b88] dark:text-[#9ca3af]">
                Sin reglas configuradas en este espacio.
              </p>
            ) : (
              wsRules.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <code className="font-mono rounded-md bg-[#eceae3] px-2 py-0.5 font-bold text-[#111318] dark:bg-[#171d29] dark:text-[#f3f4f6]">
                      {rule.palabra_clave}
                    </code>{" "}
                    <span className="text-[#49505b] dark:text-[#9ca3af]">
                      → {catMap.get(rule.category_id) ?? "Categoría"} (
                      {rule.es_fijo ? "Fijo" : "Variable"} ·{" "}
                      {rule.es_necesario ? "Necesario" : "Evitable"})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteKeywordRule(rule.id)}
                    className="rounded-lg p-1 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:text-[#9ca3af] dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* GESTOR DE CATEGORÍAS PERSONALIZADAS */}
      <Card className="lg:col-span-6">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Tag className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
              Categorías ({visibleCategories.length})
            </h3>
          </div>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            Sumá rubros propios para clasificar movimientos en {activeWorkspace.nombre}
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={handleAddCategory}
            className="space-y-2.5 rounded-xl border border-[#e2dfd6] bg-[#faf9f6] p-3 dark:border-[#1f2735] dark:bg-[#171d29]"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                required
                placeholder="Ej: Gimnasio, Mascotas, Educación..."
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                className="flex-1 rounded-lg border border-[#e2dfd6] bg-white px-3 py-2 text-xs text-[#111318] dark:border-[#2a3446] dark:bg-[#11161f] dark:text-[#f3f4f6]"
              />
              <div className="flex items-center gap-1">
                {CATEGORY_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Color ${c}`}
                    onClick={() => setCatColor(c)}
                    className={`h-5 w-5 rounded-full transition ${
                      catColor === c
                        ? "ring-2 ring-[#111318] ring-offset-2 dark:ring-white dark:ring-offset-[#171d29]"
                        : "opacity-75 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-xs text-[#49505b] dark:text-[#d1d5db]">
                <label className="flex items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={catFijo}
                    onChange={(e) => setCatFijo(e.target.checked)}
                  />
                  Fijo por defecto
                </label>
                <label className="flex items-center gap-1.5 font-medium">
                  <input
                    type="checkbox"
                    checked={catNecesario}
                    onChange={(e) => setCatNecesario(e.target.checked)}
                  />
                  Necesario por defecto
                </label>
              </div>
              <button
                type="submit"
                className="flex items-center gap-1 rounded-lg bg-[#111318] px-3 py-1.5 text-xs font-semibold text-white dark:bg-emerald-500 dark:text-[#0a0d12]"
              >
                <Plus className="h-3.5 w-3.5" /> Crear categoría
              </button>
            </div>
          </form>

          <div className="flex flex-wrap gap-2">
            {visibleCategories.map((cat) => (
              <div
                key={cat.id}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-2.5 py-1.5 text-xs dark:border-[#2a3446] dark:bg-[#171d29]"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: cat.color }}
                />
                <span className="font-semibold text-[#111318] dark:text-[#f3f4f6]">
                  {cat.nombre}
                </span>
                {cat.workspace_id !== null && (
                  <button
                    type="button"
                    aria-label={`Eliminar categoría ${cat.nombre}`}
                    onClick={() => deleteCategory(cat.id)}
                    className="ml-0.5 rounded p-0.5 text-[#747b88] hover:bg-rose-50 hover:text-rose-600 dark:text-[#9ca3af] dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* EXPORTAR DATOS */}
      <Card className="lg:col-span-6">
        <CardHeader>
          <h3 className="text-base font-bold text-[#111318] dark:text-[#f3f4f6]">
            Exportar datos ({selectedPeriod})
          </h3>
          <p className="text-xs text-[#747b88] dark:text-[#9ca3af]">
            Descargá tus movimientos en planilla o un informe completo en Markdown para analizar con IA
          </p>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-2 rounded-xl border border-[#e2dfd6] bg-white px-4 py-2.5 text-xs font-semibold text-[#111318] transition hover:bg-[#faf9f6] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6]"
          >
            <Download className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Exportar movimientos (.csv)
          </button>
          <button
            type="button"
            onClick={handleExportMarkdown}
            className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-xs font-semibold text-indigo-800 transition hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-200"
          >
            <FileText className="h-4 w-4" />
            Radiografía IA (.md)
          </button>
        </CardContent>
      </Card>
    </div>
  );
}
