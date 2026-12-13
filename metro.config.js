const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Ensure the backend OAuth server folder is never bundled into the mobile app.
config.resolver = config.resolver || {};
config.resolver.blockList = [
  new RegExp(`^${path.resolve(__dirname, 'server').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}.*`),
];

// Serve the web app cleanly at /app (with no trailing slash):
// redirect browser HTML requests for "/" or "/app/" to "/app".
config.server = config.server || {};
const previousEnhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (metroMiddleware, server) => {
  const middleware = previousEnhanceMiddleware
    ? previousEnhanceMiddleware(metroMiddleware, server)
    : metroMiddleware;

  return (req, res, next) => {
    const accept = String(req.headers?.accept || '');
    const urlPath = (req.url || '').split('?')[0];
    if (
      req.method === 'GET' &&
      accept.includes('text/html') &&
      (urlPath === '/' || urlPath === '/app/')
    ) {
      const queryIndex = (req.url || '').indexOf('?');
      const query = queryIndex >= 0 ? req.url.slice(queryIndex) : '';
      res.statusCode = 302;
      res.setHeader('Location', `/app${query}`);
      res.end();
      return;
    }
    return middleware(req, res, next);
  };
};

module.exports = config;
