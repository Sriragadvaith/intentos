import { z } from "zod";
import { publicShowcase, showcaseUnavailable } from "@/lib/public-showcase";
import { approvalHeader, consumeSubmissionPermit } from "@/lib/approval";
import { errorResponse, localJson, RequestError } from "@/lib/http";
import { portalId, portals } from "@/lib/portals";
import { saveReceipt } from "@/lib/receipts";
import { updateData } from "@/lib/store";

export const runtime = "nodejs";

export async function POST(request: Request, { params }: { params: Promise<{ portal: string; operation: string }> }) {
  if (publicShowcase()) return showcaseUnavailable();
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
      let allowUpdate = false;
      if (token !== null) {
        const consumed = consumeSubmissionPermit(token, id, values);
        if (!consumed.valid) throw new RequestError(403, "This automated submission lacks a matching approval.");
        allowUpdate = consumed.allowUpdate;
      }
      return Response.json(await saveReceipt(id, values, allowUpdate));
    }
    throw new RequestError(404, "Unknown demo operation.");
  } catch (error) {
    return errorResponse(error);
  }
}
