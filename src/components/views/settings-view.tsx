"use client";

import React, { useEffect, useState } from "react";
import { Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { Badge, Card, CardContent, CardHeader } from "@/components/ui/primitives";
import { useFinance } from "@/context/finance-context";
import type { ExchangeRateType } from "@/types/finance";

const inputClass =
  "w-full rounded-xl border border-[#e2dfd6] bg-white px-3 py-2 text-sm text-[#111318] focus:border-[#111318] focus:outline-none dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#f3f4f6] dark:focus:border-emerald-400";

export function SettingsView() {
  const {
    state,
    activeWorkspace,
    updateWorkspaceConfig,
    updateMemberContributionPct,
    updateProfileTelegramId,
    addKeywordRule,
    deleteKeywordRule,
    resetDemoData,
  } = useFinance();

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
  const catMap = new Map(state.categories.map((c) => [c.id, c.nombre]));

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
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
                  onClick={resetDemoData}
                  className="flex items-center gap-1.5 rounded-xl border border-[#e2dfd6] bg-white px-3 py-2.5 text-xs font-semibold text-[#49505b] hover:bg-[#f5f4f0] dark:border-[#2a3446] dark:bg-[#171d29] dark:text-[#d1d5db] dark:hover:bg-[#1f2735]"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Reset demo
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
    </div>
  );
}
