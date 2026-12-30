import React, { useEffect, useRef, useState } from 'react';
import type { BrandSettings, PosterDesign, ProductItem, ReelProject } from '../types/studio';
import { PosterCanvas } from './PosterCanvas';
import { ReelMotionPreview } from './ReelMotionPreview';

const DRAWN_AT = 540;

/** A poster drawn at its real size and then made smaller, so its words sit exactly where they do in the finished picture. */
export function PosterThumb({ poster, brand, height = 220 }: { poster: PosterDesign; brand: BrandSettings; height?: number }) {
  const page = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: DRAWN_AT, h: DRAWN_AT });
  useEffect(() => {
    if (!page.current) return;
    const watch = new ResizeObserver(([e]) => setSize({ w: DRAWN_AT, h: e.contentRect.height || DRAWN_AT }));
    watch.observe(page.current);
    return () => watch.disconnect();
  }, []);
  const scale = Math.min(height / size.h, 260 / size.w);
  return (
    <div aria-hidden className="pointer-events-none overflow-hidden rounded-lg shadow-md" style={{ width: size.w * scale, height: size.h * scale }}>
      <div ref={page} style={{ width: DRAWN_AT, transform: `scale(${scale})`, transformOrigin: '0 0' }}><PosterCanvas poster={poster} brandSettings={brand} /></div>
    </div>
  );
}

/** A finished reel shows a moment of the real film. Only an unfinished one shows the drawn preview. */
export function ReelThumb({ reel, brand, products, height = 220 }: { reel: ReelProject; brand: BrandSettings; products: ProductItem[]; height?: number }) {
  const [broken, setBroken] = useState(false);
  if (reel.renderStatus === 'READY' && reel.renderedVideoUrl && !broken) {
    return <img src={`/api/reels/${reel.id}/thumb?v=${encodeURIComponent(reel.updatedAt)}`} alt="" loading="lazy" onError={() => setBroken(true)} className="rounded-lg bg-slate-200 object-cover shadow-md dark:bg-white/10" style={{ height, aspectRatio: '9 / 16' }} />;
  }
  return <div className="pointer-events-none" style={{ width: height * 0.56 }}><ReelMotionPreview reel={reel} brand={brand} products={products} activeSceneIdx={0} isPlaying={false} /></div>;
}
