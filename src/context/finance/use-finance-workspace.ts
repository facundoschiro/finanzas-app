"use client";

import { useCallback } from "react";
import {
  createSharedWorkspaceAction,
  importLocalBackupAction,
  joinSharedWorkspaceAction,
  leaveSharedWorkspaceAction,
  regenerateInviteCodeAction,
  reloadCloudDataAction,
  removeWorkspaceMemberAction,
} from "@/actions/finance-actions";
import {
  buildCleanStateSnapshot,
  type FinanceStateSnapshot,
} from "@/lib/demo-data";
import { createClient } from "@/lib/supabase/client";
import type { Category, KeywordRule, Workspace } from "@/types/finance";
import {
  DEMO_STORAGE_KEY,
  SKIPPED_SAVINGS_RESERVE_STORAGE_KEY,
} from "./types";

export function useFinanceWorkspace(params: {
  state: FinanceStateSnapshot;
  setState: React.Dispatch<React.SetStateAction<FinanceStateSnapshot>>;
  activeWorkspaceId: string;
  setActiveWorkspaceId: (id: string) => void;
  setSkippedReserveKeys: React.Dispatch<React.SetStateAction<string[]>>;
  setLastAlertMessage: (msg: string | null) => void;
}) {
  const {
    state,
    setState,
    activeWorkspaceId,
    setActiveWorkspaceId,
    setSkippedReserveKeys,
    setLastAlertMessage,
  } = params;

  const updateWorkspaceConfig = useCallback(
    async (patch: Partial<Workspace>) => {
      setState((prev) => ({
        ...prev,
        workspaces: prev.workspaces.map((w) =>
          w.id === activeWorkspaceId ? { ...w, ...patch } : w
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("workspaces").update(patch).eq("id", activeWorkspaceId);
      }
    },
    [state.mode, activeWorkspaceId, setState]
  );

  const updateMemberContributionPct = useCallback(
    async (memberId: string, pct: number) => {
      setState((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.id === memberId ? { ...m, porcentaje_aporte: pct } : m
        ),
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("workspace_members")
          .update({ porcentaje_aporte: pct })
          .eq("id", memberId);
      }
    },
    [state.mode, setState]
  );

  const updateProfileTelegramId = useCallback(
    async (telegramChatId: string) => {
      const clean = telegramChatId.trim() || null;
      setState((prev) => ({
        ...prev,
        currentUser: { ...prev.currentUser, telegram_chat_id: clean },
      }));

      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("profiles")
          .update({ telegram_chat_id: clean })
          .eq("id", state.currentUser.id);
      }
    },
    [state.mode, state.currentUser.id, setState]
  );

  const addKeywordRule = useCallback(
    async (input: {
      palabra_clave: string;
      category_id: string;
      es_fijo: boolean;
      es_necesario: boolean;
    }) => {
      if (state.mode === "supabase") {
        const sb = createClient();
        const { data } = await sb!
          .from("keyword_rules")
          .insert({
            workspace_id: activeWorkspaceId,
            ...input,
          })
          .select("*")
          .single();
        if (data) {
          setState((prev) => ({
            ...prev,
            keywordRules: [...prev.keywordRules, data as KeywordRule],
          }));
        }
        return;
      }

      const rule: KeywordRule = {
        id: `rule-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: activeWorkspaceId,
        ...input,
      };
      setState((prev) => ({
        ...prev,
        keywordRules: [...prev.keywordRules, rule],
      }));
    },
    [state.mode, activeWorkspaceId, setState]
  );

  const deleteKeywordRule = useCallback(
    async (ruleId: string) => {
      setState((prev) => ({
        ...prev,
        keywordRules: prev.keywordRules.filter((r) => r.id !== ruleId),
      }));
      if (state.mode === "supabase") {
        const sb = createClient();
        await sb?.from("keyword_rules").delete().eq("id", ruleId);
      }
    },
    [state.mode, setState]
  );

  const addCategory = useCallback(
    async (input: {
      nombre: string;
      color: string;
      es_fijo_default?: boolean;
      es_necesario_default?: boolean;
    }): Promise<Category | null> => {
      const cleanName = input.nombre.trim();
      if (!cleanName) return null;

      if (state.mode === "supabase") {
        const sb = createClient();
        const { data } = await sb!
          .from("categories")
          .insert({
            workspace_id: activeWorkspaceId,
            nombre: cleanName,
            icono: "tag",
            color: input.color,
            es_fijo_default: Boolean(input.es_fijo_default),
            es_necesario_default: input.es_necesario_default ?? true,
          })
          .select("*")
          .single();
        if (data) {
          const cat = data as Category;
          setState((prev) => ({
            ...prev,
            categories: [...prev.categories, cat],
          }));
          return cat;
        }
        return null;
      }

      const cat: Category = {
        id: `cat-${crypto.randomUUID().slice(0, 8)}`,
        workspace_id: activeWorkspaceId,
        nombre: cleanName,
        icono: "tag",
        color: input.color,
        es_fijo_default: Boolean(input.es_fijo_default),
        es_necesario_default: input.es_necesario_default ?? true,
      };
      setState((prev) => ({
        ...prev,
        categories: [...prev.categories, cat],
      }));
      return cat;
    },
    [state.mode, activeWorkspaceId, setState]
  );

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      setState((prev) => ({
        ...prev,
        categories: prev.categories.filter(
          (c) => !(c.id === categoryId && c.workspace_id !== null)
        ),
      }));
      if (state.mode === "supabase") {
        const sb = createClient();
        await sb
          ?.from("categories")
          .delete()
          .eq("id", categoryId)
          .not("workspace_id", "is", null);
      }
    },
    [state.mode, setState]
  );

  const refreshCloudState = useCallback(async () => {
    if (state.mode !== "supabase") return;
    const res = await reloadCloudDataAction();
    if (res.ok && res.data && res.data.currentUser) {
      const freshData = res.data;
      setState((prev) => ({
        ...prev,
        ...freshData,
        currentUser: freshData.currentUser ?? prev.currentUser,
      }));
    }
  }, [state.mode, setState]);

  const createSharedWorkspace = useCallback(
    async (nombre: string, porcentajeAporte = 50) => {
      if (state.mode !== "supabase") {
        return {
          ok: false,
          error:
            "Creá tu cuenta en la nube para compartir un Fondo Común entre dispositivos.",
        };
      }
      const res = await createSharedWorkspaceAction({
        nombre,
        porcentajeAporteUsuario: porcentajeAporte,
      });
      if (!res.ok) {
        return { ok: false, error: res.error ?? "No se pudo crear el espacio." };
      }
      await refreshCloudState();
      if ("workspace" in res && res.workspace) {
        setActiveWorkspaceId(res.workspace.id);
      }
      return {
        ok: true,
        workspace: "workspace" in res ? res.workspace : undefined,
      };
    },
    [state.mode, refreshCloudState, setActiveWorkspaceId]
  );

  const joinSharedWorkspace = useCallback(
    async (inviteCode: string) => {
      if (state.mode !== "supabase") {
        return {
          ok: false,
          error: "Iniciá sesión en la nube para unirte con código.",
        };
      }
      const res = await joinSharedWorkspaceAction(inviteCode);
      if (!res.ok) {
        return { ok: false, error: res.error ?? "Código inválido o inexistente." };
      }
      await refreshCloudState();
      if ("workspaceId" in res && res.workspaceId) {
        setActiveWorkspaceId(res.workspaceId);
      }
      return { ok: true };
    },
    [state.mode, refreshCloudState, setActiveWorkspaceId]
  );

  const regenerateInviteCode = useCallback(
    async (workspaceId: string) => {
      if (state.mode !== "supabase") {
        return { ok: false, error: "Solo disponible en modo nube." };
      }
      const res = await regenerateInviteCodeAction(workspaceId);
      if (!res.ok || !("code" in res) || !res.code) {
        return {
          ok: false,
          error:
            "error" in res && res.error
              ? res.error
              : "No se pudo regenerar el código.",
        };
      }
      setState((prev) => ({
        ...prev,
        workspaces: prev.workspaces.map((w) =>
          w.id === workspaceId ? { ...w, invite_code: res.code! } : w
        ),
      }));
      return { ok: true, code: res.code };
    },
    [state.mode, setState]
  );

  const leaveSharedWorkspace = useCallback(
    async (workspaceId: string) => {
      if (state.mode !== "supabase") {
        return { ok: false, error: "Solo disponible en modo nube." };
      }
      const res = await leaveSharedWorkspaceAction(workspaceId);
      if (!res.ok) {
        return {
          ok: false,
          error:
            "error" in res && res.error
              ? res.error
              : "No se pudo salir del espacio compartido.",
        };
      }
      await refreshCloudState();
      const personal = state.workspaces.find((w) => w.tipo === "PERSONAL");
      if (personal) {
        setActiveWorkspaceId(personal.id);
      }
      return { ok: true };
    },
    [state.mode, state.workspaces, refreshCloudState, setActiveWorkspaceId]
  );

  const removeWorkspaceMember = useCallback(
    async (workspaceId: string, memberUserId: string) => {
      if (state.mode !== "supabase") {
        return { ok: false, error: "Solo disponible en modo nube." };
      }
      const res = await removeWorkspaceMemberAction(workspaceId, memberUserId);
      if (!res.ok) {
        return {
          ok: false,
          error:
            "error" in res && res.error
              ? res.error
              : "No se pudo quitar al miembro.",
        };
      }
      await refreshCloudState();
      return { ok: true };
    },
    [state.mode, refreshCloudState]
  );

  const importLocalBackupToCloud = useCallback(
    async (snapshot: unknown, options?: { importShared?: boolean }) => {
      if (state.mode !== "supabase") {
        return {
          ok: false,
          error: "Primero conectate con tu cuenta en la nube para importar.",
        };
      }
      const res = await importLocalBackupAction({
        snapshot,
        importShared: options?.importShared ?? true,
      });
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      await refreshCloudState();
      return { ok: true, counts: res.counts };
    },
    [state.mode, refreshCloudState]
  );

  const signOutAccount = useCallback(async () => {
    const sb = createClient();
    if (sb) {
      await sb.auth.signOut();
    }
    window.location.assign("/login");
  }, []);

  const resetDemoData = useCallback(() => {
    if (state.mode !== "demo") return;
    window.localStorage.removeItem(DEMO_STORAGE_KEY);
    window.localStorage.removeItem(SKIPPED_SAVINGS_RESERVE_STORAGE_KEY);
    setSkippedReserveKeys([]);
    const fresh = buildCleanStateSnapshot();
    setState(fresh);
    setActiveWorkspaceId(fresh.workspaces[0].id);
    setLastAlertMessage(null);
  }, [
    state.mode,
    setActiveWorkspaceId,
    setSkippedReserveKeys,
    setState,
    setLastAlertMessage,
  ]);

  return {
    updateWorkspaceConfig,
    updateMemberContributionPct,
    updateProfileTelegramId,
    addKeywordRule,
    deleteKeywordRule,
    addCategory,
    deleteCategory,
    refreshCloudState,
    createSharedWorkspace,
    joinSharedWorkspace,
    regenerateInviteCode,
    leaveSharedWorkspace,
    removeWorkspaceMember,
    importLocalBackupToCloud,
    signOutAccount,
    resetDemoData,
  };
}
