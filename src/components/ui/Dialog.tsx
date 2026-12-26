import { useEffect, useRef, ReactNode } from "react";

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isElementVisible(el: HTMLElement): boolean {
  if (el.getAttribute("aria-hidden") === "true" || el.closest('[hidden], [aria-hidden="true"]')) {
    return false;
  }
  const style = window.getComputedStyle(el);
  return style.display !== "none" && style.visibility !== "hidden";
}

function getFocusableElements(container: HTMLElement | null): HTMLElement[] {
  if (!container) return [];
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    isElementVisible
  );
}

interface DialogProps {
  /** Whether the dialog is currently open. */
  isOpen: boolean;
  /** Called when the dialog should close (Escape key, backdrop click, or close button). */
  onClose: () => void;
  /** Accessible label for the dialog, used for aria-labelledby. */
  titleId: string;
  /** Optional aria-describedby reference id. */
  ariaDescribedBy?: string;
  /** Semantic ARIA role for the dialog panel. Defaults to "dialog". */
  role?: "dialog" | "alertdialog";
  /** Optional class name applied to the dialog panel. */
  className?: string;
  /** Close the dialog when the backdrop is clicked. Defaults to true. */
  closeOnBackdropClick?: boolean;
  children: ReactNode;
}

/**
 * Reusable accessible dialog primitive.
 *
 * Provides a focus trap, Escape-to-close, focus restoration to the
 * previously focused element, and background scroll locking so every
 * modal in the app (booking, sharing, upload, wallet, settings, ...)
 * behaves consistently.
 */
export default function Dialog({
  isOpen,
  onClose,
  titleId,
  ariaDescribedBy,
  role = "dialog",
  className = "",
  closeOnBackdropClick = true,
  children,
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  // Focus management: move focus in on open, restore it on close or unmount.
  useEffect(() => {
    if (!isOpen) return;

    previouslyFocused.current = document.activeElement as HTMLElement | null;

    const panel = panelRef.current;
    const focusable = getFocusableElements(panel);
    (focusable[0] ?? panel)?.focus();

    // Lock background scroll while the dialog is open.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
      const toRestore = previouslyFocused.current;
      if (toRestore && typeof toRestore.focus === "function" && toRestore.isConnected) {
        toRestore.focus();
      }
    };
  }, [isOpen]);

  // Escape to close + Tab focus trap.
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key !== "Tab") return;

      const panel = panelRef.current;
      if (!panel) return;

      const focusable = getFocusableElements(panel);

      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey && (active === first || active === panel || !panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !panel.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);
    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      onMouseDown={(event) => {
        if (closeOnBackdropClick && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={ariaDescribedBy}
        tabIndex={-1}
        className={className}
      >
        {children}
      </div>
    </div>
  );
}
