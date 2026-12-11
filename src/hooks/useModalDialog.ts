import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(', ');

interface ModalStackEntry {
  id: symbol;
  inertNodes: HTMLElement[];
}

const modalStack: ModalStackEntry[] = [];
const inertRefCount = new Map<HTMLElement, number>();
let savedBodyOverflow: string | null = null;

function isFocusable(el: HTMLElement): boolean {
  if (el.hasAttribute('disabled') || el.getAttribute('aria-hidden') === 'true') return false;
  if (el.hasAttribute('hidden') || el.hasAttribute('inert')) return false;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return candidates.filter(isFocusable);
}

function applyInert(el: HTMLElement) {
  const prev = inertRefCount.get(el) ?? 0;
  if (prev === 0) {
    (el as HTMLElement & { inert: boolean }).inert = true;
    el.setAttribute('inert', '');
  }
  inertRefCount.set(el, prev + 1);
}

function releaseInert(el: HTMLElement) {
  const prev = inertRefCount.get(el) ?? 0;
  if (prev <= 1) {
    inertRefCount.delete(el);
    (el as HTMLElement & { inert: boolean }).inert = false;
    el.removeAttribute('inert');
  } else {
    inertRefCount.set(el, prev - 1);
  }
}

function collectBackgroundNodesToInert(dialogEl: HTMLElement | null): HTMLElement[] {
  if (typeof document === 'undefined') return [];
  const shellRoot = document.getElementById('app-shell-root');
  if (!shellRoot) return [];

  // When the dialog is rendered outside #app-shell-root (portal or sibling), mark the shell root inert directly.
  if (!dialogEl || !shellRoot.contains(dialogEl)) {
    return [shellRoot];
  }

  // When the dialog is rendered inside #app-shell-root, mark sibling subtrees along the ancestor chain inert
  // so background content is inert without disabling the dialog itself.
  const targets: HTMLElement[] = [];
  let current: HTMLElement | null = dialogEl;
  while (current && current !== shellRoot) {
    const parent: HTMLElement | null = current.parentElement;
    if (!parent) break;
    for (const child of Array.from(parent.children)) {
      if (child !== current && child instanceof HTMLElement) {
        targets.push(child);
      }
    }
    current = parent;
  }
  return targets;
}

/**
 * Manages modal dialog accessibility:
 * - LIFO stack so Escape closes only the top-most open dialog
 * - Body scroll lock + background `inert` while any modal is open
 * - Initial focus management + Tab / Shift+Tab focus trap
 * - Focus restoration to the trigger element on close
 */
export function useModalDialog(
  open: boolean,
  onClose: () => void,
): React.RefObject<HTMLDivElement | null> {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;

    const id = Symbol('modal-dialog');
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (modalStack.length === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }

    const dialogEl = dialogRef.current;
    const inertNodes = collectBackgroundNodesToInert(dialogEl);
    for (const node of inertNodes) {
      applyInert(node);
    }

    const entry: ModalStackEntry = { id, inertNodes };
    modalStack.push(entry);

    // Move focus into the dialog if focus isn't already inside it
    if (dialogEl && !dialogEl.contains(document.activeElement)) {
      const autoFocused = dialogEl.querySelector<HTMLElement>('[autofocus]');
      if (autoFocused && isFocusable(autoFocused)) {
        autoFocused.focus({ preventScroll: true });
      } else {
        const focusables = getFocusableElements(dialogEl);
        if (focusables.length > 0) {
          focusables[0].focus({ preventScroll: true });
        } else {
          if (!dialogEl.hasAttribute('tabindex')) {
            dialogEl.setAttribute('tabindex', '-1');
          }
          dialogEl.focus({ preventScroll: true });
        }
      }
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const top = modalStack[modalStack.length - 1];
      if (!top || top.id !== id) return;

      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (e.key === 'Tab') {
        const container = dialogRef.current;
        if (!container) return;
        const focusables = getFocusableElements(container);
        if (focusables.length === 0) {
          e.preventDefault();
          if (!container.hasAttribute('tabindex')) {
            container.setAttribute('tabindex', '-1');
          }
          container.focus({ preventScroll: true });
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;

        if (e.shiftKey) {
          if (active === first || !container.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (active === last || !container.contains(active)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);

      const idx = modalStack.findIndex((item) => item.id === id);
      if (idx >= 0) {
        const [removed] = modalStack.splice(idx, 1);
        for (const node of removed.inertNodes) {
          releaseInert(node);
        }
      }

      if (modalStack.length === 0) {
        document.body.style.overflow = savedBodyOverflow ?? '';
        savedBodyOverflow = null;
      }

      if (previousFocus && previousFocus.isConnected && typeof previousFocus.focus === 'function') {
        previousFocus.focus({ preventScroll: true });
      }
    };
  }, [open]);

  return dialogRef;
}
