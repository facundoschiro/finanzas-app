/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["pdf-parse", "xlsx"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
