import { z } from "zod";
import { allowRead, errorResponse } from "@/lib/http";
import { exportAutomationReport } from "@/lib/reports";
import { publicShowcase, showcaseUnavailable } from "@/lib/public-showcase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const querySchema = z.object({
  id: z.string().trim().min(2).max(80),
  format: z.enum(["csv", "xlsx", "pdf"]).default("csv"),
});

export async function GET(request: Request) {
  if (publicShowcase()) return showcaseUnavailable();
  try {
    allowRead(request);
    const url = new URL(request.url);
    const { id, format } = querySchema.parse({
      id: url.searchParams.get("id"),
      format: url.searchParams.get("format") ?? "csv",
    });
    const file = exportAutomationReport(id, format);
    return new Response(new Uint8Array(file.body), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `attachment; filename="${file.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
