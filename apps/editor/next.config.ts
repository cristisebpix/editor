import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  serverExternalPackages: ['@resvg/resvg-js'],
  async redirects() {
    return [
      { source: '/scenes', destination: '/projects', permanent: false },
      { source: '/scenes/:path*', destination: '/projects', permanent: false },
      { source: '/privacy', destination: '/', permanent: false },
      { source: '/terms', destination: '/', permanent: false },
    ]
  },
  async rewrites() {
    const cdn =
      process.env.NEXT_PUBLIC_ASSETS_CDN_URL ??
      (process.env.NODE_ENV === 'production' ? 'https://editor.pascal.app' : 'http://localhost:3002')
    // public/icons/*.webp is served locally first; rewrites are fallback only.
    return [
      {
        source: '/items/:path*',
        destination: `${cdn}/items/:path*`,
      },
      {
        source: '/icons/:path*',
        destination: `${cdn}/icons/:path*`,
      },
      {
        source: '/material/:path*',
        destination: `${cdn}/material/:path*`,
      },
    ]
  },
  logging: {
    browserToTerminal: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  transpilePackages: [
    'three',
    '@pascal-app/viewer',
    '@pascal-app/core',
    '@pascal-app/editor',
    '@pascal-app/nodes',
    '@pascal-app/mcp',
  ],
  turbopack: {
    resolveAlias: {
      react: './node_modules/react',
      three: './node_modules/three',
      '@react-three/fiber': './node_modules/@react-three/fiber',
      '@react-three/drei': './node_modules/@react-three/drei',
    },
    root: '../..',
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '100mb',
    },
  },
  images: {
    unoptimized: process.env.NEXT_PUBLIC_ASSETS_CDN_URL?.startsWith('http://localhost') ?? false,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
      {
        protocol: 'http',
        hostname: '**',
      },
    ],
  },
}

export default nextConfig
