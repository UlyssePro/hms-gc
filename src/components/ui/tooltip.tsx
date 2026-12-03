"use client";

import {
  Children,
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type ReactElement,
} from "react";
import { createPortal } from "react-dom";

export type TooltipPosition = "top" | "right" | "bottom" | "left";

type TooltipCoordinates = {
  top: number;
  left: number;
};

const POSITION_ORDER: Record<TooltipPosition, TooltipPosition[]> = {
  top: ["top", "bottom", "right", "left"],
  right: ["right", "left", "top", "bottom"],
  bottom: ["bottom", "top", "right", "left"],
  left: ["left", "right", "top", "bottom"],
};

const VIEWPORT_PADDING = 8;
const TOOLTIP_GAP = 8;
const HOVER_OPEN_DELAY_MS = 350;

let isKeyboardNavigation = false;
let hasInputModalityListeners = false;

function initializeInputModalityListeners() {
  if (typeof window === "undefined" || hasInputModalityListeners) return;

  hasInputModalityListeners = true;
  window.addEventListener(
    "keydown",
    (event) => {
      isKeyboardNavigation = event.key === "Tab";
    },
    true,
  );
  window.addEventListener(
    "pointerdown",
    () => {
      isKeyboardNavigation = false;
    },
    true,
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

function getTooltipCoordinates(
  anchor: DOMRect,
  tooltip: DOMRect,
  preferredPosition: TooltipPosition,
): TooltipCoordinates {
  const viewportWidth =
    document.documentElement.clientWidth || window.innerWidth;
  const viewportHeight =
    document.documentElement.clientHeight || window.innerHeight;
  const availableSpace: Record<TooltipPosition, number> = {
    top: anchor.top - VIEWPORT_PADDING,
    right: viewportWidth - anchor.right - VIEWPORT_PADDING,
    bottom: viewportHeight - anchor.bottom - VIEWPORT_PADDING,
    left: anchor.left - VIEWPORT_PADDING,
  };
  const requiredSpace: Record<TooltipPosition, number> = {
    top: tooltip.height + TOOLTIP_GAP,
    right: tooltip.width + TOOLTIP_GAP,
    bottom: tooltip.height + TOOLTIP_GAP,
    left: tooltip.width + TOOLTIP_GAP,
  };
  const order = POSITION_ORDER[preferredPosition];
  const placement =
    order.find(
      (candidate) => availableSpace[candidate] >= requiredSpace[candidate],
    ) ??
    order.reduce((best, candidate) =>
      availableSpace[candidate] > availableSpace[best] ? candidate : best,
    );

  let top: number;
  let left: number;
  switch (placement) {
    case "top":
      top = anchor.top - tooltip.height - TOOLTIP_GAP;
      left = anchor.left + (anchor.width - tooltip.width) / 2;
      break;
    case "right":
      top = anchor.top + (anchor.height - tooltip.height) / 2;
      left = anchor.right + TOOLTIP_GAP;
      break;
    case "bottom":
      top = anchor.bottom + TOOLTIP_GAP;
      left = anchor.left + (anchor.width - tooltip.width) / 2;
      break;
    case "left":
      top = anchor.top + (anchor.height - tooltip.height) / 2;
      left = anchor.left - tooltip.width - TOOLTIP_GAP;
      break;
  }

  return {
    top: clamp(
      top,
      VIEWPORT_PADDING,
      viewportHeight - tooltip.height - VIEWPORT_PADDING,
    ),
    left: clamp(
      left,
      VIEWPORT_PADDING,
      viewportWidth - tooltip.width - VIEWPORT_PADDING,
    ),
  };
}

type TooltipProps = {
  content: string;
  position?: TooltipPosition;
  className?: string;
  wrapperClassName?: string;
  disabled?: boolean;
  showOnFocus?: boolean;
  children: ReactElement<{ "aria-describedby"?: string }>;
};

export function Tooltip({
  content,
  position = "top",
  className = "",
  wrapperClassName,
  disabled = false,
  showOnFocus = true,
  children,
}: TooltipProps) {
  const tooltipId = useId();
  const trigger = Children.only(children);
  const wrapperRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const [mounted, setMounted] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [coordinates, setCoordinates] = useState<TooltipCoordinates | null>(
    null,
  );
  const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isOpen = !disabled && (isHovered || (showOnFocus && isFocused));
  const describedBy = [trigger.props["aria-describedby"], tooltipId]
    .filter(Boolean)
    .join(" ");
  const containerClassName =
    wrapperClassName ?? `relative inline-flex ${className}`;

  const updatePosition = useCallback(() => {
    const anchor = wrapperRef.current?.getBoundingClientRect();
    const tooltip = tooltipRef.current?.getBoundingClientRect();
    if (!anchor || !tooltip) return;

    const nextCoordinates = getTooltipCoordinates(anchor, tooltip, position);
    setCoordinates((current) => {
      if (
        current &&
        current.top === nextCoordinates.top &&
        current.left === nextCoordinates.left
      ) {
        return current;
      }
      return nextCoordinates;
    });
  }, [content, position]);

  const cancelHoverTimeout = useCallback(() => {
    if (hoverTimeoutRef.current === null) return;
    clearTimeout(hoverTimeoutRef.current);
    hoverTimeoutRef.current = null;
  }, []);

  useEffect(() => {
    setMounted(true);
    initializeInputModalityListeners();
  }, []);

  useEffect(() => {
    if (!disabled) return;
    cancelHoverTimeout();
    setIsHovered(false);
    setIsFocused(false);
  }, [cancelHoverTimeout, disabled]);

  useEffect(() => cancelHoverTimeout, [cancelHoverTimeout]);

  useEffect(() => {
    if (!isOpen) {
      setCoordinates(null);
      return;
    }

    updatePosition();
    const resizeObserver =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(updatePosition);
    if (wrapperRef.current) resizeObserver?.observe(wrapperRef.current);
    if (tooltipRef.current) resizeObserver?.observe(tooltipRef.current);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [isOpen, mounted, updatePosition]);

  const handleBlur = (event: FocusEvent<HTMLSpanElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsFocused(false);
    }
  };

  return (
    <span
      ref={wrapperRef}
      className={`group ${containerClassName}`}
      onPointerEnter={(event) => {
        if (event.pointerType !== "mouse" || disabled) return;
        cancelHoverTimeout();
        hoverTimeoutRef.current = setTimeout(() => {
          setIsHovered(true);
          hoverTimeoutRef.current = null;
        }, HOVER_OPEN_DELAY_MS);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "mouse") return;
        cancelHoverTimeout();
        setIsHovered(false);
      }}
      onPointerDownCapture={() => setIsFocused(false)}
      onFocusCapture={() => {
        if (showOnFocus && isKeyboardNavigation) setIsFocused(true);
      }}
      onBlurCapture={handleBlur}
    >
      {cloneElement(trigger, { "aria-describedby": describedBy })}
      {mounted &&
        typeof document !== "undefined" &&
        createPortal(
          <span
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            aria-hidden={!isOpen}
            className="fixed whitespace-normal break-words rounded-md border px-2.5 py-1.5 text-center text-xs font-medium text-white shadow-lg"
            style={{
              top: coordinates?.top ?? 0,
              left: coordinates?.left ?? 0,
              zIndex: 10000,
              backgroundColor: "#3b0764",
              borderColor: "#6b21a8",
              maxWidth: "calc(100vw - 16px)",
              maxHeight: "calc(100dvh - 16px)",
              overflow: "auto",
              pointerEvents: "none",
              visibility: isOpen && coordinates ? "visible" : "hidden",
              opacity: 1,
            }}
          >
            {content}
          </span>,
          document.body,
        )}
    </span>
  );
}
