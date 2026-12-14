import fs from 'node:fs';
import path from 'node:path';
import type { VideoStoryboardScene } from '@nova/shared';

interface VisualFetchResult {
  assetType: 'image' | 'procedural';
  assetUrl: string | null;
  localAssetPath: string | null;
  assetSource: string;
  assetLicense: string;
  assetAttribution: string;
}

async function downloadToFile(url: string, destPath: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'NOVA-Astitva-Studio/1.0' },
      cache: 'no-store',
    });
    if (!res.ok) return false;
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.startsWith('image/')) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength < 2048) return false;
    fs.mkdirSync(path.dirname(destPath), { recursive: true });
    fs.writeFileSync(destPath, buf);
    return true;
  } catch {
    return false;
  }
}

async function searchPexels(query: string): Promise<{
  url: string;
  license: string;
  attribution: string;
} | null> {
  const key = process.env.PEXELS_API_KEY?.trim();
  if (!key) return null;
  try {
    const res = await fetch(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=portrait&per_page=3`,
      { headers: { Authorization: key }, cache: 'no-store' }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      photos?: Array<{
        photographer?: string;
        src?: { large2x?: string; portrait?: string; large?: string };
      }>;
    };
    const photo = data.photos?.[0];
    const url = photo?.src?.portrait ?? photo?.src?.large2x ?? photo?.src?.large;
    if (!url) return null;
    return {
      url,
      license: 'Pexels Royalty-Free License',
      attribution: `Photo by ${photo?.photographer ?? 'Pexels Creator'} on Pexels`,
    };
  } catch {
    return null;
  }
}

async function searchPixabay(query: string): Promise<{
  url: string;
  license: string;
  attribution: string;
} | null> {
  const key = process.env.PIXABAY_API_KEY?.trim();
  if (!key) return null;
  try {
    const res = await fetch(
      `https://pixabay.com/api/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(
        query
      )}&image_type=photo&orientation=vertical&per_page=3`,
      { cache: 'no-store' }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      hits?: Array<{ largeImageURL?: string; user?: string }>;
    };
    const hit = data.hits?.[0];
    if (!hit?.largeImageURL) return null;
    return {
      url: hit.largeImageURL,
      license: 'Pixabay Content License (Royalty-Free)',
      attribution: `Image by ${hit.user ?? 'Pixabay Contributor'} on Pixabay`,
    };
  } catch {
    return null;
  }
}

async function searchWikimediaCommons(query: string): Promise<{
  url: string;
  license: string;
  attribution: string;
} | null> {
  try {
    const apiUrl =
      'https://commons.wikimedia.org/w/api.php?action=query&generator=search' +
      `&gsrsearch=${encodeURIComponent(query)}&gsrnamespace=6&gsrlimit=5` +
      '&prop=imageinfo&iiprop=url|mime|extmetadata&iiurlwidth=1080&format=json';

    const res = await fetch(apiUrl, {
      headers: { 'User-Agent': 'NOVA-Astitva-Studio/1.0' },
      cache: 'no-store',
    });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              thumburl?: string;
              url?: string;
              mime?: string;
              extmetadata?: {
                LicenseShortName?: { value?: string };
                Artist?: { value?: string };
              };
            }>;
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages ?? {});
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      if (!info) continue;
      if (!info.mime?.startsWith('image/') || info.mime === 'image/svg+xml') continue;
      const imgUrl = info.thumburl ?? info.url;
      if (!imgUrl) continue;
      const license = info.extmetadata?.LicenseShortName?.value ?? 'Wikimedia Commons CC / PD';
      if (/non-free|fair use|copyrighted/i.test(license)) continue;
      const artistRaw = info.extmetadata?.Artist?.value?.replace(/<[^>]+>/g, '').trim() ?? 'Wikimedia Commons';
      return {
        url: imgUrl,
        license,
        attribution: `${p.title ?? 'Image'} (${artistRaw.slice(0, 60)})`,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function sourceVisualForScene(
  projectId: string,
  scene: VideoStoryboardScene,
  assetsDir: string
): Promise<VisualFetchResult> {
  const candidates = [
    await searchPexels(scene.visualQuery),
    await searchPixabay(scene.visualQuery),
    await searchWikimediaCommons(scene.visualQuery),
  ].filter((c): c is NonNullable<typeof c> => c !== null);

  for (const cand of candidates) {
    const filename = `scene-${scene.index}.jpg`;
    const dest = path.join(assetsDir, filename);
    const ok = await downloadToFile(cand.url, dest);
    if (ok) {
      return {
        assetType: 'image',
        assetUrl: `/renders/${projectId}/assets/${filename}`,
        localAssetPath: dest,
        assetSource: cand.license.includes('Pexels')
          ? 'Pexels'
          : cand.license.includes('Pixabay')
            ? 'Pixabay'
            : 'Wikimedia Commons',
        assetLicense: cand.license,
        assetAttribution: cand.attribution,
      };
    }
  }

  return {
    assetType: 'procedural',
    assetUrl: null,
    localAssetPath: null,
    assetSource: 'Remotion Procedural Motion Graphics',
    assetLicense: 'Original Generated Visuals (100% Copyright-Free)',
    assetAttribution: 'Astitva // NOVA Remotion Engine',
  };
}
