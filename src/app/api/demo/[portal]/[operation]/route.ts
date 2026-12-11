import { z } from "zod";
import { approvalHeader, consumeSubmission } from "@/lib/approval";
import { errorResponse, localJson, RequestError } from "@/lib/http";
import { portalId, portals } from "@/lib/portals";
import { saveReceipt } from "@/lib/receipts";
import { updateData } from "@/lib/store";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ portal: string; operation: string }> }) {
  try {
    const { portal, operation } = await params;
    const id = portalId.parse(portal);
    const input = await localJson(request);
    if (operation === "variant") {
      const { variant } = z.strictObject({ variant: z.enum(["original", "changed"]) }).parse(input);
      await updateData((data) => { data.variants[id] = variant; });
      return Response.json({ variant });
    }
    if (operation === "submit") {
      const values = portals[id].values.parse(input);
      const token = request.headers.get(approvalHeader);
      if (token !== null && !consumeSubmission(token, id, values)) {
        throw new RequestError(403, "This automated submission lacks a matching approval.");
      }
      return Response.json(await saveReceipt(id, values));
    }
    throw new RequestError(404, "Unknown demo operation.");
  } catch (error) {
    return errorResponse(error);
  }
}
