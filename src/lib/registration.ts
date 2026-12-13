export const googleFormsOrigin = "https://docs.google.com";
export const responderPath =
  /^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]{10,160}\/viewform\/?$/;

export function inspectRegistration(input: string) {
  const entries = input.trim().split(/\s+/);
  if (entries.length > 12)
    throw Error("Register at most twelve exact page URLs.");
  const urls = entries.map((entry) => {
    let url: URL;
    try {
      url = new URL(entry);
    } catch {
      throw Error("Enter a complete website URL including https://.");
    }
    if (url.username || url.password || url.hash)
      throw Error("Remove credentials and fragments from the URL.");
    if (url.hostname === "forms.gle")
      throw Error(
        "Open the shortened link and paste the full Google Forms responder URL.",
      );
    if (url.origin === googleFormsOrigin) {
      if (!responderPath.test(url.pathname))
        throw Error("Use the Google Forms responder link ending in /viewform.");
      if ([...url.searchParams.keys()].some((key) => key !== "usp"))
        throw Error(
          "Remove prefilled answers and query parameters from the responder link.",
        );
      url.search = "";
    } else if (
      url.search ||
      (url.protocol !== "https:" && url.origin !== "http://127.0.0.1:3197")
    ) {
      throw Error("Use an exact HTTPS page URL without query parameters.");
    }
    return url;
  });
  const origin = urls[0].origin;
  if (urls.some((u) => u.origin !== origin))
    throw Error("Register one website origin at a time.");
  return {
    origin,
    paths: [...new Set(urls.map((u) => u.pathname))],
    summary:
      origin === googleFormsOrigin
        ? "Google Forms responder link recognized. Registration only. Question types, sign-in settings and response verification require an authorized form inspection."
        : "URL scope identified. Standard HTML form replay requires operator approval, supported named fields and a reviewed confirmation. Page controls and authentication have not been inspected.",
  };
}
