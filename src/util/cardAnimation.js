/* ---------------------------------------------
 * Animates the Summary cards when one of them changes width. The page is laid out and
 * scrolled once, at the start. What moves after that is only transforms, clipping and
 * opacity, which the browser can animate without laying out the page again:
 *  - the page content slides by the distance scrolled, so scrolling is part of the motion
 *  - each card slides from its old place to its new one
 *  - a card whose size changed gets a background (its ::before) that grows or shrinks
 *  - the content of the resized card, now wrapped differently, fades in
 * --------------------------------------------- */

const ANIMATION_ID = "card-width";
const TIMING = { id: ANIMATION_ID, duration: 450, easing: "ease-out" };
const SHADOW = 8; // px around a card that its shadow needs

export const prefersReducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

// For the card's `sx`: the background used while its size is animated.
export const CARD_ANIMATION_SX = {
  position: "relative",
  isolation: "isolate",
  "&::before": {
    content: '""',
    position: "absolute",
    inset: 0,
    zIndex: -1,
    opacity: 0,
    backgroundColor: "background.paper",
    borderRadius: "inherit",
    boxShadow: 1,
    transformOrigin: "0 0",
    pointerEvents: "none",
  },
};

// The cards, and whatever comes after the grid on the page (it moves when the grid's height changes).
const getMovingElements = (grid, page) => {
  const elements = [...grid.children];
  for (let el = grid; el !== page; el = el.parentElement) {
    for (let next = el.nextElementSibling; next; next = next.nextElementSibling) elements.push(next);
  }
  return elements;
};

// Where everything is now. Call it before the change.
export function measureCards(grid) {
  const page = grid.closest(".summaries") ?? grid;
  const rects = new Map(getMovingElements(grid, page).map((el) => [el, el.getBoundingClientRect()]));
  return { page, pageRect: page.getBoundingClientRect(), rects };
}

// Call it right after the change is in the page. `resized` is the card whose width changed;
// `scroll` scrolls to it, at once.
export function animateCards({ page, pageRect, rects }, resized, scroll) {
  // A change made during an animation: `rects` has the places the cards had got to.
  page
    .getAnimations?.({ subtree: true })
    .filter((animation) => animation.id === ANIMATION_ID)
    .forEach((animation) => animation.cancel());
  scroll?.();
  if (prefersReducedMotion() || !page.animate) return;

  const newPageRect = page.getBoundingClientRect();
  const newRects = new Map(
    [...rects.keys()].filter((el) => el.isConnected).map((el) => [el, el.getBoundingClientRect()]),
  );

  const slide = (el, x, y, from = {}, to = {}) =>
    el.animate(
      [
        { transform: `translate(${x}px, ${y}px)`, ...from },
        { transform: "translate(0px, 0px)", ...to },
      ],
      TIMING,
    );

  const scrolled = pageRect.top - newPageRect.top;
  // A growing card has its full width from the start: without this, the part that isn't shown
  // yet could make a horizontal scrollbar come and go.
  page.style.overflowX = "clip";
  slide(page, 0, scrolled).onfinish = () => {
    page.style.overflowX = "";
  };

  newRects.forEach((to, el) => {
    const from = rects.get(el);
    if (!from.width || !to.width) return; // hidden
    // Within the page: the page's own movement is added to it.
    const x = from.left - pageRect.left - (to.left - newPageRect.left);
    const y = from.top - pageRect.top - (to.top - newPageRect.top);
    const addedWidth = to.width - from.width;
    const addedHeight = to.height - from.height;

    if (!el.classList.contains("summary-card") || (!addedWidth && !addedHeight)) {
      if (x || y) slide(el, x, y);
      return;
    }

    // The card already has its new size: show it at the old one, and let ::before be its background.
    const constant = { backgroundColor: "transparent", boxShadow: "none", zIndex: el === resized ? 1 : 0 };
    slide(
      el,
      x,
      y,
      { ...constant, clipPath: `inset(-${SHADOW}px ${addedWidth - SHADOW}px ${addedHeight - SHADOW}px -${SHADOW}px)` },
      { ...constant, clipPath: `inset(-${SHADOW}px -${SHADOW}px -${SHADOW}px -${SHADOW}px)` },
    );
    el.animate(
      [
        { opacity: 1, transform: `scale(${from.width / to.width}, ${from.height / to.height})` },
        { opacity: 1, transform: "scale(1, 1)" },
      ],
      { ...TIMING, pseudoElement: "::before" },
    );
    if (el === resized) {
      [...el.children]
        .filter((child) => !child.hasAttribute("data-card-header"))
        .forEach((child) => child.animate([{ opacity: 0 }, { opacity: 1 }], TIMING));
    }
  });
}
