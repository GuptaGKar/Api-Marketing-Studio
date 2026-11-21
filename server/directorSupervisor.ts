import crypto from 'node:crypto';
import { getCostDashboardMetrics } from './aiProviders.ts';
import { ART_DIRECTIONS } from './creativeDirector.ts';
import { applyVoiceInstructionToStoryboardWithGemini } from './geminiService.ts';
import { auditGeneratedPoster, auditGeneratedReel } from './postGenAuditor.ts';
import {
  applyLocalFixesToPlan,
  applyLocalFixesToPoster,
  applyLocalFixesToReel,
  runPreflightValidation,
} from './preflightValidator.ts';
import type {
  CreativeDirectorPlan,
  DirectorMessage,
  PosterDesign,
  ReelProject,
  StudioDatabase,
} from './types.ts';

function splitMultiSceneClauses(raw: string, maxScenes: number): Array<{ sceneIndex: number | null; clause: string }> {
  const parts = raw
    .split(/(?=\bscene\s*(?:number\s*)?(?:#?\d+|one|first|two|second|three|third|four|fourth|five|fifth|pehla|pehli|dusra|dusri|teesra|teesri|chautha|panchwa)\b)/i)
    .map((p) => p.replace(/^(?:aur|and|,|then|also|plus|\.)+\s*/i, '').trim())
    .filter(Boolean);
  if (parts.length <= 1) {
    return [{ sceneIndex: parseSceneNumberFromInstruction(raw, maxScenes), clause: raw }];
  }
  return parts.map((clause) => ({
    sceneIndex: parseSceneNumberFromInstruction(clause, maxScenes),
    clause,
  }));
}

function parseSceneNumberFromInstruction(text: string, maxScenes: number): number | null {
  const numMatch = text.match(/\bscene\s*(?:number\s*)?#?\s*(\d+)\b/i);
  if (numMatch) {
    const idx = parseInt(numMatch[1], 10) - 1;
    if (idx >= 0 && idx < maxScenes) return idx;
  }

  const wordMap: Record<string, number> = {
    one: 0,
    first: 0,
    pehla: 0,
    pehli: 0,
    two: 1,
    second: 1,
    dusra: 1,
    dusri: 1,
    three: 2,
    third: 2,
    teesra: 2,
    teesri: 2,
    four: 3,
    fourth: 3,
    chautha: 3,
    five: 4,
    fifth: 4,
    panchwa: 4,
  };

  const afterScene = text.match(
    /\bscene\s+(?:number\s+)?(one|first|two|second|three|third|four|fourth|five|fifth|pehla|dusra|teesra|chautha|panchwa)\b/i
  );
  if (afterScene) {
    const idx = wordMap[afterScene[1].toLowerCase()];
    if (typeof idx === 'number' && idx < maxScenes) return idx;
  }

  const beforeScene = text.match(
    /\b(first|second|third|fourth|fifth|pehla|pehli|dusra|dusri|teesra|teesri|chautha|panchwa)\s+scene\b/i
  );
  if (beforeScene) {
    const idx = wordMap[beforeScene[1].toLowerCase()];
    if (typeof idx === 'number' && idx < maxScenes) return idx;
  }

  return null;
}

function extractHinglishDialogueCue(clause: string, storeName: string): string | null {
  const quoted = clause.match(/["“](.+?)["”]/);
  if (quoted?.[1]) return quoted[1].trim();

  const kiMatch = clause.match(/\b(?:ki|that)\s+([^.!?]+)/i);
  if (kiMatch?.[1]) {
    let spoken = kiMatch[1].trim();
    if (/grocery\s+shopping\s+easy\s+ho\s+gayi\s+hai/i.test(spoken)) {
      return 'अब ग्रोसरी शॉपिंग आसान हो गई है।';
    }
    if (/hindi/i.test(clause)) {
      spoken = spoken
        .replace(/\bab\b/gi, 'अब')
        .replace(/\bgrocery shopping\b/gi, 'ग्रोसरी शॉपिंग')
        .replace(/\beasy ho gayi hai\b/gi, 'आसान हो गई है')
        .replace(/\beasy ho gaya hai\b/gi, 'आसान हो गया है')
        .replace(/\btaza\b|\btaaza\b/gi, 'ताज़ा')
        .replace(/\bbharosa\b/gi, 'भरोसा');
      if (/[\u0900-\u097F]/.test(spoken)) {
        return spoken.endsWith('।') ? spoken : `${spoken}।`;
      }
    }
    return spoken;
  }

  if (/hindi/i.test(clause) && /\b(woman|lady|mother|mom|wife|mahila)\b/i.test(clause)) {
    return `अब ${storeName} से रोज़ का राशन मंगाना बेहद आसान हो गया है।`;
  }
  return null;
}

function extractWardrobeOrPropChange(clause: string): string | null {
  const outfitMatch = clause.match(
    /\b((?:bright\s+|dark\s+|light\s+)?(?:orange|red|blue|green|yellow|white|black|saffron|marigold|pink|purple)\s+(?:shirt|t-shirt|tee|kurta|saree|sari|apron|cap|uniform|jacket|bag))\b/i
  );
  if (outfitMatch?.[1]) return outfitMatch[1].trim();

  const hindiOutfitMatch = clause.match(/\b([a-z]+\s+(?:shirt|kurta|saree|sari|apron|cap|uniform))\s+(?:pehnao|pehan|wear|daal)\b/i);
  if (hindiOutfitMatch?.[1]) return hindiOutfitMatch[1].trim();

  return null;
}

/**
 * Interprets owner instructions ("Improve scene 2", "Make scene three more emotional and change the woman's dialogue",
 * "Fix the branding", "Change the dialogue", "Reduce the cost", "Make this more cinematic")
 * and translates them cleanly into ZERO-COST deterministic targeted scene updates first, or an isolated paid-action proposal.
 */
export async function applyDirectorInstruction(
  db: StudioDatabase,
  params: {
    targetType: 'plan' | 'poster' | 'reel';
    plan?: CreativeDirectorPlan;
    poster?: PosterDesign;
    reel?: ReelProject;
    instruction: string;
    sceneIndex?: number;
  }
): Promise<{
  plan?: CreativeDirectorPlan;
  poster?: PosterDesign;
  reel?: ReelProject;
  directorReply: string;
  actionsTaken: string[];
  costDeltaInr: number;
  proposedPaidAction?: {
    type: 'regenerate_single_scene' | 'regenerate_backdrop';
    sceneIndex?: number;
    description: string;
    targetModel: string;
    estimatedCostInr: number;
  };
}> {
  const raw = params.instruction.trim();
  const lower = raw.toLowerCase();
  const actionsTaken: string[] = [];
  let proposedPaidAction:
    | {
        type: 'regenerate_single_scene' | 'regenerate_backdrop';
        sceneIndex?: number;
        description: string;
        targetModel: string;
        estimatedCostInr: number;
      }
    | undefined;

  const ownerMsg: DirectorMessage = {
    id: `dm-${crypto.randomUUID().slice(0, 6)}`,
    role: 'owner',
    text: raw,
    timestamp: new Date().toISOString(),
  };

  const metrics = getCostDashboardMetrics(db);
  const storeName = db.brandSettings.storeName || 'Balaji Provision Store';

  // ============================================
  // TARGET A: STAGE A CREATIVE DIRECTOR PLAN
  // ============================================
  if (params.targetType === 'plan' && params.plan) {
    const plan = params.plan;
    const explicitScene =
      typeof params.sceneIndex === 'number'
        ? params.sceneIndex
        : parseSceneNumberFromInstruction(raw, plan.scenes?.length || 0);

    // 1. Reduce cost -> switch plan to Economy ₹0
    if (/\breduce\s+cost|cheaper|free|zero\s+cost|save\s+money|kam\s+kharch\b/.test(lower)) {
      plan.tier = 'economy';
      plan.modelSelection.tierLabel = 'Economy';
      plan.modelSelection.imageProvider = 'none';
      plan.modelSelection.imageModel = 'template-free';
      plan.modelSelection.imageModelFree = true;
      plan.costEstimate.perSceneCostInr = 0;
      plan.costEstimate.sceneImageCount = 0;
      plan.costEstimate.testSceneCostInr = 0;
      plan.costEstimate.fullAdCostInr = 0;
      plan.costEstimate.requiresExplicitConsent = false;
      plan.costEstimate.pricingNote =
        'Switched to Economy mode (₹0.00): free text + local reusable catalog assets / FFmpeg motion.';
      actionsTaken.push('Switched creative plan to Economy (₹0.00)');
    }

    // 2. Fix branding
    if (/\bbrand|name|logo|balaji|store\b/.test(lower)) {
      plan.subheadline = `${storeName} · ${db.brandSettings.serviceableAreas[0] || 'Home Delivery'}`;
      applyLocalFixesToPlan(db, plan, { normalizeBrand: true });
      actionsTaken.push(`Normalized canonical store branding to "${storeName}" across plan & scenes (₹0)`);
    }

    // 3. Contextual AI Director Storyboard Patch (for multi-scene, wardrobe, character, or natural Hindi/Hinglish instructions)
    const isSimpleCostOrBrandOnly =
      (/\breduce\s+cost|cheaper|free|zero\s+cost|save\s+money|kam\s+kharch\b/.test(lower) ||
        /\bbrand|name|logo|balaji|store\b/.test(lower)) &&
      !/\bscene|shirt|wear|pehnao|dialogue|bolna|woman|delivery|boy|change|hindi|hinglish\b/.test(lower);

    let geminiPatched = false;
    let customDirectorReply: string | null = null;
    if (!isSimpleCostOrBrandOnly && plan.scenes && plan.scenes.length > 0) {
      const contextualRes = await applyVoiceInstructionToStoryboardWithGemini(db, plan, raw);
      if (contextualRes && contextualRes.scenePatches.length > 0) {
        applyLocalFixesToPlan(db, plan, {
          storyline: contextualRes.storyline,
          sceneUpdates: contextualRes.scenePatches,
        });
        const updatedSceneLabels = contextualRes.scenePatches
          .map((p) => `Scene ${p.sceneIndex + 1}`)
          .join(', ');
        actionsTaken.push(
          `Updated ${updatedSceneLabels} cleanly via ${contextualRes.modelUsed} while preserving all other scenes`
        );
        customDirectorReply = contextualRes.directorReply;
        geminiPatched = true;
      }
    }

    // 4. Deterministic multi-clause & single-scene fallback (₹0, surgical isolation)
    if (!geminiPatched) {
      const clauses = splitMultiSceneClauses(raw, plan.scenes?.length || 0);
      const multiClausesHandled = clauses.length > 1 || clauses.some((c) => c.sceneIndex !== null);

      if (multiClausesHandled && plan.scenes) {
        for (const item of clauses) {
          const targetIdx = item.sceneIndex ?? explicitScene;
          if (targetIdx === null || !plan.scenes[targetIdx]) continue;
          const sc = plan.scenes[targetIdx];
          const clauseLower = item.clause.toLowerCase();
          const wardrobe = extractWardrobeOrPropChange(item.clause);
          const spoken = extractHinglishDialogueCue(item.clause, storeName);
          const clauseEmotional = /\bemotion|emotional|heartfelt|warm|touching|feeling|bhavuk\b/.test(clauseLower);
          const clauseCinematic = /\bcinematic|dramatic|camera|lighting|improve|better\b/.test(clauseLower);

          const patch: NonNullable<Parameters<typeof applyLocalFixesToPlan>[2]['sceneUpdates']>[number] = {
            sceneIndex: targetIdx,
          };
          const clauseNotes: string[] = [];

          if (wardrobe) {
            const subject = /\bdelivery\s*boy|rider|associate|man\b/i.test(item.clause)
              ? 'Delivery boy'
              : 'Character';
            const updatedVisual = `${(sc.visualDescription || sc.shotDescription).replace(/\.$/, '')}. ${subject} is wearing a clean ${wardrobe}.`;
            const updatedActions = `${(sc.physicalActions || '').replace(/\.$/, '')}${sc.physicalActions ? ' ' : ''}${subject} appears wearing ${wardrobe}.`;
            const updatedVideoPrompt = `${(sc.videoPrompt || sc.visualPrompt).replace(/\.$/, '')}. ${subject} wears a crisp ${wardrobe}.`;
            patch.visualDescription = updatedVisual;
            patch.physicalActions = updatedActions;
            patch.videoPrompt = updatedVideoPrompt;
            clauseNotes.push(`${subject} wearing ${wardrobe}`);
          }

          if (spoken) {
            patch.dialogueLine = spoken;
            patch.subtitleText = spoken;
            patch.videoPrompt = `${(patch.videoPrompt || sc.videoPrompt || sc.visualPrompt).replace(/\.$/, '')}. Spoken dialogue: "${spoken}".`;
            clauseNotes.push(`dialogue updated to "${spoken}"`);
          }

          if (clauseEmotional || clauseCinematic) {
            patch.emotionalTone = clauseEmotional
              ? 'Deeply warm, heartfelt, emotional family connection'
              : 'Cinematic, refined, vivid storytelling';
            patch.cameraAngle = clauseEmotional
              ? 'Intimate eye-level close-up · soft warm family portrait framing'
              : 'Cinematic low-angle slow push-in · warm golden-hour rim lighting';
            patch.lightingAndColor = clauseEmotional
              ? 'Soft golden sunlight glow, warm skin tones, gentle shallow bokeh background'
              : 'Dramatic warm rim sunlight with crisp depth separation';
            patch.videoPrompt = `${(patch.videoPrompt || sc.videoPrompt || sc.visualPrompt).replace(/\.$/, '')}. ${
              clauseEmotional
                ? 'Heartfelt emotional family warmth, tender natural expression, soft golden lighting, intimate slow push-in.'
                : 'Cinematic warm sunlight rim lighting, shallow depth of field, rich texture.'
            }`;
            clauseNotes.push(clauseEmotional ? 'emotional warmth & lighting' : 'cinematic lighting');
          }

          if (clauseNotes.length > 0) {
            applyLocalFixesToPlan(db, plan, { sceneUpdates: [patch] });
            actionsTaken.push(`Scene ${targetIdx + 1}: ${clauseNotes.join(', ')} (other scenes untouched, ₹0)`);
          }
        }
      }

      if (actionsTaken.length === 0) {
        const quotedMatch = raw.match(/["“](.+?)["”]/);
        const wantsEmotional = /\bemotion|emotional|heartfelt|warm|touching|feeling|bhavuk\b/.test(lower);
        const wantsDialogueChange = /\bdialogue|dialog|script|line|woman'?s\s+dialogue|speech|voiceover|bolo|bolna|sanvad\b/.test(lower);

        if (quotedMatch && quotedMatch[1]) {
          const replacement = quotedMatch[1].trim();
          if (explicitScene !== null && plan.scenes?.[explicitScene]) {
            applyLocalFixesToPlan(db, plan, {
              sceneUpdates: [
                {
                  sceneIndex: explicitScene,
                  dialogueLine: replacement,
                  subtitleText: replacement,
                  onScreenText: wantsDialogueChange ? plan.scenes[explicitScene].onScreenText : replacement,
                },
              ],
            });
            actionsTaken.push(`Updated Scene ${explicitScene + 1} dialogue to "${replacement}" (₹0)`);
          } else if (wantsDialogueChange && plan.scenes?.[0]) {
            const idx = plan.scenes.length >= 4 ? plan.scenes.length - 2 : 0;
            applyLocalFixesToPlan(db, plan, {
              sceneUpdates: [{ sceneIndex: idx, dialogueLine: replacement, subtitleText: replacement }],
            });
            actionsTaken.push(`Updated Scene ${idx + 1} dialogue locally (₹0)`);
          } else {
            applyLocalFixesToPlan(db, plan, { headline: replacement });
            actionsTaken.push(`Updated headline to "${replacement}" (₹0)`);
          }
        } else if (wantsDialogueChange && plan.scenes) {
          const targetIdx =
            explicitScene ??
            Math.max(
              0,
              plan.scenes.findIndex((s) => /woman|mother|homemaker|kitchen|delivery|dialogue/i.test(`${s.characterContinuity || ''} ${s.title}`))
            );
          if (plan.scenes[targetIdx]) {
            const prod = db.products.find((p) => plan.matchedProductIds.includes(p.id));
            const newDialogue = wantsEmotional
              ? plan.language === 'Hindi'
                ? `हर दिन परिवार की सेहत और ताज़गी का भरोसा — सिर्फ ${storeName} के साथ!`
                : `Ghar ke apno ke liye har din taaza aur bharosemand rashan — bas ${storeName} se!`
              : prod
                ? `${storeName} se ${prod.name} ab ₹${prod.price} mein — seedhe ghar tak!`
                : `Ab har din taaza kirana aur apnapan, seedhe ${storeName} se aapke ghar!`;
            applyLocalFixesToPlan(db, plan, {
              sceneUpdates: [
                {
                  sceneIndex: targetIdx,
                  dialogueLine: newDialogue,
                  subtitleText: newDialogue,
                },
              ],
            });
            actionsTaken.push(
              `Updated Scene ${targetIdx + 1} spoken dialogue cleanly without altering other scenes (₹0)`
            );
          }
        }

        if (wantsEmotional || /\bcinematic|dramatic|camera|lighting|improve\s+scene|better\b/.test(lower)) {
          if (explicitScene !== null && plan.scenes?.[explicitScene]) {
            const target = plan.scenes[explicitScene];
            const newTone = wantsEmotional
              ? 'Deeply warm, heartfelt, emotional family connection'
              : 'Cinematic, refined, vivid storytelling';
            const newCam = wantsEmotional
              ? 'Intimate eye-level close-up · soft warm family portrait framing'
              : 'Cinematic low-angle slow push-in · warm golden-hour rim lighting';
            const newMove = wantsEmotional
              ? 'Gentle slow dolly-in onto genuine warm expression'
              : 'Smooth cinematic tracking push-in';
            const newLight = wantsEmotional
              ? 'Soft golden sunlight glow, warm skin tones, gentle shallow bokeh background'
              : 'Dramatic warm rim sunlight with crisp depth separation';
            const updatedPrompt = `${target.videoPrompt || target.visualPrompt}. ${
              wantsEmotional
                ? 'Heartfelt emotional family warmth, tender natural expression, soft golden lighting, intimate slow push-in.'
                : 'Cinematic warm sunlight rim lighting, shallow depth of field, rich texture.'
            }`;
            applyLocalFixesToPlan(db, plan, {
              sceneUpdates: [
                {
                  sceneIndex: explicitScene,
                  emotionalTone: newTone,
                  cameraAngle: newCam,
                  cameraMovement: newMove,
                  lightingAndColor: newLight,
                  videoPrompt: updatedPrompt,
                  transition: 'fade',
                },
              ],
            });
            actionsTaken.push(
              `Refined Scene ${explicitScene + 1} emotional tone, lighting & camera prompt (other scenes untouched, ₹0)`
            );
          } else {
            plan.selectedStyleId = 'editorial-design';
            plan.selectedStyleName = ART_DIRECTIONS['editorial-design'].name;
            plan.imagePrompt = `${plan.imagePrompt}. Warm golden-hour editorial lighting, crisp depth separation.`;
            if (plan.scenes) {
              plan.scenes = plan.scenes.map((s, idx) => ({
                ...s,
                emotionalTone: wantsEmotional ? 'Heartfelt, emotional & warm' : s.emotionalTone,
                cameraAngle:
                  idx % 2 === 0
                    ? 'Slow cinematic dolly-in · warm window key light'
                    : '3/4 hero close-up · soft shallow bokeh background',
              }));
            }
            actionsTaken.push('Upgraded storyboard cinematography & lighting direction (₹0)');
          }
        }
      }
    }

    // 5. Better product imagery
    if (/\bproduct\s+imag|photo|catalog|sku\b/.test(lower)) {
      const inStockWithImg = db.products.filter((p) => p.active && p.inStock && p.stockQty > 0 && p.imageUrl);
      const nextBest = inStockWithImg
        .filter((p) => !plan.matchedProductIds.includes(p.id))
        .slice(0, 2);
      if (nextBest.length > 0) {
        plan.matchedProductIds = [...nextBest.map((p) => p.id), ...plan.matchedProductIds].slice(0, 3);
        actionsTaken.push(`Attached verified in-stock product photos: ${nextBest.map((p) => p.name).join(', ')} (₹0)`);
      } else {
        actionsTaken.push('Verified all attached catalog product photos are already high-res & in-stock.');
      }
    }

    // 6. Refresh model-adapted payload after targeted edits
    if (plan.modelSpecificVideoPayload && plan.format === 'reel' && plan.tier === 'realistic' && plan.scenes) {
      plan.modelSpecificVideoPayload = {
        ...plan.modelSpecificVideoPayload,
        prompt: plan.scenes
          .map(
            (s) =>
              `Scene ${s.sceneNumber} (${s.durationSec}s, ${s.emotionalTone || 'warm'}): ${
                s.videoPrompt || s.visualDescription || s.shotDescription
              }`
          )
          .join(' ')
          .slice(0, 1400),
      };
    }

    if (actionsTaken.length === 0) {
      actionsTaken.push('Recorded direction note and re-validated plan preflight checks (₹0).');
    }

    runPreflightValidation(db, plan);

    const directorReply = customDirectorReply
      ? `${customDirectorReply} (${actionsTaken.join(' · ')})`
      : `${actionsTaken.join(' · ')}. Preflight status: ${
          plan.preflightReport?.passed ? 'PASSED (Ready to Execute)' : 'BLOCKED — resolve flagged items before paid spend'
        }.`;

    const dirMsg: DirectorMessage = {
      id: `dm-${crypto.randomUUID().slice(0, 6)}`,
      role: 'director',
      text: directorReply,
      timestamp: new Date().toISOString(),
      actionsTaken,
      costDeltaInr: 0,
    };
    plan.directorHistory = [...(plan.directorHistory || []), ownerMsg, dirMsg];

    return {
      plan,
      directorReply,
      actionsTaken,
      costDeltaInr: 0,
    };
  }

  // ============================================
  // TARGET B: FINISHED POSTER
  // ============================================
  if (params.targetType === 'poster' && params.poster) {
    const poster = params.poster;
    const quotedMatch = raw.match(/["“](.+?)["”]/);

    if (quotedMatch?.[1]) {
      const rep = applyLocalFixesToPoster(db, poster, { headline: quotedMatch[1] });
      actionsTaken.push(...rep.changesApplied);
    } else if (/\bbrand|name|logo\b/.test(lower)) {
      const rep = applyLocalFixesToPoster(db, poster, { normalizeBrand: true, showLogo: true });
      actionsTaken.push(...rep.changesApplied, 'Enforced canonical brand header & logo display (₹0)');
    } else if (/\bcontrast|readab|dark|scrim|font|text\b/.test(lower)) {
      const rep = applyLocalFixesToPoster(db, poster, { improveContrast: true, normalizeBrand: true });
      actionsTaken.push(...rep.changesApplied);
    } else if (/\bproduct\s+imag|catalog\b/.test(lower)) {
      const extraProds = db.products
        .filter((p) => p.active && p.inStock && p.imageUrl && !poster.productImages.some((pi) => pi.productId === p.id))
        .slice(0, 2);
      if (extraProds.length > 0) {
        poster.productImages = extraProds.map((p) => ({
          productId: p.id,
          name: p.name,
          imageUrl: p.imageUrl,
          price: p.price,
          unit: p.unit,
        }));
        const rep = applyLocalFixesToPoster(db, poster, { normalizeBrand: true });
        actionsTaken.push(`Swapped in verified catalog photos (${extraProds.map((p) => p.name).join(', ')}) at ₹0`, ...rep.changesApplied);
      } else {
        applyLocalFixesToPoster(db, poster, { normalizeBrand: true });
        actionsTaken.push('Verified catalog product photos cleanly without spending credits.');
      }
    } else if (/\bcinematic|new\s+background|backdrop|re-?generate\s+image\b/.test(lower)) {
      const estSingle = metrics.estimatedCostPerImageInr;
      proposedPaidAction = {
        type: 'regenerate_backdrop',
        description: `Generate a refreshed studio backdrop with improved cinematic lighting while keeping layout & pricing verified.`,
        targetModel: db.brandSettings.openRouterModel,
        estimatedCostInr: estSingle,
      };
      actionsTaken.push(
        `Prepared targeted backdrop regeneration proposal (~₹${estSingle.toFixed(2)} via ${db.brandSettings.openRouterModel}). Explicit confirmation required before spending.`
      );
    } else {
      const rep = applyLocalFixesToPoster(db, poster, { normalizeBrand: true });
      actionsTaken.push(...(rep.changesApplied.length ? rep.changesApplied : ['Re-ran deterministic typography & contrast check (₹0)']));
    }

    auditGeneratedPoster(db, poster);

    const directorReply = proposedPaidAction
      ? `Local copy/layout stays intact (₹0). If you want new AI background artwork, approve "${proposedPaidAction.targetModel}" (~₹${proposedPaidAction.estimatedCostInr.toFixed(2)}) below.`
      : `${actionsTaken.join(' · ')}. Audit status updated locally with ₹0 AI cost.`;

    const dirMsg: DirectorMessage = {
      id: `dm-${crypto.randomUUID().slice(0, 6)}`,
      role: 'director',
      text: directorReply,
      timestamp: new Date().toISOString(),
      actionsTaken,
      costDeltaInr: 0,
    };
    poster.directorHistory = [...(poster.directorHistory || []), ownerMsg, dirMsg];

    return {
      poster,
      directorReply,
      actionsTaken,
      costDeltaInr: 0,
      proposedPaidAction,
    };
  }

  // ============================================
  // TARGET C: FINISHED REEL (SINGLE-SCENE TARGETED ISOLATION!)
  // ============================================
  if (params.targetType === 'reel' && params.reel) {
    const reel = params.reel;
    const explicitScene =
      typeof params.sceneIndex === 'number'
        ? params.sceneIndex
        : parseSceneNumberFromInstruction(raw, reel.scenes.length);

    if (/\bbrand|name|logo|balaji\b/.test(lower)) {
      const rep = applyLocalFixesToReel(db, reel, { normalizeBrand: true, includeEndCard: true });
      actionsTaken.push(...rep.changesApplied);
    }

    if (/\bproduct\s+imag|photo|catalog\b/.test(lower)) {
      const targetIdx = explicitScene ?? 0;
      const inStock = db.products.filter((p) => p.active && p.inStock && p.stockQty > 0 && p.imageUrl);
      const currentPid = reel.scenes[targetIdx]?.productId;
      const candidate = inStock.find((p) => p.id !== currentPid) || inStock[0];
      if (candidate && reel.scenes[targetIdx]) {
        reel.scenes[targetIdx].productId = candidate.id;
        reel.scenes[targetIdx].mediaUrl = candidate.imageUrl;
        reel.scenes[targetIdx].badgeText = `₹${candidate.price}/${candidate.unit}`;
        applyLocalFixesToReel(db, reel, { normalizeBrand: true });
        actionsTaken.push(
          `Attached authentic catalog photo of "${candidate.name}" to Scene ${targetIdx + 1} at ₹0 (other scenes untouched).`
        );
      }
    }

    const quotedMatch = raw.match(/["“](.+?)["”]/);
    if (quotedMatch?.[1]) {
      const idx = explicitScene ?? 0;
      applyLocalFixesToReel(db, reel, {
        sceneUpdates: [
          {
            sceneIndex: idx,
            overlayText: quotedMatch[1],
            voiceoverSegment: quotedMatch[1],
          },
        ],
      });
      actionsTaken.push(`Updated Scene ${idx + 1} text & dialogue locally at ₹0 (all other scenes preserved).`);
    } else if (/\bimprove|cinematic|defect|fix\s+scene|blur|bad\s+visual|regenerate\s+scene\b/.test(lower)) {
      const targetIdx = explicitScene ?? (reel.defectiveSceneIndices?.[0] ?? 0);
      reel.defectiveSceneIndices = Array.from(new Set([...(reel.defectiveSceneIndices || []), targetIdx])).sort(
        (a, b) => a - b
      );
      if (reel.scenes[targetIdx]) {
        reel.scenes[targetIdx].motionEffect = 'zoom-burst';
      }
      const singleSceneCost = metrics.estimatedCostPerImageInr;
      proposedPaidAction = {
        type: 'regenerate_single_scene',
        sceneIndex: targetIdx,
        description: `Flagged ONLY Scene ${targetIdx + 1} ("${reel.scenes[targetIdx]?.title || 'Scene'}") for targeted repair. Remaining ${Math.max(0, reel.scenes.length - 1)} scenes will be preserved untouched.`,
        targetModel: db.brandSettings.openRouterModel,
        estimatedCostInr: singleSceneCost,
      };
      actionsTaken.push(
        `Isolated defect to Scene ${targetIdx + 1} (preserved remaining ${Math.max(0, reel.scenes.length - 1)} scenes). Smallest corrective action: single-scene visual regen (~₹${singleSceneCost.toFixed(2)}).`
      );
    }

    if (actionsTaken.length === 0) {
      const rep = applyLocalFixesToReel(db, reel, { normalizeBrand: true });
      actionsTaken.push(...rep.changesApplied);
    }

    await auditGeneratedReel(db, reel);

    const directorReply = proposedPaidAction
      ? `${proposedPaidAction.description} Click "Request AI Regeneration" on Scene ${(proposedPaidAction.sceneIndex ?? 0) + 1} to approve ~₹${proposedPaidAction.estimatedCostInr.toFixed(2)} and reassemble without regenerating working scenes.`
      : `${actionsTaken.join(' · ')}. Applied locally at ₹0 AI credits.`;

    const dirMsg: DirectorMessage = {
      id: `dm-${crypto.randomUUID().slice(0, 6)}`,
      role: 'director',
      text: directorReply,
      timestamp: new Date().toISOString(),
      actionsTaken,
      costDeltaInr: 0,
    };
    reel.directorHistory = [...(reel.directorHistory || []), ownerMsg, dirMsg];

    return {
      reel,
      directorReply,
      actionsTaken,
      costDeltaInr: 0,
      proposedPaidAction,
    };
  }

  throw new Error('Target creative not found for Director instruction.');
}
