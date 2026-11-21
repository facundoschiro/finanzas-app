import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  CardStatementOverride,
  Category,
  CreditCard,
  ExchangeRate,
  InflationRate,
  Installment,
  InstallmentPlan,
  KeywordRule,
  Profile,
  RecurringTemplate,
  SavingsGoal,
  Transaction,
  Workspace,
  WorkspaceMember,
} from "@/types/finance";

export interface HydratedFinanceData {
  mode: "supabase" | "demo";
  currentUser: Profile | null;
  workspaces: Workspace[];
  members: WorkspaceMember[];
  categories: Category[];
  transactions: Transaction[];
  creditCards: CreditCard[];
  installmentPlans: InstallmentPlan[];
  installments: Installment[];
  exchangeRates: ExchangeRate[];
  keywordRules: KeywordRule[];
  savingsGoals: SavingsGoal[];
  inflationRates: InflationRate[];
  recurringTemplates: RecurringTemplate[];
  cardStatementOverrides: CardStatementOverride[];
}

export async function loadInitialFinanceData(): Promise<HydratedFinanceData | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const [{ data: profile }, { data: workspacesData }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("workspaces").select("*").order("created_at", { ascending: true }),
  ]);

  const workspaces = (workspacesData ?? []) as Workspace[];
  const wsIds = workspaces.map((w) => w.id);

  if (wsIds.length === 0) {
    return {
      mode: "supabase",
      currentUser: (profile as Profile | null) ?? null,
      workspaces: [],
      members: [],
      categories: [],
      transactions: [],
      creditCards: [],
      installmentPlans: [],
      installments: [],
      exchangeRates: [],
      keywordRules: [],
      savingsGoals: [],
      inflationRates: [],
      recurringTemplates: [],
      cardStatementOverrides: [],
    };
  }

  const [
    { data: membersData },
    { data: categoriesData },
    { data: txData },
    { data: cardsData },
    { data: plansData },
    { data: ratesData },
    { data: rulesData },
    { data: goalsData },
    { data: inflationData },
    { data: templatesData },
    { data: overridesData },
  ] = await Promise.all([
    supabase
      .from("workspace_members")
      .select("*, profile:profiles(*)")
      .in("workspace_id", wsIds),
    supabase
      .from("categories")
      .select("*")
      .or(`workspace_id.is.null,workspace_id.in.(${wsIds.join(",")})`),
    supabase
      .from("transactions")
      .select("*")
      .in("workspace_id", wsIds)
      .order("fecha", { ascending: false }),
    supabase.from("credit_cards").select("*").in("workspace_id", wsIds),
    supabase.from("installment_plans").select("*").in("workspace_id", wsIds),
    supabase
      .from("exchange_rates")
      .select("*")
      .order("fecha", { ascending: false })
      .limit(60),
    supabase.from("keyword_rules").select("*").in("workspace_id", wsIds),
    supabase.from("savings_goals").select("*").in("workspace_id", wsIds),
    supabase
      .from("inflation_rates")
      .select("*")
      .order("periodo", { ascending: true })
      .then((res) => (res.error ? { data: [] } : res)),
    supabase
      .from("recurring_templates")
      .select("*")
      .in("workspace_id", wsIds)
      .then((res) => (res.error ? { data: [] } : res)),
    supabase
      .from("card_statement_overrides")
      .select("*")
      .in("workspace_id", wsIds)
      .then((res) => (res.error ? { data: [] } : res)),
  ]);

  const planIds = (plansData ?? []).map((p) => p.id);
  const { data: installmentsData } =
    planIds.length > 0
      ? await supabase.from("installments").select("*").in("plan_id", planIds)
      : { data: [] };

  return {
    mode: "supabase",
    currentUser: (profile as Profile | null) ?? null,
    workspaces,
    members: (membersData ?? []) as WorkspaceMember[],
    categories: (categoriesData ?? []) as Category[],
    transactions: (txData ?? []) as Transaction[],
    creditCards: (cardsData ?? []) as CreditCard[],
    installmentPlans: (plansData ?? []) as InstallmentPlan[],
    installments: (installmentsData ?? []) as Installment[],
    exchangeRates: (ratesData ?? []) as ExchangeRate[],
    keywordRules: (rulesData ?? []) as KeywordRule[],
    savingsGoals: (goalsData ?? []) as SavingsGoal[],
    inflationRates: (inflationData ?? []) as InflationRate[],
    recurringTemplates: (templatesData ?? []) as RecurringTemplate[],
    cardStatementOverrides: (overridesData ?? []) as CardStatementOverride[],
  };
}
