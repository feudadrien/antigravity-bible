/**
 * Pure media key helper for shared and custom study plates.
 * Kept free of Firebase imports so root state modules (e.g. StoreProvider)
 * do not pull Firebase SDK code into the initial bundle.
 */
export function mediaKeyForPlate(plateId: string): string {
  return `study-plate-${plateId}`;
}
