// The optional Bortle light-pollution filter (docs/PROJECT_SPEC.md §4.10). Pure: it decides
// which catalog objects to list for a sky class and never changes the catalog itself.
// The Moon and the planets are never filtered.

/** Approved naked-eye limiting magnitudes by Bortle class (practical estimates, not guarantees). */
export const BORTLE_NAKED_EYE_LIMITS = Object.freeze({
  1: 7.8, 2: 7.3, 3: 6.8, 4: 6.3, 5: 5.8, 6: 5.3, 7: 4.8, 8: 4.3, 9: 4.0,
});

/** V1 heuristic for a 150 mm telescope: it shows objects about 4.5 magnitudes fainter. */
export const TELESCOPE_GAIN_MAGNITUDES = 4.5;

export const BORTLE_CLASSES = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9]);

export function isBortleClass(value) {
  return Number.isInteger(value) && value >= 1 && value <= 9;
}

/**
 * The limits for a class. The telescope limit is rounded to 0.1 so it is exactly the decimal
 * value (for example 4.3 + 4.5 is exactly 8.8, not 8.799999…).
 * @returns {{ nakedEye: number, telescope: number }}
 */
export function bortleLimits(bortleClass) {
  if (!isBortleClass(bortleClass)) throw new RangeError('The Bortle class must be a whole number from 1 to 9.');
  const nakedEye = BORTLE_NAKED_EYE_LIMITS[bortleClass];
  return { nakedEye, telescope: Math.round((nakedEye + TELESCOPE_GAIN_MAGNITUDES) * 10) / 10 };
}

/**
 * The filter state from the saved settings. It filters only when it is on AND a class has
 * been chosen; on without a class, it asks for one and hides nothing.
 * @returns {{ enabled: boolean, bortleClass: number|null, active: boolean, needsClass: boolean }}
 */
export function bortleFilterState(settings) {
  const enabled = settings?.bortleEnabled === true;
  const bortleClass = isBortleClass(settings?.bortleClass) ? settings.bortleClass : null;
  return { enabled, bortleClass, active: enabled && bortleClass !== null, needsClass: enabled && bortleClass === null };
}

/**
 * How the filter treats one sky entry.
 * @returns {{ status: 'not-filtered'|'always'|'visible'|'too-faint'|'unassessed',
 *   nakedEye: boolean, telescope: boolean, limits: object|null }}
 *   not-filtered: the filter is off (or has no class yet); always: the Moon or a planet;
 *   visible: passes at least one of its modes (nakedEye/telescope say which); too-faint:
 *   passes none; unassessed: no known magnitude, so it is kept and not judged.
 *   An object passes a mode when its flag is true and its magnitude is at or below that
 *   mode's limit (lower magnitudes are brighter; the limit itself passes).
 */
export function bortleVisibility(entry, filter) {
  if (entry.kind !== 'fixed') return { status: 'always', nakedEye: false, telescope: false, limits: null };
  if (!filter.active) return { status: 'not-filtered', nakedEye: false, telescope: false, limits: null };
  const limits = bortleLimits(filter.bortleClass);
  const magnitude = entry.magnitude;
  if (magnitude === null || typeof magnitude !== 'number' || !Number.isFinite(magnitude)) {
    return { status: 'unassessed', nakedEye: false, telescope: false, limits };
  }
  const nakedEye = entry.nakedEye === true && magnitude <= limits.nakedEye;
  const telescope = entry.telescope === true && magnitude <= limits.telescope;
  return { status: nakedEye || telescope ? 'visible' : 'too-faint', nakedEye, telescope, limits };
}

/**
 * Splits entries into those to list and those the filter hides. Never modifies the input;
 * the Moon and planets are always listed.
 * @returns {{ shown: object[], hidden: object[] }}
 */
export function applyBortleFilter(entries, filter) {
  const shown = [];
  const hidden = [];
  for (const entry of entries) {
    (bortleVisibility(entry, filter).status === 'too-faint' ? hidden : shown).push(entry);
  }
  return { shown, hidden };
}
