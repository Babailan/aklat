const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The sample book.
config.resolver.assetExts.push('epub');

// Only for the browser preview: expo-sqlite runs as WebAssembly there and needs these headers.
config.resolver.assetExts.push('wasm');
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  return middleware(req, res, next);
};

module.exports = config;
