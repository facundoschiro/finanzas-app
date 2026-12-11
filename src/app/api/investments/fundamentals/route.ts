import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { fetchCompanyFundamentals } from "@/lib/investments/fundamentals-provider";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isMfaChallengeRequired } from "@/lib/supabase/mfa";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const FundamentalsRequestSchema = z.object({
  tickerUsa: z
    .string()
    .trim()
    .min(1)
    .max(20)
    .regex(/^[A-Za-z0-9.\-^]+$/),
  forceRefresh: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  if (isSupabaseConfigured()) {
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
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Payload inválido" },
      { status: 400 }
    );
  }

  const parsed = FundamentalsRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: "Ingresá un ticker válido de EE.UU. (ej. MELI, AAPL, JPM, SPY)." },
      { status: 400 }
    );
  }

  const snapshot = await fetchCompanyFundamentals({
    tickerUsa: parsed.data.tickerUsa,
    forceRefresh: Boolean(parsed.data.forceRefresh),
  });

  if (!snapshot) {
    return NextResponse.json(
      {
        ok: false,
        error: `No encontramos datos de mercado para «${parsed.data.tickerUsa.toUpperCase()}». Verificá el símbolo en EE.UU. o cargá los datos manualmente.`,
      },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ok: true,
    snapshot,
  });
}
