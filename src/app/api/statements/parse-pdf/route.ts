import { handleStatementParseRequest } from "@/app/api/statements/parse/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handleStatementParseRequest(req);
}
