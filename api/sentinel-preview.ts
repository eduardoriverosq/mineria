interface VercelReq {
  query?: Record<string, string | string[] | undefined>;
}

interface VercelRes {
  setHeader(name: string, value: string): void;
  status(code: number): {
    json(body: unknown): void;
    send(body: unknown): void;
  };
}

const ALLOWED_SENTINEL_ID = /^S2[A-C]_[0-9]{2}[A-Z]{3}_[0-9]{8}_[0-9]_L2A$/;
const SENTINEL_THUMB_HOST = 'sentinel-cogs.s3.us-west-2.amazonaws.com';

export default async function handler(req: VercelReq, res: VercelRes) {
  const rawSceneId = req.query?.sceneId;
  const sceneId = typeof rawSceneId === 'string' ? rawSceneId : '';
  if (!ALLOWED_SENTINEL_ID.test(sceneId)) {
    return res.status(400).json({ error: 'Identificador de escena Sentinel-2 inválido.' });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);

  try {
    const stacItemUrl = `https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items/${encodeURIComponent(sceneId)}`;
    const itemRes = await fetch(stacItemUrl, { signal: controller.signal });
    if (!itemRes.ok) {
      return res.status(404).json({ error: 'Escena no encontrada en catálogo activo.' });
    }

    const item = (await itemRes.json()) as { assets?: { thumbnail?: { href?: string } } };
    const thumbHref = item.assets?.thumbnail?.href;
    if (typeof thumbHref !== 'string') {
      return res.status(404).json({ error: 'La escena no tiene vista previa disponible.' });
    }

    const parsed = new URL(thumbHref);
    if (parsed.protocol !== 'https:' || parsed.hostname !== SENTINEL_THUMB_HOST) {
      return res.status(403).json({ error: 'Origen satelital no permitido.' });
    }

    const upstream = await fetch(parsed.toString(), { signal: controller.signal });
    if (!upstream.ok) {
      return res.status(502).json({ error: 'No se pudo descargar vista previa Sentinel-2.' });
    }

    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      return res.status(502).json({ error: 'Tipo de contenido inesperado.' });
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, s-maxage=3600, max-age=3600');
    return res.status(200).send(buffer);
  } catch {
    return res.status(504).json({ error: 'Tiempo de espera agotado al obtener vista Sentinel-2.' });
  } finally {
    clearTimeout(timer);
  }
}
