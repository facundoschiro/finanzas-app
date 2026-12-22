import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  getCachedCedearRatiosSnapshot,
  syncOfficialCedearRatios,
} from "@/lib/investments/cedear-ratios-sync";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isMfaChallengeRequired } from "@/lib/supabase/mfa";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SyncRequestSchema = z.object({
  forceRefresh: z.boolean().optional(),
});

async function authorizeRequest() {
  if (!isSupabaseConfigured()) {
    return { ok: true as const, supabase: null };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { ok: false as const, status: 401, error: "Sesión inválida" };
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { ok: false as const, status: 401, error: "No autenticado" };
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
    return { ok: false as const, status: 403, error: "Se requiere 2FA" };
  }

  return { ok: true as const, supabase };
}

export async function GET() {
  const auth = await authorizeRequest();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }

  const snapshot = await getCachedCedearRatiosSnapshot(auth.supabase);
  return NextResponse.json({
    ok: true,
    snapshot,
  });
}

export async function POST(request: NextRequest) {
  const auth = await authorizeRequest();
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, error: auth.error },
      { status: auth.status }
    );
  }

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const parsed = SyncRequestSchema.safeParse(body);
  const forceRefresh = parsed.success
    ? (parsed.data.forceRefresh ?? true)
    : true;

  const res = await syncOfficialCedearRatios({ forceRefresh });
  if (!res.ok) {
    return NextResponse.json(
      { ok: false, error: res.error, snapshot: res.snapshot },
      { status: 502 }
    );
  }

  return NextResponse.json({
    ok: true,
    snapshot: res.snapshot,
    fromCache: res.fromCache,
  });
}
