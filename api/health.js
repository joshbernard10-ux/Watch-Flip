// GET /api/health — reports whether config is present (never the values themselves).
export default function handler(req, res) {
  const id = process.env.EBAY_CLIENT_ID || '';
  const secret = process.env.EBAY_CLIENT_SECRET || '';
  const ebayKeys = Object.keys(process.env).filter((k) => k.toUpperCase().includes('EBAY'));
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    ok: Boolean(id && secret),
    EBAY_CLIENT_ID: id ? `set (${id.length} chars, starts "${id.slice(0, 8)}")` : 'MISSING',
    EBAY_CLIENT_SECRET: secret ? `set (${secret.length} chars)` : 'MISSING',
    ebayVarNamesSeen: ebayKeys, // catches typos like "EBAY_CLIENT_ID " or "VITE_EBAY_CLIENT_ID"
    vercelEnv: process.env.VERCEL_ENV || 'unknown',
    deployment: process.env.VERCEL_URL || 'unknown',
  });
}
