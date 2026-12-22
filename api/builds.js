const { getBuildRecommendations } = require('../lib/build-recommendations.cjs');

module.exports = async function handler(req, res) {
  const origin = req.headers.origin;
  const allowedOrigins = new Set([
    'https://dienieper.github.io',
    ...(process.env.ALLOWED_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean)
  ]);
  let isSameOrigin = false;
  if (origin) {
    try {
      isSameOrigin = new URL(origin).host === req.headers.host;
    } catch {}
  }

  if (origin && !allowedOrigins.has(origin) && !isSameOrigin) {
    return res.status(403).json({ error: 'Origem não autorizada.' });
  }

  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({ error: 'Método não permitido.' });
  }

  try {
    const result = await getBuildRecommendations({
      championId: req.query.championId,
      lane: req.query.lane
    });
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
    return res.status(200).json(result);
  } catch (error) {
    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 502;
    return res.status(statusCode).json({ error: error.message || 'Não foi possível buscar os dados da fonte.' });
  }
};
