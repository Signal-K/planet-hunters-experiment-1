import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // The editor Simple Browser and local Docker preview use these hosts.
  allowedDevOrigins: [
    "web",
    "localhost",
    "a510476c1514819188622455a6292a1a--3000--preview.chatgpt.site",
    // Cloud preview hosts used by Freebuff sessions. A blocked dev origin
    // stopped hydration on /game, so the game stayed on its loading shell.
    "*.freebuff.site",
    "*.agent37.app",
  ],
  // A Cloud preview is opened on a remote preview hostname, so browser-side
  // PocketBase requests to localhost would point at the viewer's computer.
  // Proxy dev-only requests through Next so auth and saves reach the PB
  // processes on this same Cloud machine.
  async rewrites() {
    const shared = process.env.SHARED_PB_INTERNAL_URL ?? "http://127.0.0.1:8090"
    const landnam = process.env.LANDNAM_PB_INTERNAL_URL ?? "http://127.0.0.1:8096"
    // `LANDNAM_DEV_PB_PROXY=1` keeps the proxy in a production build for a
    // cloud preview check. It is off by default and never set in a deploy.
    const proxy = process.env.NODE_ENV === "development" || process.env.LANDNAM_DEV_PB_PROXY === "1";
    return proxy ? [
      { source: "/_dev/pb/shared/:path*", destination: `${shared}/:path*` },
      { source: "/_dev/pb/landnam/:path*", destination: `${landnam}/:path*` },
    ] : []
  },
  turbopack: {
    root: process.cwd(),
  },
  // Keep the game canvas clear in the editor preview. Compile/runtime errors
  // still surface in the terminal.
  devIndicators: false,
};

export default nextConfig;
