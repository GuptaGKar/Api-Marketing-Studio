import type {
  CreativeArtStyleId,
  PosterElement,
  PosterSize,
  UniversalDesignStyleId,
} from '../types/studio';
import {
  AI_PROVIDER_OPTIONS,
  FORMAT_DIMENSIONS,
  UNIVERSAL_DESIGN_STYLES,
  UNIVERSAL_STYLE_LIST,
  buildElementsForUniversalStyle,
  fuseDesignStyles,
  getDesignStyleSpec,
  normalizeDesignStyleId,
  recommendTypographyForStyle,
  type DesignStyleDefinition,
} from './designSystemData';

export type ConcreteArtStyleId = UniversalDesignStyleId;
export type ClientArtDirectionSpec = DesignStyleDefinition;

export const ART_STYLE_LIST: DesignStyleDefinition[] = UNIVERSAL_STYLE_LIST;
export const ART_STYLE_MAP: Record<UniversalDesignStyleId, DesignStyleDefinition> = UNIVERSAL_DESIGN_STYLES;

export function elementsForArtDirection(
  styleId: CreativeArtStyleId | string,
  size: PosterSize,
  hasProducts: boolean = true
): PosterElement[] {
  return buildElementsForUniversalStyle(styleId, size, hasProducts);
}

export {
  AI_PROVIDER_OPTIONS,
  FORMAT_DIMENSIONS,
  UNIVERSAL_DESIGN_STYLES,
  UNIVERSAL_STYLE_LIST,
  buildElementsForUniversalStyle,
  fuseDesignStyles,
  getDesignStyleSpec,
  normalizeDesignStyleId,
  recommendTypographyForStyle,
};
