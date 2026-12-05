import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // The editor Simple Browser and local Docker preview use these hosts.
  allowedDevOrigins: [
    "web",
    "localhost",
    "a510476c1514819188622455a6292a1a--3000--preview.chatgpt.site",
  ],
  turbopack: {
    root: process.cwd(),
  },
  // Keep the game canvas clear in the editor preview. Compile/runtime errors
  // still surface in the terminal.
  devIndicators: false,
};

export default nextConfig;
