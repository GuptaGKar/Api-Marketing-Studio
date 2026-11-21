import { getStoredToken } from './api';

export async function downloadReelMp4(
  reelId: string,
  title?: string
): Promise<{ ok: boolean; sizeKb?: number; directUrl: string; error?: string }> {
  const safeSlug = (title || `balaji-reel-${reelId}`)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  const fileName = `${safeSlug || `balaji-reel-${reelId}`}.mp4`;
  const url = `/api/reels/${encodeURIComponent(reelId)}/download`;
  const directUrl = `${window.location.origin}${url}`;

  try {
    const token = getStoredToken();
    const res = await fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });

    if (!res.ok) {
      let msg = `Download failed (HTTP ${res.status})`;
      try {
        const json = (await res.json()) as { error?: string };
        if (json.error) msg = json.error;
      } catch {
        // non-JSON response
      }
      return { ok: false, directUrl, error: msg };
    }

    const arrayBuffer = await res.arrayBuffer();
    if (!arrayBuffer || arrayBuffer.byteLength < 1024) {
      return { ok: false, directUrl, error: 'Downloaded MP4 file was empty.' };
    }

    const blob = new Blob([arrayBuffer], { type: 'video/mp4' });
    const blobUrl = URL.createObjectURL(blob);

    const anchor = document.createElement('a');
    anchor.href = blobUrl;
    anchor.download = fileName;
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    setTimeout(() => {
      URL.revokeObjectURL(blobUrl);
    }, 60_000);

    return {
      ok: true,
      sizeKb: Math.round(arrayBuffer.byteLength / 1024),
      directUrl,
    };
  } catch (err) {
    return {
      ok: false,
      directUrl,
      error: err instanceof Error ? err.message : 'Network error while downloading MP4.',
    };
  }
}
