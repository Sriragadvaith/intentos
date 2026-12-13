import { publicShowcase } from "./lib/public-showcase";

export async function register() {
  if (publicShowcase()) return;
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureSchedulerLoop, tickDueSchedules } = await import("./lib/scheduler");
    ensureSchedulerLoop();
    // Safe single missed-run catch-up after boot/restart (bounded by approval expiry and concurrency locks)
    setTimeout(() => {
      void tickDueSchedules().catch(() => {});
    }, 1500).unref?.();
  }
}
