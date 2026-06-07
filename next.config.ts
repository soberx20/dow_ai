import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ['drastic-exemplary-whacking.ngrok-free.dev'],
  experimental: {
    serverActions: {
      allowedOrigins: ['drastic-exemplary-whacking.ngrok-free.dev'],
    },
  },
};

export default nextConfig;

