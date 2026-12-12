// Refuse to serve the CRM over plain, unencrypted HTTP, except on the computer that runs it.
// Logins, 2FA setup keys and customer data must never cross a network unencrypted.
//
// Allowed:  https://anything,  http://localhost (the same computer),  development mode.
// Blocked:  http://192.168.x.x, http://some-name... (anything else over plain HTTP).
//
// A TLS proxy in front of the app (for example `tailscale serve`) tells us the original
// protocol in the X-Forwarded-Proto header. This guard stops honest users from
// accidentally using an insecure address; it is not a defence against an attacker.
//
// CRM_ALLOW_INSECURE_HTTP=1 switches the guard off. Do not use it on a real deployment.

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

// The address the visitor actually typed, taken from the Host header ("crm.example.com:443",
// "192.168.1.20:3000", "[::1]:3000", "localhost"). The app's own idea of its address cannot be
// used: a server bound to 127.0.0.1 would call every visitor "localhost".
export function hostnameFromHostHeader(host: string | null | undefined): string {
  const h = (host ?? "").trim().toLowerCase();
  if (h.startsWith("[")) return h.slice(0, h.indexOf("]") + 1 || undefined);
  return h.split(":")[0];
}

export function isSecureEnough(input: {
  protocol: string;              // "http:" or "https:" as the app itself saw it
  forwardedProto: string | null; // X-Forwarded-Proto from a proxy, if any
  hostname: string;
  production: boolean;
  allowInsecure?: boolean;
}): boolean {
  if (!input.production || input.allowInsecure) return true;
  const proto = (input.forwardedProto?.split(",")[0]?.trim() || input.protocol.replace(":", "")).toLowerCase();
  if (proto === "https") return true;
  const host = input.hostname.toLowerCase();
  return LOOPBACK.has(host) || host.endsWith(".localhost");
}

export const INSECURE_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Insecure connection</title>
<style>body{font-family:system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1rem;line-height:1.5}</style></head>
<body><h1>Insecure connection blocked</h1>
<p>This CRM only works over a secure connection (an address starting with <b>https://</b>) or on the computer that runs it.
Your password and customer data would otherwise travel unprotected.</p>
<p>Ask your administrator for the secure address.</p></body></html>`;
