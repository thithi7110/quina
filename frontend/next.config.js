/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // styled-components を SWC で有効化（SSR のスタイル一貫性のため）。
  compiler: {
    styledComponents: true,
  },
  // Docker 本番イメージ用に standalone 出力。
  output: "standalone",
};

module.exports = nextConfig;
