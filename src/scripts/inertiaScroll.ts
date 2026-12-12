/**
 * Native-scroll-backed inertia scrolling engine.
 *
 * Drives real window.scrollTo() with frame-rate-independent exponential damping so
 * position: sticky, IntersectionObserver, scrollspy, native scrollbars, keyboard
 * navigation, touch inertia, and Astro ClientRouter View Transitions all keep working.
 */

const WHEEL_DAMPING = 7.2;
const ANCHOR_DAMPING = 6.2;
const WHEEL_MULTIPLIER = 1.05;
const STOP_EPSILON = 0.35;

let initialized = false;

function getMaxScroll(): number {
  return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}

function clampScroll(y: number): number {
  return Math.max(0, Math.min(y, getMaxScroll()));
}

function normalizeWheelDelta(e: WheelEvent): number {
  let dy = e.deltaY;
  if (e.deltaMode === 1) {
    // Line-based wheel (e.g. Firefox mouse wheel)
    dy *= 36;
  } else if (e.deltaMode === 2) {
    // Page-based wheel
    dy *= window.innerHeight * 0.85;
  }
  return Math.max(-1200, Math.min(1200, dy));
}

function canScrollableAncestorConsume(target: EventTarget | null, deltaY: number): boolean {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.hasAttribute('data-no-inertia')) return true;

    const style = window.getComputedStyle(el);
    const overflowY = style.overflowY;
    const isScrollable =
      overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay';

    if (isScrollable && el.scrollHeight > el.clientHeight + 1) {
      const atTop = el.scrollTop <= 0;
      const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 1;
      if ((deltaY < 0 && !atTop) || (deltaY > 0 && !atBottom)) {
        return true;
      }
    }

    el = el.parentElement;
  }
  return false;
}

export function initInertiaScroll(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let enabled = !reducedMotionQuery.matches;

  let currentY = window.scrollY;
  let targetY = window.scrollY;
  let lastWrittenY = window.scrollY;
  let activeDamping = WHEEL_DAMPING;
  let rafId = 0;
  let lastTime = 0;

  const syncRootAttr = () => {
    if (enabled) {
      document.documentElement.setAttribute('data-inertia-scroll', 'on');
    } else {
      document.documentElement.removeAttribute('data-inertia-scroll');
    }
  };

  const stopLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const syncFromWindow = () => {
    stopLoop();
    currentY = window.scrollY;
    targetY = currentY;
    lastWrittenY = currentY;
  };

  const tick = (now: number) => {
    rafId = 0;
    if (!enabled) {
      syncFromWindow();
      return;
    }

    const dt = Math.max(0, Math.min((now - lastTime) / 1000, 0.05));
    lastTime = now;

    // Keep target clamped if dynamic filters changed page height mid-glide
    targetY = clampScroll(targetY);

    const diff = targetY - currentY;
    if (Math.abs(diff) <= STOP_EPSILON) {
      currentY = targetY;
      lastWrittenY = currentY;
      window.scrollTo({ top: currentY, left: window.scrollX, behavior: 'instant' });
      return;
    }

    const factor = 1 - Math.exp(-activeDamping * dt);
    currentY += diff * factor;
    lastWrittenY = currentY;

    window.scrollTo({ top: currentY, left: window.scrollX, behavior: 'instant' });
    rafId = requestAnimationFrame(tick);
  };

  const startLoop = (damping: number) => {
    activeDamping = damping;
    if (!rafId) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  };

  const onWheel = (e: WheelEvent) => {
    if (!enabled || e.defaultPrevented) return;
    // Preserve browser pinch-zoom and modifier-wheel actions
    if (e.ctrlKey || e.metaKey) return;
    // Preserve horizontal-dominant gestures (e.g. horizontal carousels, trackpad history swipe)
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaY) < 4) return;
    if (e.deltaY === 0) return;

    const deltaY = normalizeWheelDelta(e) * WHEEL_MULTIPLIER;

    // Allow inner scrollable areas (editor panes, textareas, code blocks) to scroll natively
    if (canScrollableAncestorConsume(e.target, deltaY)) return;

    const maxScroll = getMaxScroll();
    if (maxScroll <= 0) return;

    e.preventDefault();

    if (!rafId) {
      currentY = window.scrollY;
      targetY = currentY;
    }

    const nextTarget = clampScroll(targetY + deltaY);
    if (Math.abs(nextTarget - currentY) <= STOP_EPSILON) {
      targetY = nextTarget;
      return;
    }

    targetY = nextTarget;
    startLoop(WHEEL_DAMPING);
  };

  // Sync immediately if the user scrolls via scrollbar drag, touch, keyboard, or Find-in-Page
  const onNativeScroll = () => {
    const actualY = window.scrollY;
    if (!rafId || Math.abs(actualY - lastWrittenY) > 4) {
      stopLoop();
      currentY = actualY;
      targetY = actualY;
      lastWrittenY = actualY;
    }
  };

  // Stop any running momentum glide immediately on touch or scrollbar press
  const onPointerDown = () => {
    if (rafId) {
      syncFromWindow();
    }
  };

  const scrollKeys = new Set([
    'Space',
    ' ',
    'PageUp',
    'PageDown',
    'Home',
    'End',
    'ArrowUp',
    'ArrowDown',
  ]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (!rafId || !scrollKeys.has(e.key)) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    syncFromWindow();
  };

  // Smooth inertia glide for same-page #hash anchor links (capture phase runs before ClientRouter)
  const onAnchorClick = (e: MouseEvent) => {
    if (!enabled || e.defaultPrevented) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

    const target = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!target) return;
    if (target.target && target.target !== '_self') return;
    if (target.hasAttribute('download')) return;

    let url: URL;
    try {
      url = new URL(target.href, window.location.href);
    } catch {
      return;
    }

    if (
      url.origin !== window.location.origin ||
      url.pathname !== window.location.pathname ||
      url.search !== window.location.search ||
      !url.hash ||
      url.hash.length <= 1
    ) {
      return;
    }

    const id = decodeURIComponent(url.hash.slice(1));
    const destEl = document.getElementById(id);
    if (!destEl) return;

    e.preventDefault();

    let destY = 0;
    if (id !== 'home') {
      const marginTop = parseFloat(window.getComputedStyle(destEl).scrollMarginTop) || 0;
      destY = destEl.getBoundingClientRect().top + window.scrollY - marginTop;
    }

    if (window.location.hash !== url.hash) {
      history.pushState(history.state, '', url.hash);
    }

    currentY = window.scrollY;
    targetY = clampScroll(destY);
    startLoop(ANCHOR_DAMPING);
  };

  const onResize = () => {
    targetY = clampScroll(targetY);
    if (!rafId) {
      currentY = window.scrollY;
      targetY = currentY;
      lastWrittenY = currentY;
    }
  };

  const onReducedMotionChange = (ev: MediaQueryListEvent) => {
    enabled = !ev.matches;
    syncRootAttr();
    if (!enabled) {
      syncFromWindow();
    }
  };

  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('scroll', onNativeScroll, { passive: true });
  window.addEventListener('touchstart', onPointerDown, { passive: true });
  window.addEventListener('mousedown', onPointerDown, { passive: true });
  window.addEventListener('keydown', onKeyDown, { passive: true });
  window.addEventListener('resize', onResize, { passive: true });
  document.addEventListener('click', onAnchorClick, true);

  // Keep state synced across Astro ClientRouter View Transitions
  document.addEventListener('astro:before-swap', stopLoop);
  document.addEventListener('astro:after-swap', () => {
    syncRootAttr();
    syncFromWindow();
  });
  document.addEventListener('astro:page-load', () => {
    syncRootAttr();
    syncFromWindow();
  });

  if (typeof reducedMotionQuery.addEventListener === 'function') {
    reducedMotionQuery.addEventListener('change', onReducedMotionChange);
  }

  syncRootAttr();
  syncFromWindow();
}
