import type { SiteLanguage } from "#lib/i18n";
import { getAnchoredTooltipPosition, getTooltipPosition } from "#lib/tooltip-position";

const INTERACTIVE_SELECTOR =
  "a[href],button:not(:disabled),input:not([type=hidden]):not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[role=button],[tabindex]:not([tabindex='-1'])";
const TOOLTIP_TARGET_SELECTOR = `${INTERACTIVE_SELECTOR},[title],[data-tooltip]`;
const EDITABLE_SELECTOR =
  "input:not([type='button']):not([type='submit']):not([type='reset']),textarea,select,[contenteditable='true'],[contenteditable='']";

const LONG_PRESS_DELAY = 380;
const LONG_PRESS_MOVE_LIMIT = 10;
const SCROLL_MOVE_LIMIT = 4;
const TOUCH_DISMISS_DELAY = 3200;
const TAP_DISMISS_DELAY = 4500;
const CLICK_SUPPRESS_WINDOW = 450;
const MAX_TOOLTIP_LENGTH = 240;

export interface SiteTooltipController {
  hide: () => void;
  refresh: () => void;
  destroy: () => void;
}

export function initSiteTooltip(options: {
  getLanguage: () => SiteLanguage;
}): SiteTooltipController {
  const tooltip = document.createElement("div");
  tooltip.id = "site-tooltip";
  tooltip.className = "site-tooltip";
  tooltip.setAttribute("role", "tooltip");
  tooltip.hidden = true;
  document.body.append(tooltip);

  let activeTooltipTarget: HTMLElement | null = null;
  let activeTouchTooltipTarget: HTMLElement | null = null;
  let activeTouchRect: { left: number; top: number } | null = null;
  let longPressTriggeredTarget: HTMLElement | null = null;
  let suppressClickTarget: HTMLElement | null = null;
  let pointerPosition: { x: number; y: number } | null = null;
  let pendingTouchTooltip: {
    target: HTMLElement;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null = null;

  let touchTooltipTimer = 0;
  let touchTooltipDismissTimer = 0;
  let suppressClickResetTimer = 0;
  let lastTouchAt = 0;
  let lastPointerType = "mouse";

  const clearPendingTouch = () => {
    window.clearTimeout(touchTooltipTimer);
    touchTooltipTimer = 0;
    pendingTouchTooltip = null;
  };

  const clearSuppressClick = () => {
    window.clearTimeout(suppressClickResetTimer);
    suppressClickResetTimer = 0;
    suppressClickTarget = null;
  };

  const detachDescribedBy = (target: HTMLElement) => {
    const descriptions = target.getAttribute("aria-describedby")
      ?.split(/\s+/)
      .filter((id) => id && id !== tooltip.id) || [];
    if (descriptions.length) target.setAttribute("aria-describedby", descriptions.join(" "));
    else target.removeAttribute("aria-describedby");
  };

  const hideTooltip = () => {
    window.clearTimeout(touchTooltipDismissTimer);
    touchTooltipDismissTimer = 0;
    if (activeTooltipTarget) detachDescribedBy(activeTooltipTarget);
    activeTooltipTarget = null;
    activeTouchTooltipTarget = null;
    activeTouchRect = null;
    pointerPosition = null;
    tooltip.hidden = true;
    delete tooltip.dataset.placement;
  };

  const isTapTooltipTarget = (element: HTMLElement) => !element.matches(INTERACTIVE_SELECTOR);

  const isTooltipDisabled = (element: HTMLElement) =>
    element.hasAttribute("data-no-tooltip") || Boolean(element.closest("[data-no-tooltip]"));

  const getTooltipTarget = (target: EventTarget | null): HTMLElement | null => {
    if (!(target instanceof Element)) return null;
    const match = target.closest<HTMLElement>(TOOLTIP_TARGET_SELECTOR);
    if (!match || isTooltipDisabled(match)) return null;
    // Skip non-interactive aria-hidden wrappers (like the dot inside <summary>)
    if (!match.matches(INTERACTIVE_SELECTOR) && match.closest("[aria-hidden='true']")) {
      return getTooltipTarget(match.parentElement);
    }
    return match.dataset.tooltip ? match : null;
  };

  const positionTooltip = () => {
    if (!activeTooltipTarget || tooltip.hidden) return;
    const target = activeTooltipTarget.getBoundingClientRect();
    const outOfView =
      target.bottom < 0 ||
      target.top > window.innerHeight ||
      target.right < 0 ||
      target.left > window.innerWidth;
    if (outOfView) {
      hideTooltip();
      return;
    }

    const box = tooltip.getBoundingClientRect();
    if (pointerPosition) {
      const position = getTooltipPosition(
        pointerPosition.x,
        pointerPosition.y,
        box.width,
        box.height,
        window.innerWidth,
        window.innerHeight,
      );
      tooltip.style.left = `${position.left}px`;
      tooltip.style.top = `${position.top}px`;
      delete tooltip.dataset.placement;
    } else {
      const position = getAnchoredTooltipPosition(
        target,
        box.width,
        box.height,
        window.innerWidth,
        window.innerHeight,
      );
      tooltip.style.left = `${position.left}px`;
      tooltip.style.top = `${position.top}px`;
      tooltip.dataset.placement = position.placement;
    }
  };

  const showTooltip = (target: HTMLElement, fromTouch = false) => {
    const label = target.dataset.tooltip;
    if (!label || isTooltipDisabled(target)) {
      hideTooltip();
      return;
    }

    if (activeTooltipTarget !== target) {
      hideTooltip();
      activeTooltipTarget = target;
      const visibleText = (target.textContent || "").replace(/\s+/g, " ").trim();
      const shouldDescribe =
        !target.closest("[aria-hidden='true']") &&
        label.toLowerCase() !== visibleText.toLowerCase() &&
        label.toLowerCase() !== (target.getAttribute("aria-label") || "").trim().toLowerCase();

      if (shouldDescribe) {
        const descriptions = target.getAttribute("aria-describedby")
          ?.split(/\s+/)
          .filter(Boolean) || [];
        if (!descriptions.includes(tooltip.id)) {
          target.setAttribute("aria-describedby", [...descriptions, tooltip.id].join(" "));
        }
      }
    }

    activeTouchTooltipTarget = fromTouch ? target : null;
    if (fromTouch) {
      const rect = target.getBoundingClientRect();
      activeTouchRect = { left: rect.left, top: rect.top };
    } else {
      activeTouchRect = null;
    }
    tooltip.textContent = label;
    tooltip.hidden = false;
    positionTooltip();
  };

  const addTooltip = (element: HTMLElement, changedAttr?: string) => {
    if (isTooltipDisabled(element)) {
      if (element.dataset.generatedTooltip === "true") {
        delete element.dataset.tooltip;
        delete element.dataset.generatedTooltip;
        delete element.dataset.tooltipSource;
        if (activeTooltipTarget === element) hideTooltip();
      }
      return;
    }

    const isInteractive = element.matches(INTERACTIVE_SELECTOR);
    const hasTitle = element.hasAttribute("title");

    // Preserve explicit manual data-tooltip overrides
    if (element.dataset.tooltip && element.dataset.generatedTooltip !== "true") {
      if (hasTitle) element.removeAttribute("title");
      return;
    }

    // Ignore the MutationObserver echo caused by removing title ourselves
    if (
      !hasTitle &&
      element.dataset.tooltipSource === "title" &&
      (!changedAttr || changedAttr === "title")
    ) {
      return;
    }

    // Non-interactive elements only get tooltips from explicit title or data-tooltip,
    // and never when inside aria-hidden subtrees.
    if (!isInteractive) {
      if (element.closest("[aria-hidden='true']")) return;
      const title = hasTitle ? element.title.replace(/\s+/g, " ").trim().slice(0, MAX_TOOLTIP_LENGTH) : "";
      if (!title) return;
      if (element.dataset.tooltip !== title) {
        element.dataset.tooltip = title;
        element.dataset.generatedTooltip = "true";
        element.dataset.tooltipSource = "title";
        if (activeTooltipTarget === element) showTooltip(element, activeTouchTooltipTarget === element);
      }
      element.removeAttribute("title");
      return;
    }

    const existingTitle = hasTitle ? element.title : "";
    const ariaLabel = element.getAttribute("aria-label");
    const ariaValue = element.getAttribute("aria-valuetext");
    const labelledBy = element.getAttribute("aria-labelledby")
      ?.split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent || "")
      .join(" ");
    const formLabels =
      element instanceof HTMLInputElement ||
      element instanceof HTMLSelectElement ||
      element instanceof HTMLTextAreaElement
        ? Array.from(element.labels || []).map((label) => label.textContent || "").join(" ")
        : "";
    const imageAlt = element.querySelector("img[alt]")?.getAttribute("alt");
    const inputValue =
      element instanceof HTMLInputElement && ["button", "submit", "reset"].includes(element.type)
        ? element.value
        : "";
    const language = options.getLanguage();
    const isAriaHiddenSelf = element.getAttribute("aria-hidden") === "true";
    const textContent = (element.textContent || "").replace(/\s+/g, " ").trim();

    const labelSource =
      existingTitle ||
      ariaLabel ||
      labelledBy ||
      formLabels ||
      element.getAttribute("placeholder") ||
      inputValue ||
      imageAlt ||
      textContent ||
      (isAriaHiddenSelf
        ? ""
        : element instanceof HTMLAnchorElement
          ? language === "id" ? "Buka tautan" : "Open link"
          : language === "id" ? "Tombol" : "Button");

    const label = (ariaValue && labelSource ? `${labelSource}: ${ariaValue}` : labelSource)
      ?.replace(/\s+/g, " ").trim().slice(0, MAX_TOOLTIP_LENGTH);

    if (label && element.dataset.tooltip !== label) {
      element.dataset.tooltip = label;
      element.dataset.generatedTooltip = "true";
      element.dataset.tooltipSource = existingTitle ? "title" : "auto";
      if (hasTitle) element.removeAttribute("title");
      if (activeTooltipTarget === element) showTooltip(element, activeTouchTooltipTarget === element);
    } else if (hasTitle) {
      element.removeAttribute("title");
    }
  };

  const scanTooltips = (root: ParentNode) => {
    if (root instanceof HTMLElement && root.matches(TOOLTIP_TARGET_SELECTOR)) {
      addTooltip(root);
    }
    root.querySelectorAll<HTMLElement>(TOOLTIP_TARGET_SELECTOR).forEach((el) => addTooltip(el));
  };

  scanTooltips(document.body);

  const onPointerOver = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    lastPointerType = event.pointerType;
    const control = getTooltipTarget(event.target);
    if (control) {
      pointerPosition = { x: event.clientX, y: event.clientY };
      showTooltip(control, false);
    } else if (activeTooltipTarget) {
      hideTooltip();
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === "touch") {
      if (
        pendingTouchTooltip &&
        Math.hypot(
          event.clientX - pendingTouchTooltip.x,
          event.clientY - pendingTouchTooltip.y,
        ) > LONG_PRESS_MOVE_LIMIT
      ) {
        clearPendingTouch();
      }
      return;
    }
    const control = getTooltipTarget(event.target);
    if (!control) return;
    pointerPosition = { x: event.clientX, y: event.clientY };
    if (activeTooltipTarget !== control) showTooltip(control, false);
    else positionTooltip();
  };

  const onPointerOut = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    const source = getTooltipTarget(event.target);
    if (source !== activeTooltipTarget) return;
    const destination = getTooltipTarget(event.relatedTarget);
    if (destination === source) return;
    if (destination) {
      pointerPosition = { x: event.clientX, y: event.clientY };
      showTooltip(destination, false);
    } else {
      hideTooltip();
    }
  };

  const onPointerDown = (event: PointerEvent) => {
    lastPointerType = event.pointerType;

    if (event.pointerType !== "touch") {
      hideTooltip();
      return;
    }

    lastTouchAt = Date.now();
    clearPendingTouch();
    longPressTriggeredTarget = null;
    pointerPosition = null;

    const targetEl = event.target instanceof Element ? event.target : null;
    // Keep native mobile selection, paste, and pickers on editable controls
    if (targetEl?.closest(EDITABLE_SELECTOR)) {
      hideTooltip();
      return;
    }

    const control = getTooltipTarget(event.target);
    if (!control) {
      hideTooltip();
      return;
    }

    // Non-interactive elements toggle on single tap inside onClick
    if (isTapTooltipTarget(control)) {
      if (activeTooltipTarget && activeTooltipTarget !== control) hideTooltip();
      return;
    }

    hideTooltip();
    const rect = control.getBoundingClientRect();
    pendingTouchTooltip = {
      target: control,
      x: event.clientX,
      y: event.clientY,
      left: rect.left,
      top: rect.top,
    };
    touchTooltipTimer = window.setTimeout(() => {
      if (pendingTouchTooltip?.target !== control) return;
      pendingTouchTooltip = null;
      longPressTriggeredTarget = control;
      suppressClickTarget = control;
      window.clearTimeout(suppressClickResetTimer);
      suppressClickResetTimer = 0;
      showTooltip(control, true);
      touchTooltipDismissTimer = window.setTimeout(() => {
        if (activeTooltipTarget === control) hideTooltip();
      }, TOUCH_DISMISS_DELAY);
    }, LONG_PRESS_DELAY);
  };

  const onPointerUp = (event: PointerEvent) => {
    if (event.pointerType !== "touch") return;
    clearPendingTouch();
    if (longPressTriggeredTarget) {
      longPressTriggeredTarget = null;
      window.clearTimeout(suppressClickResetTimer);
      suppressClickResetTimer = window.setTimeout(clearSuppressClick, CLICK_SUPPRESS_WINDOW);
    }
  };

  const onPointerCancel = (event: PointerEvent) => {
    if (event.pointerType !== "touch") return;
    clearPendingTouch();
    longPressTriggeredTarget = null;
    clearSuppressClick();
    if (activeTooltipTarget) hideTooltip();
  };

  const onClick = (event: MouseEvent) => {
    if (suppressClickTarget && event.target instanceof Node && suppressClickTarget.contains(event.target)) {
      clearSuppressClick();
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    if (lastPointerType !== "touch" && Date.now() - lastTouchAt > 800) return;

    const control = getTooltipTarget(event.target);
    if (!control || !isTapTooltipTarget(control)) return;

    if (activeTooltipTarget === control) {
      hideTooltip();
      return;
    }

    pointerPosition = null;
    showTooltip(control, true);
    touchTooltipDismissTimer = window.setTimeout(() => {
      if (activeTooltipTarget === control) hideTooltip();
    }, TAP_DISMISS_DELAY);
  };

  const onContextMenu = (event: MouseEvent) => {
    const isTouchContext =
      Boolean(pendingTouchTooltip) ||
      Boolean(longPressTriggeredTarget) ||
      Date.now() - lastTouchAt < 1200;
    if (!isTouchContext) return;

    const targetEl = event.target instanceof Element ? event.target : null;
    if (!targetEl || targetEl.closest(EDITABLE_SELECTOR) || targetEl.closest("[data-native-contextmenu]")) {
      return;
    }

    const control = getTooltipTarget(targetEl);
    if (!control || isTapTooltipTarget(control)) return;

    if (
      pendingTouchTooltip?.target === control ||
      longPressTriggeredTarget === control ||
      activeTouchTooltipTarget === control
    ) {
      event.preventDefault();
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    lastTouchAt = 0;
    if (event.key === "Escape" && activeTooltipTarget) {
      hideTooltip();
    }
  };

  const onFocusIn = (event: FocusEvent) => {
    if (Date.now() - lastTouchAt < 800) return;
    const control = getTooltipTarget(event.target);
    if (control) {
      pointerPosition = null;
      showTooltip(control, false);
    }
  };

  const onFocusOut = (event: FocusEvent) => {
    if (!activeTooltipTarget?.contains(event.target as Node)) return;
    const destination = getTooltipTarget(event.relatedTarget);
    if (destination) {
      pointerPosition = null;
      showTooltip(destination, false);
    } else {
      hideTooltip();
    }
  };

  const onScroll = (event: Event) => {
    const relevantTarget =
      pendingTouchTooltip?.target ?? activeTouchTooltipTarget ?? activeTooltipTarget;
    if (!relevantTarget) return;

    const scroller = event.target;
    const isDocumentScroll =
      scroller === document ||
      scroller === window ||
      scroller === document.documentElement ||
      scroller === document.body;

    // Ignore scroll events from unrelated nested containers (like .photo-marquee)
    if (!isDocumentScroll && scroller instanceof Element && !scroller.contains(relevantTarget)) {
      return;
    }

    if (pendingTouchTooltip) {
      const rect = pendingTouchTooltip.target.getBoundingClientRect();
      if (
        Math.hypot(rect.left - pendingTouchTooltip.left, rect.top - pendingTouchTooltip.top) >
        SCROLL_MOVE_LIMIT
      ) {
        clearPendingTouch();
      }
    }

    if (activeTouchTooltipTarget) {
      const rect = activeTouchTooltipTarget.getBoundingClientRect();
      if (
        !activeTouchRect ||
        Math.hypot(rect.left - activeTouchRect.left, rect.top - activeTouchRect.top) >
          SCROLL_MOVE_LIMIT
      ) {
        hideTooltip();
      }
    } else if (activeTooltipTarget) {
      positionTooltip();
    }
  };

  const onWindowBlur = () => {
    clearPendingTouch();
    longPressTriggeredTarget = null;
    clearSuppressClick();
    hideTooltip();
  };

  document.addEventListener("pointerdown", onPointerDown);
  document.addEventListener("pointerup", onPointerUp);
  document.addEventListener("pointercancel", onPointerCancel);
  document.addEventListener("pointerover", onPointerOver);
  document.addEventListener("pointermove", onPointerMove);
  document.addEventListener("pointerout", onPointerOut);
  document.addEventListener("click", onClick, true);
  document.addEventListener("contextmenu", onContextMenu, true);
  document.addEventListener("keydown", onKeyDown);
  document.addEventListener("focusin", onFocusIn);
  document.addEventListener("focusout", onFocusOut);
  window.addEventListener("scroll", onScroll, true);
  window.addEventListener("resize", positionTooltip);
  window.addEventListener("blur", onWindowBlur);

  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes" && record.target instanceof HTMLElement) {
        if (record.target.matches(TOOLTIP_TARGET_SELECTOR)) {
          addTooltip(record.target, record.attributeName ?? undefined);
        }
      } else if (record.type === "characterData") {
        const control = record.target.parentElement?.closest<HTMLElement>(INTERACTIVE_SELECTOR);
        if (control) addTooltip(control);
      }
      for (const node of record.addedNodes) {
        if (node instanceof HTMLElement) scanTooltips(node);
      }
    }
  });

  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      "aria-label",
      "aria-labelledby",
      "aria-valuetext",
      "data-tooltip",
      "data-no-tooltip",
      "placeholder",
      "title",
      "disabled",
      "type",
      "href",
      "role",
      "tabindex",
    ],
  });

  return {
    hide() {
      clearPendingTouch();
      longPressTriggeredTarget = null;
      clearSuppressClick();
      hideTooltip();
    },
    refresh() {
      scanTooltips(document.body);
    },
    destroy() {
      observer.disconnect();
      clearPendingTouch();
      clearSuppressClick();
      longPressTriggeredTarget = null;
      hideTooltip();
      tooltip.remove();
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointercancel", onPointerCancel);
      document.removeEventListener("pointerover", onPointerOver);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerout", onPointerOut);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("contextmenu", onContextMenu, true);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", positionTooltip);
      window.removeEventListener("blur", onWindowBlur);
    },
  };
}