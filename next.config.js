/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  // Keep the dashboard and its API routes warm during local wallet sign-in.
  onDemandEntries: { maxInactiveAge: 300000, pagesBufferLength: 20 },
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
};

module.exports = nextConfig;
