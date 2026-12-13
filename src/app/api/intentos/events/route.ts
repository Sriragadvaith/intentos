import { listEventsSince, subscribeEvents } from "@/lib/events";
import { publicShowcase, showcaseUnavailable } from "@/lib/public-showcase";
import { allowRead, errorResponse } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (publicShowcase()) return showcaseUnavailable();
  try {
    allowRead(request);
    const url = new URL(request.url);
    const lastIdHeader = request.headers.get("last-event-id") ?? url.searchParams.get("since") ?? "0";
    const lastSeq = Number.isFinite(Number(lastIdHeader)) ? Number(lastIdHeader) : 0;

    const encoder = new TextEncoder();
    let unsubscribe: (() => void) | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const send = (seq: number, eventName: string, data: unknown) => {
          controller.enqueue(encoder.encode(`id: ${seq}\nevent: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`));
        };
        for (const missed of listEventsSince(lastSeq)) {
          send(missed.seq, missed.type, missed);
        }
        unsubscribe = subscribeEvents((event) => {
          send(event.seq, event.type, event);
        });
        heartbeat = setInterval(() => {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        }, 15_000);
      },
      cancel() {
        unsubscribe?.();
        if (heartbeat) clearInterval(heartbeat);
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
