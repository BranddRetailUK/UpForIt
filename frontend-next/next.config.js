/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    return [
      {
        source: "/music/competition",
        destination: "/events/nye-2026/blackleys-bucket",
        permanent: true
      }
    ];
  },
  outputFileTracingIncludes: { "/api/analytics/hit": ["./node_modules/dbip-city-lite/*.mmdb.gz"], "/*": ["./assets/fonts/*.ttf"] },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.shopify.com"
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com"
      }
    ]
  }
};

module.exports = nextConfig;
