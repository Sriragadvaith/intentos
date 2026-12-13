/** The public Vercel deployment is a visual showcase, never an automation host. */
export function publicShowcase() {
  return process.env.INTENTOS_PUBLIC_SHOWCASE === "true" ||
    process.env.VERCEL === "1" ||
    process.env.VERCEL_ENV === "production" ||
    process.env.VERCEL_ENV === "preview";
}

export function showcaseUnavailable() {
  return Response.json(
    { error: "Automation is available only in the trusted local IntentOS runtime." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}
