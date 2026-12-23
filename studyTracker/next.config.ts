import type { NextConfig } from "next";
import { BASE_PATH } from "./config/base-path";

const nextConfig: NextConfig = {
  basePath: BASE_PATH,
  // better-sqlite3 is a native module: keep it out of the bundle.
  serverExternalPackages: ["better-sqlite3"],
};

export default nextConfig;
