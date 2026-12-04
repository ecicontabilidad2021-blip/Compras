import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["@react-pdf/renderer", "pdfkit"],
  // pdfkit carga las fuentes estándar (Helvetica, etc.) con un require dinámico que el rastreo de
  // archivos de Next no detecta: sin esto, en Vercel faltan y todo PDF termina en error 500.
  outputFileTracingIncludes: {
    "/**": ["./node_modules/pdfkit/js/standard-fonts/**", "./node_modules/pdfkit/js/data/**"],
  },
  experimental: { serverActions: { bodySizeLimit: "10mb" } },
};

export default nextConfig;
