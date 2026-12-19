/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    // Serve modern formats (WebP/AVIF) where the browser supports them.
    formats: ['image/avif', 'image/webp'],
    // Allow optimization of pet photos served from remote upload hosts.
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
  experimental: {
    // Split analytics chart modules into separate chunks so the /analytics
    // route does not eagerly load every chart component in the initial bundle.
    optimizePackageImports: ['recharts', 'chart.js', 'react-chartjs-2'],
  },
  webpack(config, { isServer }) {
    if (!isServer) {
      // Ensure dynamically imported analytics chart sections are emitted as
      // their own async chunks rather than being merged into the initial bundle.
      config.optimization = {
        ...config.optimization,
        splitChunks: {
          ...(config.optimization && config.optimization.splitChunks),
          chunks: 'all',
          cacheGroups: {
            ...((config.optimization &&
              config.optimization.splitChunks &&
              config.optimization.splitChunks.cacheGroups) || {}),
            analyticsCharts: {
              test: /[\\/]components[\\/]analytics[\\/]charts[\\/]/, 
              name: false,
              chunks: 'async',
              enforce: true,
              priority: 20,
            },
          },
        },
      };
    }
    return config;
  },
  async headers() {
    return [
      {
        // Public emergency profiles: never index, never leak referrer, never cache.
        source: '/emergency/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, noarchive, nosnippet, nofollow',
          },
        },
      };
    }
    return config;
  },
};

module.exports = nextConfig;
