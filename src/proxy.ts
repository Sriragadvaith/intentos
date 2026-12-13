import { NextResponse, type NextRequest } from "next/server";
import { publicShowcase } from "@/lib/public-showcase";

export function proxy(_request: NextRequest) {
  if (publicShowcase()) {
    return NextResponse.json(
      { error: "Automation is available only in the trusted local IntentOS runtime." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.next();
}

export const config = { matcher: "/api/:path*" };
