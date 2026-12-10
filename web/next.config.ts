import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // A dedicated dev output avoids reusing `.next` artifacts from another
  // branch/target when the account-free local sandbox is launched.
  distDir: process.env.LANDNAM_SANDBOX_DIST_DIR ?? ".next",
  // The editor Simple Browser and local Docker preview use these hosts.
  allowedDevOrigins: [
    "web",
    "localhost",
    "a510476c1514819188622455a6292a1a--3000--preview.chatgpt.site",
  ],
  // A Cloud preview is opened on a remote preview hostname, so browser-side
  // PocketBase requests to localhost would point at the viewer's computer.
  // Proxy dev-only requests through Next so auth and saves reach the PB
  // processes on this same Cloud machine.
  async rewrites() {
    const shared = process.env.SHARED_PB_INTERNAL_URL ?? "http://127.0.0.1:8090"
    const landnam = process.env.LANDNAM_PB_INTERNAL_URL ?? "http://127.0.0.1:8096"
    return process.env.NODE_ENV === "development" ? [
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
