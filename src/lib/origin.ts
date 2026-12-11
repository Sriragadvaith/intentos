export function demoOrigin() {
  const configured = process.env.DEMO_ORIGIN || "http://127.0.0.1:3000";
  const url = new URL(configured);
  if (
    url.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(url.hostname)
    || url.username || url.password || url.pathname !== "/" || url.search || url.hash
  ) {
    throw new Error("DEMO_ORIGIN must be an HTTP loopback origin.");
  }
  return url.origin;
}
