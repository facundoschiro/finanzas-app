import { handleStatementParseRequest } from "@/lib/finance/statement-parse-handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handleStatementParseRequest(req);
}
