/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true, devIndicators: false,
  outputFileTracingRoot: process.cwd(),
  serverExternalPackages: ["exceljs"],
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "same-origin" },
    ] }];
  },
};
export default nextConfig;
