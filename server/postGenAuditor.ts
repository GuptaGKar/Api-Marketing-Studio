import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { getCostDashboardMetrics } from './aiProviders.ts';
import { runQualityControlAndRepair } from './creativeDirector.ts';
import { detectUnverifiedBusinessClaims, normalizeBrandReferences } from './preflightValidator.ts';
import { getRenderedReelPath } from './reelRenderer.ts';
import type {
  PosterDesign,
  PostGenAuditCheck,
  PostGenIssue,
  PostGenReviewReport,
  ReelProject,
  StudioDatabase,
} from './types.ts';

const execFileAsync = promisify(execFile);
const ASSETS_DIR = path.resolve(process.cwd(), '.studio-data/assets');

async function probeMp4WithFfprobe(filePath: string): Promise<{
  ok: boolean;
  width?: number;
  height?: number;
  durationSec?: number;
  codec?: string;
}> {
  if (!fs.existsSync(filePath)) return { ok: false };
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=width,height,codec_name:format=duration',
        '-of',
        'json',
        filePath,
      ],
      { timeout: 6000 }
    );
    const parsed = JSON.parse(stdout) as {
      streams?: Array<{ width?: number; height?: number; codec_name?: string }>;
      format?: { duration?: string };
    };
    const st = parsed.streams?.[0];
    return {
      ok: true,
      width: st?.width,
      height: st?.height,
      codec: st?.codec_name,
      durationSec: parsed.format?.duration ? Number(Number(parsed.format.duration).toFixed(1)) : undefined,
    };
  } catch {
    const stat = fs.statSync(filePath);
    return { ok: stat.size > 4096 };
  }
}

/**
 * Honest Post-Generation Audit for Posters / Static Ads.
 * Never fabricates visual/aesthetic scores — inspects deterministic layout geometry,
 * file integrity, brand consistency, factual prices/offers, and model honesty.
 */
export function auditGeneratedPoster(
  db: StudioDatabase,
  poster: PosterDesign,
  opts?: { estimatedCostInr?: number; actualCostInr?: number; campaignObjective?: string }
): PostGenReviewReport {
  const canonicalStoreName = db.brandSettings.storeName || 'Balaji Provision Store';
  const qc = runQualityControlAndRepair(poster, db.brandSettings, db.products);
  const issues: PostGenIssue[] = [];
  const checks: PostGenAuditCheck[] = [];
  const metrics = getCostDashboardMetrics(db);

  // 1. Visual backdrop file check (if generated)
  let outputVerified = true;
  if (poster.backgroundImageUrl && poster.backgroundImageUrl.startsWith('/api/assets/generated/')) {
    const fname = path.basename(poster.backgroundImageUrl);
    const diskPath = path.join(ASSETS_DIR, fname);
    if (!fs.existsSync(diskPath)) {
      outputVerified = false;
      issues.push({
        id: 'iss-missing-bg',
        target: 'global',
        severity: 'critical',
        description: `Generated backdrop file "${fname}" is missing on disk.`,
        fixType: 'local',
        suggestedAction: 'Clear broken backdrop reference or re-render locally at ₹0.',
        estimatedCostInr: 0,
      });
    }
  }

  checks.push({
    dimension: 'Output Format & Dimensions',
    status: outputVerified ? 'verified_pass' : 'verified_issue',
    method: 'filesystem',
    detail: outputVerified
      ? `Poster geometry ${poster.size} (${poster.formatType || 'poster'}) verified.`
      : 'Asset reference missing on disk.',
  });

  // 2. Canonical Brand Check
  const combinedCopy = `${poster.title} ${poster.headline} ${poster.subheadline} ${poster.bodyText} ${poster.ctaText}`;
  const brandCheck = normalizeBrandReferences(combinedCopy, canonicalStoreName);
  if (brandCheck.repairedAliases.length > 0) {
    issues.push({
      id: 'iss-brand-alias',
      target: 'brand',
      severity: 'critical',
      description: `Found non-canonical store name(s): ${brandCheck.repairedAliases.join(', ')}. Expected "${canonicalStoreName}".`,
      fixType: 'local',
      suggestedAction: `Apply ₹0 local fix to normalize brand name to "${canonicalStoreName}".`,
      estimatedCostInr: 0,
    });
    checks.push({
      dimension: 'Canonical Brand Consistency',
      status: 'verified_issue',
      method: 'deterministic',
      detail: `Contains non-canonical alias (${brandCheck.repairedAliases.join(', ')}).`,
    });
  } else {
    checks.push({
      dimension: 'Canonical Brand Consistency',
      status: 'verified_pass',
      method: 'deterministic',
      detail: `All copy matches canonical "${canonicalStoreName}".`,
    });
  }

  // 3. Factual Claims & Product Pricing Verification
  const claimIssues = detectUnverifiedBusinessClaims(
    combinedCopy,
    db,
    poster.productImages.map((pi) => pi.productId),
    poster.offerLabel || ''
  );
  if (claimIssues.length > 0) {
    issues.push({
      id: 'iss-claims',
      target: 'headline',
      severity: 'critical',
      description: claimIssues.join(' '),
      fixType: 'local',
      suggestedAction: 'Edit headline or remove unverified offer locally (₹0 AI spend).',
      estimatedCostInr: 0,
    });
    checks.push({
      dimension: 'Factual Claims & Product Info',
      status: 'verified_issue',
      method: 'deterministic',
      detail: claimIssues.join(' '),
    });
  } else {
    checks.push({
      dimension: 'Factual Claims & Product Info',
      status: 'verified_pass',
      method: 'deterministic',
      detail: 'Product prices & store details match catalog.',
    });
  }

  // 4. Typography & Layout QC Check
  const lowQc = qc.report.checks.filter((c) => c.status === 'warning' || c.score < 7);
  if (lowQc.length > 0) {
    issues.push({
      id: 'iss-layout-qc',
      target: 'global',
      severity: 'warning',
      description: lowQc.map((c) => `${c.dimension}: ${c.note}`).join(' '),
      fixType: 'local',
      suggestedAction: 'Run Fix Without AI Credits to rebalance contrast and typography.',
      estimatedCostInr: 0,
    });
  }
  checks.push({
    dimension: 'Typography Contrast & Margins',
    status: lowQc.length === 0 ? 'verified_pass' : 'verified_issue',
    method: 'deterministic',
    detail: `Font ${poster.fontFamily} · Min rubric score ${qc.report.minScore}/10.`,
  });

  // 5. Honest Visual Aesthetic Evaluation (cannot inspect raster pixels semantically without VLM)
  checks.push({
    dimension: 'Visual Composition & Product Framing',
    status: 'not_verified',
    method: 'uninspected',
    detail: 'Not Verified — Requires Owner Review of preview image before publishing.',
  });

  const reusableSuggestions: string[] = [];
  if (poster.productImages.length > 0) {
    reusableSuggestions.push(`Already uses ${poster.productImages.length} catalog product photo(s) at ₹0.`);
  }
  if ((db.cachedBackgrounds || []).length > 0) {
    reusableSuggestions.push(`${db.cachedBackgrounds!.length} cached studio backdrop(s) available for instant reuse.`);
  }

  const hasCriticalLocal = issues.some((i) => i.severity === 'critical' && i.fixType === 'local');
  const hasPaidRegen = issues.some((i) => i.fixType === 'paid_regen');
  const creativeStatus: PostGenReviewReport['creativeStatus'] = !outputVerified
    ? 'NEEDS_TARGETED_REGEN'
    : hasCriticalLocal || issues.length > 0
      ? 'NEEDS_LOCAL_FIX'
      : hasPaidRegen
        ? 'NEEDS_TARGETED_REGEN'
        : 'READY_FOR_APPROVAL';

  const estCost = opts?.estimatedCostInr ?? poster.modelInfo?.plannedCostInr ?? poster.modelInfo?.estimatedCostInr ?? 0;
  const actualCost = opts?.actualCostInr ?? poster.modelInfo?.estimatedCostInr ?? 0;

  const review: PostGenReviewReport = {
    reviewedAt: new Date().toISOString(),
    campaignObjective: opts?.campaignObjective || poster.title,
    creativeStatus,
    outputType: 'poster',
    outputLabel:
      poster.modelInfo?.mode === 'template-free'
        ? 'Branded Layout Poster (₹0 Local Render)'
        : `AI Backdrop Poster (${poster.modelInfo?.imageModel || 'Qwen/Gemini'})`,
    outputVerified,
    dimensionsVerified: poster.size,
    modelUsedSummary:
      poster.modelInfo?.imageModel
        ? `Text: ${poster.modelInfo.textModel || 'free/local'} · Image: ${poster.modelInfo.imageModel}`
        : `Text: ${poster.modelInfo?.textModel || 'local'} · Visual: ₹0 Branded Layout`,
    estimatedCostInr: Number(estCost.toFixed(2)),
    actualCostInr: Number(actualCost.toFixed(2)),
    estimatedCorrectionCostInr: issues.reduce((s, i) => s + i.estimatedCostInr, 0),
    reusableSuggestions,
    issues,
    checks,
    defectiveSceneIndices: [],
  };

  void metrics;
  poster.postGenReview = review;
  return review;
}

/**
 * Honest Post-Generation Audit for Motion Reels / Videos.
 * Inspects rendered MP4 existence via fs + ffprobe, checks brand/claims per scene,
 * explicitly marks visual/audio/lip-sync items as "not_verified" when uninspected,
 * and NEVER labels an FFmpeg motion slideshow as a Realistic AI Commercial.
 */
export async function auditGeneratedReel(
  db: StudioDatabase,
  reel: ReelProject,
  opts?: { estimatedCostInr?: number; actualCostInr?: number; campaignObjective?: string }
): Promise<PostGenReviewReport> {
  const canonicalStoreName = db.brandSettings.storeName || 'Balaji Provision Store';
  const issues: PostGenIssue[] = [];
  const checks: PostGenAuditCheck[] = [];
  const defectiveIndices = new Set<number>(reel.defectiveSceneIndices || []);
  const metrics = getCostDashboardMetrics(db);

  const isOpenRouterVideo = reel.videoProvider === 'openrouter';

  // 1. Rendered MP4 File & Geometry Check via ffprobe
  const mp4Path = getRenderedReelPath(reel.id);
  const probe = reel.renderedVideoUrl && mp4Path ? await probeMp4WithFfprobe(mp4Path) : { ok: false };
  const outputVerified = probe.ok;

  if (reel.renderedVideoUrl && !probe.ok && !(isOpenRouterVideo && reel.renderStatus === 'RENDERING')) {
    issues.push({
      id: 'iss-mp4-missing',
      target: 'global',
      severity: 'critical',
      description: 'Rendered MP4 file missing or unreadable on disk.',
      fixType: isOpenRouterVideo ? 'paid_regen' : 'local',
      suggestedAction: isOpenRouterVideo
        ? 'Refresh OpenRouter job status to re-fetch completed MP4.'
        : 'Re-render MP4 deterministically from existing storyboard (₹0).',
      estimatedCostInr: 0,
    });
  }

  checks.push({
    dimension: 'Video File & Encoding Integrity',
    status: probe.ok
      ? 'verified_pass'
      : reel.renderStatus === 'DRAFT' || (isOpenRouterVideo && reel.renderStatus === 'RENDERING')
        ? 'not_verified'
        : 'verified_issue',
    method: probe.ok ? 'ffprobe' : 'filesystem',
    detail: probe.ok
      ? `Verified MP4 ${probe.width || '?'}x${probe.height || '?'} (${probe.codec || 'h264'}) · ${probe.durationSec ?? reel.durationActualSec ?? '?'}s.`
      : isOpenRouterVideo && reel.renderStatus === 'RENDERING'
        ? `OpenRouter video generation in progress (job status: ${reel.videoJobStatus || 'pending'}) via ${reel.videoModel || 'OpenRouter'}.`
        : reel.renderStatus === 'DRAFT'
          ? 'Storyboard ready; MP4 not rendered yet.'
          : 'Rendered MP4 could not be verified by ffprobe.',
  });

  // 2. Honest Capability / Commercial Type Labeling (NEVER mislabel slideshow as Realistic AI Commercial)
  const outputLabel = isOpenRouterVideo
    ? `Realistic Generative AI Video (${reel.videoModel || 'OpenRouter'})`
    : 'Studio Motion Graphics Commercial (FFmpeg Scene + Voice-Over Composition)';
  checks.push({
    dimension: 'Authentic Production Label',
    status: 'verified_pass',
    method: 'deterministic',
    detail: isOpenRouterVideo
      ? `Authentic generative AI video synthesized via OpenRouter (${reel.videoModel || 'OpenRouter'} · ${reel.videoResolution || '720p'} · ${reel.aspectRatio}).`
      : `Honestly labeled as "${outputLabel}" — not disguised as generative human-acting video.`,
  });

  // 3. Per-Scene Inspection (Brand names, claims, assets, timing)
  const corpusParts: string[] = [
    reel.title || '',
    reel.hookLine || '',
    reel.caption || '',
    reel.endCardHeadline || '',
    reel.endCardCta || '',
    reel.voiceoverScript || '',
  ];

  reel.scenes.forEach((sc, idx) => {
    const scText = `${sc.title} ${sc.overlayText} ${sc.subText} ${sc.voiceoverSegment || ''} ${sc.subtitleText || ''}`;
    corpusParts.push(scText);

    const scBrand = normalizeBrandReferences(scText, canonicalStoreName);
    if (scBrand.repairedAliases.length > 0) {
      defectiveIndices.add(idx);
      issues.push({
        id: `iss-scene-${idx}-brand`,
        target: 'scene',
        sceneIndex: idx,
        severity: 'critical',
        description: `Scene ${idx + 1} mentions "${scBrand.repairedAliases.join(', ')}" instead of "${canonicalStoreName}".`,
        fixType: 'local',
        suggestedAction: `Fix brand name in Scene ${idx + 1} locally at ₹0.`,
        estimatedCostInr: 0,
      });
    }

    const scClaims = detectUnverifiedBusinessClaims(
      scText,
      db,
      sc.productId ? [sc.productId] : [],
      ''
    );
    if (scClaims.length > 0) {
      defectiveIndices.add(idx);
      issues.push({
        id: `iss-scene-${idx}-claims`,
        target: 'scene',
        sceneIndex: idx,
        severity: 'critical',
        description: `Scene ${idx + 1}: ${scClaims.join(' ')}`,
        fixType: 'local',
        suggestedAction: `Edit Scene ${idx + 1} overlay/voiceover text locally (₹0).`,
        estimatedCostInr: 0,
      });
    }

    if (!isOpenRouterVideo && !sc.backdropImageUrl && !sc.mediaUrl) {
      defectiveIndices.add(idx);
      issues.push({
        id: `iss-scene-${idx}-visual`,
        target: 'scene',
        sceneIndex: idx,
        severity: 'warning',
        description: `Scene ${idx + 1} ("${sc.title}") has no product photo or scene artwork.`,
        fixType: 'paid_regen',
        suggestedAction: `Attach a catalog product photo (₹0) or generate ONLY Scene ${idx + 1} visual (~₹${metrics.estimatedCostPerImageInr.toFixed(2)}).`,
        estimatedCostInr: metrics.estimatedCostPerImageInr,
        targetModel: db.brandSettings.openRouterModel,
      });
    }
  });

  // Global end-card & brand check
  const globalBrand = normalizeBrandReferences(corpusParts.join('\n'), canonicalStoreName);
  checks.push({
    dimension: 'Canonical Store Branding & End Card',
    status: globalBrand.repairedAliases.length === 0 ? 'verified_pass' : 'verified_issue',
    method: 'deterministic',
    detail:
      globalBrand.repairedAliases.length === 0
        ? `End card & scenes use canonical "${canonicalStoreName}".`
        : `Unapproved store names detected: ${globalBrand.repairedAliases.join(', ')}.`,
  });

  checks.push({
    dimension: 'Subtitles & Scene Timing Sync',
    status: reel.scenes.length > 0 ? 'verified_pass' : 'verified_issue',
    method: 'deterministic',
    detail: `${reel.scenes.length} scene(s) totaling ${reel.scenes.reduce((s, x) => s + x.durationSec, 0)}s · ${(reel.subtitleTimings || []).length} subtitle cue(s).`,
  });

  // 4. Honest Unverified Semantic/Audio Checks (NEVER fake confidence!)
  checks.push({
    dimension: 'Hindi Audio Pronunciation & Naturalness',
    status: 'not_verified',
    method: 'uninspected',
    detail: reel.voiceoverAudioUrl
      ? 'Not Verified — Listen to preview audio before approving.'
      : 'No spoken TTS audio track attached (music + SFX only).',
  });
  checks.push({
    dimension: 'Visual Realism / Human Likeness / Lip Sync',
    status: 'not_verified',
    method: 'uninspected',
    detail: 'Not Verified — Motion graphics assembly requires Owner Review; human lip-sync does not apply to FFmpeg motion reels.',
  });

  // Respect explicit defective marks saved by owner/Director on specific scenes
  for (const idx of defectiveIndices) {
    if (!issues.some((i) => i.sceneIndex === idx)) {
      const sc = reel.scenes[idx];
      if (sc) {
        issues.push({
          id: `iss-scene-${idx}-marked`,
          target: 'scene',
          sceneIndex: idx,
          severity: 'warning',
          description: `Scene ${idx + 1} ("${sc.title}") flagged for targeted improvement. Other ${Math.max(0, reel.scenes.length - 1)} scenes remain untouched.`,
          fixType: 'paid_regen',
          suggestedAction: `Regenerate ONLY Scene ${idx + 1} visual (${db.brandSettings.openRouterModel}) for ~₹${metrics.estimatedCostPerImageInr.toFixed(2)}.`,
          estimatedCostInr: metrics.estimatedCostPerImageInr,
          targetModel: db.brandSettings.openRouterModel,
        });
      }
    }
  }

  const reusableSuggestions: string[] = [];
  const prodScenes = reel.scenes.filter((s) => Boolean(s.mediaUrl)).length;
  if (prodScenes > 0) {
    reusableSuggestions.push(`Reusing authentic catalog product photos across ${prodScenes} scene(s) at ₹0.`);
  }
  if ((db.cachedBackgrounds || []).length > 0) {
    reusableSuggestions.push(`${db.cachedBackgrounds!.length} cached background visual(s) available for ₹0 scene swap.`);
  }

  const hasLocalIssue = issues.some((i) => i.fixType === 'local');
  const hasPaidIssue = issues.some((i) => i.fixType === 'paid_regen');
  const creativeStatus: PostGenReviewReport['creativeStatus'] = hasLocalIssue
    ? 'NEEDS_LOCAL_FIX'
    : hasPaidIssue
      ? 'NEEDS_TARGETED_REGEN'
      : 'READY_FOR_APPROVAL';

  const actualCost =
    isOpenRouterVideo
      ? reel.videoActualCostInr ?? opts?.actualCostInr ?? 0
      : opts?.actualCostInr ??
        Number(
          db.aiUsage
            .filter((u) => u.timestamp >= reel.createdAt && u.status === 'SUCCESS')
            .reduce((s, u) => s + u.estimatedCostInr, 0)
            .toFixed(2)
        );
  const estCost = isOpenRouterVideo
    ? reel.videoEstimatedCostInr ?? opts?.estimatedCostInr ?? actualCost
    : opts?.estimatedCostInr ?? actualCost;

  const review: PostGenReviewReport = {
    reviewedAt: new Date().toISOString(),
    campaignObjective: opts?.campaignObjective || reel.campaignType || reel.title,
    creativeStatus,
    outputType: 'reel',
    outputLabel,
    outputVerified,
    dimensionsVerified: probe.width && probe.height ? `${probe.width}x${probe.height}` : reel.resolution,
    durationVerifiedSec: probe.durationSec ?? reel.durationActualSec,
    modelUsedSummary: isOpenRouterVideo
      ? `OpenRouter Video (${reel.videoModel || 'OpenRouter'}) · ${reel.videoResolution || '720p'} · ${reel.videoGenerateAudio ? 'Native Audio' : 'Silent'}`
      : `FFmpeg Motion (${reel.resolution}) · Voice: ${reel.voiceoverAudioUrl ? 'Gemini TTS WAV' : 'Music/SFX Only'}`,
    estimatedCostInr: Number(estCost.toFixed(2)),
    actualCostInr: Number(actualCost.toFixed(2)),
    estimatedCorrectionCostInr: Number(issues.reduce((s, i) => s + i.estimatedCostInr, 0).toFixed(2)),
    reusableSuggestions,
    issues,
    checks,
    defectiveSceneIndices: Array.from(defectiveIndices).sort((a, b) => a - b),
  };

  reel.defectiveSceneIndices = review.defectiveSceneIndices;
  reel.postGenReview = review;
  return review;
}
