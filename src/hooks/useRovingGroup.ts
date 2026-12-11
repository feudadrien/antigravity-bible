import type React from 'react';
import { useCallback, useRef } from 'react';

export interface UseRovingGroupOptions {
  orientation?: 'horizontal' | 'vertical' | 'both';
  loop?: boolean;
  /** Optional callback invoked when arrow/Home/End moves focus to a new index. */
  onFocusIndex?: (index: number) => void;
}

const ITEM_SELECTORS = [
  '[role="tab"]:not([disabled])',
  '[role="radio"]:not([disabled])',
  'button:not([disabled])',
];

function getRovingItems(container: HTMLElement): HTMLElement[] {
  for (const selector of ITEM_SELECTORS) {
    const found = Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
      (el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true',
    );
    if (found.length > 0) return found;
  }
  return [];
}

/**
 * WAI-ARIA APG roving keyboard navigation for `tablist` and `radiogroup` containers.
 * Supports ArrowLeft, ArrowRight, Home, and End (plus ArrowUp/ArrowDown when vertical/both).
 */
export function useRovingGroup<T extends HTMLElement = HTMLDivElement>(
  options: UseRovingGroupOptions = {},
) {
  const { orientation = 'horizontal', loop = true, onFocusIndex } = options;
  const groupRef = useRef<T | null>(null);

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent<T>) => {
      const container = groupRef.current;
      if (!container) return;

      const allowHorizontal = orientation === 'horizontal' || orientation === 'both';
      const allowVertical = orientation === 'vertical' || orientation === 'both';

      let direction: -1 | 1 | 'home' | 'end' | null = null;
      if ((allowHorizontal && e.key === 'ArrowRight') || (allowVertical && e.key === 'ArrowDown')) {
        direction = 1;
      } else if (
        (allowHorizontal && e.key === 'ArrowLeft') ||
        (allowVertical && e.key === 'ArrowUp')
      ) {
        direction = -1;
      } else if (e.key === 'Home') {
        direction = 'home';
      } else if (e.key === 'End') {
        direction = 'end';
      }

      if (direction === null) return;

      const items = getRovingItems(container);
      if (items.length === 0) return;

      const active = document.activeElement as HTMLElement | null;
      const currentIdx = active ? items.indexOf(active) : -1;
      if (currentIdx < 0) return;

      let nextIdx = currentIdx;
      if (direction === 'home') {
        nextIdx = 0;
      } else if (direction === 'end') {
        nextIdx = items.length - 1;
      } else {
        nextIdx = currentIdx + direction;
        if (loop) {
          nextIdx = (nextIdx + items.length) % items.length;
        } else {
          nextIdx = Math.max(0, Math.min(items.length - 1, nextIdx));
        }
      }

      e.preventDefault();
      items[nextIdx]?.focus();
      onFocusIndex?.(nextIdx);
    },
    [orientation, loop, onFocusIndex],
  );

  return { groupRef, onKeyDown };
}
