import type { NextConfig } from "next";

const allowedDevOrigins = (process.env.ALLOWED_DEV_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  experimental: {
    agentUpgrade: "security",
  },
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  allowedDevOrigins,
  // 1. Exclut les paquets Node.js de l'environnement serveur si nécessaire
  serverExternalPackages: ["sharp", "onnxruntime-node"],

  // 2. Configuration spécifique à Turbopack pour le navigateur
  turbopack: {
    resolveAlias: {
      // Évite que le navigateur cherche à importer la version Node.js
      // "onnxruntime-node": { browser: false },
      // sharp: { browser: false },
    },
  },

  // Note : Gardez la version webpack en bonus si vous faites un "next build" de production
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.alias = {
        ...config.resolve.alias,
        sharp$: false,
        "onnxruntime-node$": false,
      };
    }
    return config;
  },
};

export default nextConfig;
