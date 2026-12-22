import { NextResponse } from "next/server";
import { runOpportunityAlertsCheckForUser } from "@/lib/investments/opportunity-alerts";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isMfaChallengeRequired } from "@/lib/supabase/mfa";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      ok: true,
      mode: "demo",
      report: {
        evaluatedCount: 0,
        actionableCount: 0,
        newTransitionsCount: 0,
        sentToTelegram: false,
        alerts: [],
      },
      message:
        "Las alertas automáticas por Telegram requieren Supabase y un TELEGRAM_BOT_TOKEN configurado.",
    });
  }

  try {
    const supabase = await createServerSupabaseClient();
    if (!supabase) {
      return NextResponse.json(
        { error: "Cliente de Supabase no disponible." },
        { status: 500 }
      );
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const hasVerifiedFactor = (user.factors ?? []).some(
      (factor) => factor.status === "verified"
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
        { error: "Completá la verificación 2FA primero." },
        { status: 403 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      forceResend?: boolean;
    };

    const report = await runOpportunityAlertsCheckForUser({
      supabase,
      userId: user.id,
      forceResendActionable: Boolean(body.forceResend),
    });

    return NextResponse.json({ ok: true, report });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Error evaluando alertas de inversión.",
      },
      { status: 500 }
    );
  }
}
