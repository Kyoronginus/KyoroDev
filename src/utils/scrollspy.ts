// View-Transition-safe port of Kyororoom/src/utils/scrollspy.ts
let currentScrollHandler: (() => void) | null = null;

export function setupScrollspy() {
  if (currentScrollHandler) {
    window.removeEventListener('scroll', currentScrollHandler);
    currentScrollHandler = null;
  }

  const navLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('.nav-links a'));
  if (!navLinks.length) return;

  const trackedSections = navLinks
    .map((link) => {
      const href = link.getAttribute('href') || '';
      const id = href.startsWith('#') ? href.slice(1) : '';
      const element = id ? document.getElementById(id) : null;
      return { id, element, link };
    })
    .filter((item): item is { id: string; element: HTMLElement; link: HTMLAnchorElement } =>
      Boolean(item.element)
    );

  if (!trackedSections.length) return;

  const onScroll = () => {
    const scrollY = window.scrollY;
    const windowHeight = window.innerHeight;
    const documentHeight = document.documentElement.scrollHeight;

    let activeId = '';

    const contactSection = trackedSections.find((s) => s.id === 'contact');
    const contactRect = contactSection ? contactSection.element.getBoundingClientRect() : null;

    if (
      scrollY + windowHeight >= documentHeight - 60 &&
      contactRect &&
      contactRect.top <= windowHeight * 0.5
    ) {
      activeId = 'contact';
    } else {
      const triggerY = 200;
      trackedSections.forEach(({ id, element }) => {
        const rect = element.getBoundingClientRect();
        if (rect.top <= triggerY && rect.bottom > triggerY) {
          activeId = id;
        }
      });
    }

    trackedSections.forEach(({ id, link }) => {
      link.classList.toggle('active', id === activeId);
    });
  };

  currentScrollHandler = onScroll;
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
}
