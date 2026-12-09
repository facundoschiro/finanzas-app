import { NextResponse, type NextRequest } from "next/server";
import {
  DEFAULT_FALLBACK_RATES,
  getLatestExchangeRate,
} from "@/lib/finance/exchange-rate";
import { computePersonalFinanceBridgeMetrics } from "@/lib/investments/finance-bridge";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isMfaChallengeRequired } from "@/lib/supabase/mfa";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  CardStatementOverride,
  Category,
  CreditCard,
  ExchangeRate,
  Installment,
  InstallmentPlan,
  Transaction,
  Workspace,
} from "@/types/finance";
import type { RetirementWindowMonths } from "@/types/investments";

export async function GET(request: NextRequest) {
  const rawMonths = Number(request.nextUrl.searchParams.get("months") ?? "6");
  const windowMonths: RetirementWindowMonths =
    rawMonths === 3 || rawMonths === 12 ? rawMonths : 6;

  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      mode: "demo",
      metrics: null,
    });
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json(
      { ok: false, error: "Sesión inválida" },
      { status: 401 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, error: "No autenticado" },
      { status: 401 }
    );
  }

  const hasVerifiedFactor = (user.factors ?? []).some(
    (f) => f.status === "verified"
  );
  const { data: aalData } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (
    isMfaChallengeRequired({
      currentLevel: aalData?.currentLevel,
      nextLevel: aalData?.nextLevel,
      hasVerifiedFactor,
    })
  ) {
    return NextResponse.json(
      { ok: false, error: "Se requiere 2FA" },
      { status: 403 }
    );
  }

  // Lectura estricta del espacio PERSONAL del usuario (jamás SHARED)
  const { data: workspacesData } = await supabase
    .from("workspaces")
    .select("*")
    .eq("tipo", "PERSONAL")
    .order("created_at", { ascending: true });

  const personalWorkspaces = (workspacesData ?? []) as Workspace[];
  const personalWs = personalWorkspaces[0];
  if (!personalWs) {
    return NextResponse.json({
      ok: true,
      mode: "supabase",
      metrics: null,
    });
  }

  const [
    { data: txData },
    { data: plansData },
    { data: categoriesData },
    { data: cardsData },
    { data: overridesData },
    { data: ratesData },
  ] = await Promise.all([
    supabase
      .from("transactions")
      .select("*")
      .eq("workspace_id", personalWs.id)
      .order("fecha", { ascending: false }),
    supabase
      .from("installment_plans")
      .select("*")
      .eq("workspace_id", personalWs.id),
    supabase
      .from("categories")
      .select("*")
      .or(`workspace_id.is.null,workspace_id.eq.${personalWs.id}`),
    supabase
      .from("credit_cards")
      .select("*")
      .eq("workspace_id", personalWs.id),
    supabase
      .from("card_statement_overrides")
      .select("*")
      .eq("workspace_id", personalWs.id)
      .then((res) => (res.error ? { data: [] } : res)),
    supabase
      .from("exchange_rates")
      .select("*")
      .order("fecha", { ascending: false })
      .limit(60),
  ]);

  const plans = (plansData ?? []) as InstallmentPlan[];
  const planIds = plans.map((p) => p.id);
  const { data: installmentsData } =
    planIds.length > 0
      ? await supabase.from("installments").select("*").in("plan_id", planIds)
      : { data: [] };

  const exchangeRates = (ratesData ?? []) as ExchangeRate[];
  const currentFxRate =
    exchangeRates.length > 0
      ? getLatestExchangeRate(
          exchangeRates,
          personalWs.tipo_dolar_referencia ?? "MEP"
        )
      : DEFAULT_FALLBACK_RATES[personalWs.tipo_dolar_referencia ?? "MEP"];

  const metrics = computePersonalFinanceBridgeMetrics({
    workspaces: [personalWs],
    transactions: (txData ?? []) as Transaction[],
    plans,
    installments: (installmentsData ?? []) as Installment[],
    categories: (categoriesData ?? []) as Category[],
    cards: (cardsData ?? []) as CreditCard[],
    statementOverrides: (overridesData ?? []) as CardStatementOverride[],
    currentFxRate,
    windowMonths,
  });

  return NextResponse.json({
    ok: true,
    mode: "supabase",
    metrics,
  });
}
