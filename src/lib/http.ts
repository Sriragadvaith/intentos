import { ZodError } from "zod";
import { demoOrigin } from "./origin";

export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function allowRead(request: Request) {
  const origin = demoOrigin();
  if (request.headers.get("host") !== new URL(origin).host || (request.headers.has("origin") && request.headers.get("origin") !== origin)) {
    throw new RequestError(403, "Use the configured loopback origin.");
  }
}

export async function localJson(request: Request): Promise<unknown> {
  allowRead(request);
  if (request.headers.get("origin") !== demoOrigin()) {
    throw new RequestError(403, "Open IntentOS on its configured loopback origin.");
  }
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    throw new RequestError(415, "Expected a JSON request.");
  }
  if (!request.body) throw new RequestError(400, "Expected a JSON body.");
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let content = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 3_200_000) {
      await reader.cancel();
      throw new RequestError(413, "Request is too large.");
    }
    content += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(content + decoder.decode());
  } catch {
    throw new RequestError(400, "Invalid JSON.");
  }
}

export function errorResponse(error: unknown) {
  if (error instanceof RequestError) return Response.json({ error: error.message }, { status: error.status });
  if (error instanceof ZodError) {
    // Zod can include untrusted property names and values in diagnostics.
    return Response.json({ error: "Invalid request. Check the recording, field mappings and approval." }, { status: 400 });
  }
  console.error("IntentOS request failed", error instanceof Error ? error.name : "Unknown error");
  return Response.json({ error: "The server could not complete the request." }, { status: 500 });
}
