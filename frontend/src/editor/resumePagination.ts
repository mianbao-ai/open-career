export const RESUME_PAGE_BREAK_CLASS = 'resume-page-break';

const SKIP_SELECTOR = [
  `.${RESUME_PAGE_BREAK_CLASS}`,
  '.resume-entry-add-line',
  '.resume-new-section-divider',
  '.resume-entry-toolbar',
  '.resume-entry-draft-delete',
  '.resume-contact-add',
  '.resume-contact-actions',
  '.resume-contact-remove',
  '.resume-sidebar',
  '.resume-document-sidebar',
].join(',');

const GRID_SELECTOR = '.resume-card-grid, .resume-compact-grid, .resume-expertise-grid';

const isSkippable = (element: HTMLElement) => {
  if (element.matches(SKIP_SELECTOR)) return true;
  const style = getComputedStyle(element);
  if (style.position === 'absolute' || style.position === 'fixed') return true;
  if (style.display === 'none') return true;
  return element.getBoundingClientRect().height < 1;
};

const collectPaginationBlocks = (root: HTMLElement): HTMLElement[] => {
  const blocks: HTMLElement[] = [];

  const visit = (parent: HTMLElement) => {
    for (const child of Array.from(parent.children)) {
      if (!(child instanceof HTMLElement)) continue;
      if (isSkippable(child)) continue;
      if (child.tagName === 'SECTION' || child.matches(GRID_SELECTOR) || child.classList.contains('resume-main') || child.classList.contains('resume-sidebar-layout') || child.classList.contains('resume-document-main')) {
        visit(child);
        continue;
      }
      blocks.push(child);
    }
  };

  visit(root);
  return blocks;
};

const blockSize = (block: HTMLElement, scale: number) => {
  const style = getComputedStyle(block);
  let marginTop = parseFloat(style.marginTop) || 0;
  const marginBottom = parseFloat(style.marginBottom) || 0;
  const parent = block.parentElement;
  if (parent && (parent.tagName === 'SECTION' || parent.matches(GRID_SELECTOR)) && parent.firstElementChild === block) {
    marginTop += parseFloat(getComputedStyle(parent).marginTop) || 0;
  }
  return {
    height: block.getBoundingClientRect().height / scale,
    marginTop,
    marginBottom,
  };
};

const breakTarget = (block: HTMLElement, index: number, blocks: HTMLElement[]) => {
  const previous = blocks[index - 1];
  if (previous?.tagName === 'H2' && previous.parentElement === block.parentElement) {
    return previous;
  }
  return block;
};

const existingBreaksMatch = (
  flow: HTMLElement,
  plan: Array<{ before: HTMLElement; height: number }>,
  scale: number,
) => {
  const existing = Array.from(flow.querySelectorAll(`.${RESUME_PAGE_BREAK_CLASS}`));
  if (existing.length !== plan.length) return false;
  return plan.every((item, index) => {
    const spacer = existing[index];
    return spacer.nextElementSibling === item.before
      && Math.abs(spacer.getBoundingClientRect().height / scale - item.height) < 1;
  });
};

export const paginateResumeFlow = (
  flow: HTMLElement,
  pageHeight: number,
  gap: number,
): number => {
  const style = getComputedStyle(flow);
  const scale = flow.getBoundingClientRect().width / flow.offsetWidth || 1;
  const paddingTop = parseFloat(style.paddingTop) || 0;
  const paddingBottom = parseFloat(style.paddingBottom) || 0;
  const innerHeight = pageHeight - paddingTop - paddingBottom;
  if (innerHeight <= 1) return 1;

  const blocks = collectPaginationBlocks(flow);
  const plan: Array<{ before: HTMLElement; height: number }> = [];
  let used = 0;
  let pages = 1;

  blocks.forEach((block, index) => {
    const { height, marginTop, marginBottom } = blockSize(block, scale);
    const needed = marginTop + height + marginBottom;
    if (needed <= 0) return;

    if (used > 0 && used + needed > innerHeight + 0.5) {
      const target = breakTarget(block, index, blocks);
      let usedOnCurrentPage = used;
      if (target !== block) {
        const heading = blockSize(target, scale);
        usedOnCurrentPage = Math.max(0, used - (heading.marginTop + heading.height + heading.marginBottom));
      }
      plan.push({
        before: target,
        height: Math.round(Math.max(0, innerHeight - usedOnCurrentPage) + paddingBottom + gap + paddingTop),
      });
      pages += 1;
      used = used - usedOnCurrentPage;
    }

    used += needed;
    if (used > innerHeight + 0.5) {
      const extra = Math.ceil(used / innerHeight) - 1;
      pages += extra;
      used -= extra * innerHeight;
    }
  });

  const uniquePlan = plan.filter((item, index) => (
    plan.findIndex((candidate) => candidate.before === item.before) === index
  ));

  if (!existingBreaksMatch(flow, uniquePlan, scale)) {
    flow.querySelectorAll(`.${RESUME_PAGE_BREAK_CLASS}`).forEach((node) => node.remove());
    uniquePlan.forEach((item) => {
      const spacer = document.createElement('div');
      spacer.className = RESUME_PAGE_BREAK_CLASS;
      spacer.setAttribute('aria-hidden', 'true');
      spacer.style.height = `${Math.max(0, item.height)}px`;
      item.before.parentElement?.insertBefore(spacer, item.before);
    });
  }

  return Math.max(1, pages);
};
