import { handleHealthRequest } from "@/lib/http/handlers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  return handleHealthRequest();
}
