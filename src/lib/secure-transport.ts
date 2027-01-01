const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

type SecureTransportInput = {
  production: boolean;
  hostname: string;
  protocol: string;
  forwardedProto?: string | null;
};

/** Redirect public production HTTP requests while leaving local development usable. */
export function shouldRedirectToHttps({ production, hostname, protocol, forwardedProto }: SecureTransportInput) {
  if (!production) return false;
  const normalizedHost = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (LOCAL_HOSTS.has(normalizedHost)) return false;

  const trustedProxyProto = forwardedProto?.split(",")[0]?.trim().toLowerCase();
  const scheme = trustedProxyProto || protocol.toLowerCase().replace(/:$/, "");
  return scheme === "http";
}
