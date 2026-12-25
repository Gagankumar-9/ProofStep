import { handleEdgeFuzzRequest } from "@/lib/http/handlers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request): Promise<Response> {
  return handleEdgeFuzzRequest(req);
}
