// API-Basis-URL. Standard: gleiche Herkunft wie die App (Nginx leitet /api an das Backend).
// Überschreibbar über <meta name="bk-api-base" content="..."> oder window.BUEROKLAR_API_BASE.
function resolveApiBase() {
  if (typeof window !== 'undefined') {
    if (window.BUEROKLAR_API_BASE) return window.BUEROKLAR_API_BASE;
    const meta = document.querySelector('meta[name="bk-api-base"]');
    if (meta?.content) return meta.content;
  }
  return '/api';
}

export const API_BASE = resolveApiBase();
