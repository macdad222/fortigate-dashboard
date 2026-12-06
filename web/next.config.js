/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: ['better-sqlite3', '@duckdb/node-api', '@duckdb/node-bindings']
  },
  output: 'standalone'
};

module.exports = nextConfig;
