import type { PublicationItem } from '../../data/publications';
import {
  apiJson,
  bindDragReorder,
  escapeHtml,
  moveArrayItem,
  slugify,
  splitCommaList,
  splitLines,
  splitParagraphs,
  type AdminContext,
} from './shared';

export function initPublicationsTab(
  ctx: AdminContext,
  initialPublications: PublicationItem[]
): { save: () => Promise<void> } {
  let items = [...initialPublications];
  let originalId = '';
  let isNewItem = false;
  let orderDirty = false;

  const elList = document.getElementById('pb-list');
  const elCountBadge = document.getElementById('tab-pubs-count');
  const elSaveOrderBtn = document.getElementById('pb-save-order-btn') as HTMLButtonElement | null;
  const elViewLink = document.getElementById('pb-view-link') as HTMLAnchorElement | null;

  const elTitle = document.getElementById('pb-title') as HTMLInputElement;
  const elId = document.getElementById('pb-id') as HTMLInputElement;
  const elYear = document.getElementById('pb-year') as HTMLInputElement;
  const elPublishedDate = document.getElementById('pb-date-en') as HTMLInputElement;
  const elPublishedDateJa = document.getElementById('pb-date-ja') as HTMLInputElement;
  const elPublisher = document.getElementById('pb-publisher') as HTMLInputElement;
  const elVenue = document.getElementById('pb-venue') as HTMLInputElement;
  const elVenueFull = document.getElementById('pb-venue-full') as HTMLInputElement;
  const elRole = document.getElementById('pb-role-en') as HTMLInputElement;
  const elRoleJa = document.getElementById('pb-role-ja') as HTMLInputElement;
  const elDoi = document.getElementById('pb-doi') as HTMLInputElement;
  const elUrl = document.getElementById('pb-url') as HTMLInputElement;
  const elUrlLabel = document.getElementById('pb-url-label-en') as HTMLInputElement;
  const elUrlLabelJa = document.getElementById('pb-url-label-ja') as HTMLInputElement;
  const elTags = document.getElementById('pb-tags') as HTMLInputElement;
  const elSummary = document.getElementById('pb-summary-en') as HTMLTextAreaElement;
  const elSummaryJa = document.getElementById('pb-summary-ja') as HTMLTextAreaElement;
  const elAbstract = document.getElementById('pb-abstract-en') as HTMLTextAreaElement;
  const elAbstractJa = document.getElementById('pb-abstract-ja') as HTMLTextAreaElement;
  const elHighlights = document.getElementById('pb-highlights-en') as HTMLTextAreaElement;
  const elHighlightsJa = document.getElementById('pb-highlights-ja') as HTMLTextAreaElement;

  const renderSidebar = () => {
    if (elCountBadge) elCountBadge.textContent = `(${items.length})`;
    if (elSaveOrderBtn) {
      elSaveOrderBtn.classList.toggle('is-dirty', orderDirty);
      elSaveOrderBtn.disabled = !orderDirty;
    }
    if (!elList) return;
    elList.innerHTML = '';

    items.forEach((pub, idx) => {
      const row = document.createElement('div');
      row.className = `sidebar-order-item ${!isNewItem && pub.id === originalId ? 'is-active' : ''}`;
      row.draggable = true;
      row.dataset.dragId = pub.id;

      const grip = document.createElement('span');
      grip.className = 'drag-handle';
      grip.textContent = '⠿';
      grip.title = 'Drag to reorder';

      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'sidebar-order-select';
      selectBtn.innerHTML = `<span class="sp-title">${escapeHtml(pub.title)}</span><span class="sp-meta">#${idx + 1} · ${escapeHtml(pub.venue)} · ${escapeHtml(pub.year)}</span>`;
      selectBtn.addEventListener('click', () => loadItem(pub));

      const arrows = document.createElement('div');
      arrows.className = 'order-arrows';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'order-btn';
      upBtn.textContent = '↑';
      upBtn.disabled = idx === 0;
      upBtn.addEventListener('click', () => {
        if (moveArrayItem(items, idx, -1)) {
          orderDirty = true;
          renderSidebar();
          ctx.setStatus('Publication order updated — click SAVE ORDER to apply.');
        }
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'order-btn';
      downBtn.textContent = '↓';
      downBtn.disabled = idx === items.length - 1;
      downBtn.addEventListener('click', () => {
        if (moveArrayItem(items, idx, 1)) {
          orderDirty = true;
          renderSidebar();
          ctx.setStatus('Publication order updated — click SAVE ORDER to apply.');
        }
      });

      arrows.append(upBtn, downBtn);
      row.append(grip, selectBtn, arrows);
      elList.appendChild(row);
    });
  };

  bindDragReorder(
    elList,
    '.sidebar-order-item',
    () => items,
    (pub) => pub.id,
    (reordered) => {
      items = reordered;
      orderDirty = true;
      renderSidebar();
      ctx.setStatus('Publication order updated — click SAVE ORDER to apply.');
    }
  );

  const loadItem = (pub: PublicationItem) => {
    isNewItem = false;
    originalId = pub.id;
    elTitle.value = pub.title;
    elId.value = pub.id;
    elYear.value = pub.year;
    elPublishedDate.value = pub.publishedDate;
    elPublishedDateJa.value = pub.publishedDateJa || '';
    elPublisher.value = pub.publisher;
    elVenue.value = pub.venue;
    elVenueFull.value = pub.venueFull;
    elRole.value = pub.role;
    elRoleJa.value = pub.roleJa || '';
    elDoi.value = pub.doi || '';
    elUrl.value = pub.url;
    elUrlLabel.value = pub.urlLabel;
    elUrlLabelJa.value = pub.urlLabelJa || '';
    elTags.value = (pub.tags || []).join(', ');
    elSummary.value = pub.summary;
    elSummaryJa.value = pub.summaryJa || '';
    elAbstract.value = (pub.abstract || []).join('\n\n');
    elAbstractJa.value = (pub.abstractJa || []).join('\n\n');
    elHighlights.value = (pub.highlights || []).join('\n');
    elHighlightsJa.value = (pub.highlightsJa || []).join('\n');
    if (elViewLink) elViewLink.href = `/publications/${pub.id}`;
    renderSidebar();
    ctx.setStatus(`Editing publication: ${pub.venue} (${pub.id})`);
  };

  const startNewItem = () => {
    isNewItem = true;
    originalId = '';
    elTitle.value = '';
    elId.value = '';
    elYear.value = String(new Date().getFullYear());
    elPublishedDate.value = '';
    elPublishedDateJa.value = '';
    elPublisher.value = 'IEEE';
    elVenue.value = '';
    elVenueFull.value = '';
    elRole.value = 'Author';
    elRoleJa.value = '著者';
    elDoi.value = '';
    elUrl.value = '';
    elUrlLabel.value = 'READ ON IEEE XPLORE';
    elUrlLabelJa.value = 'IEEE Xploreで論文を読む';
    elTags.value = '';
    elSummary.value = '';
    elSummaryJa.value = '';
    elAbstract.value = '';
    elAbstractJa.value = '';
    elHighlights.value = '';
    elHighlightsJa.value = '';
    if (elViewLink) elViewLink.href = '/publications';
    renderSidebar();
    ctx.setStatus('Drafting new publication — press SAVE PAPER (⌘S) to save to src/data/publications.json');
    elTitle.focus();
  };

  const save = async () => {
    if (!ctx.isDev) return;
    const title = elTitle.value.trim();
    const id = (elId.value.trim() || slugify(title)).toLowerCase();
    if (!title || !id) {
      ctx.setStatus('Enter a publication title and ID before saving.', 'error');
      return;
    }
    elId.value = id;

    const payload = {
      id,
      originalId: isNewItem ? '' : originalId,
      title,
      year: elYear.value.trim() || String(new Date().getFullYear()),
      publishedDate: elPublishedDate.value.trim(),
      publishedDateJa: elPublishedDateJa.value.trim(),
      publisher: elPublisher.value.trim() || 'IEEE',
      venue: elVenue.value.trim(),
      venueFull: elVenueFull.value.trim(),
      role: elRole.value.trim(),
      roleJa: elRoleJa.value.trim(),
      doi: elDoi.value.trim(),
      url: elUrl.value.trim(),
      urlLabel: elUrlLabel.value.trim() || 'READ ON IEEE XPLORE',
      urlLabelJa: elUrlLabelJa.value.trim(),
      tags: splitCommaList(elTags.value),
      summary: elSummary.value.trim(),
      summaryJa: elSummaryJa.value.trim(),
      abstract: splitParagraphs(elAbstract.value),
      abstractJa: splitParagraphs(elAbstractJa.value),
      highlights: splitLines(elHighlights.value),
      highlightsJa: splitLines(elHighlightsJa.value),
    };

    try {
      ctx.setStatus(`Saving ${id} to src/data/publications.json...`);
      const res = await apiJson<{ id: string; publications: PublicationItem[] }>(
        '/__admin-api/publications',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );
      items = res.publications;
      orderDirty = false;
      isNewItem = false;
      originalId = res.id;
      const saved = items.find((p) => p.id === res.id);
      if (saved) loadItem(saved);
      else renderSidebar();
      await ctx.refreshGitStatus(`content(publications): update ${res.id}`);
      ctx.setStatus(`Saved publication "${res.id}" to src/data/publications.json`, 'ok');
    } catch (err) {
      ctx.setStatus(`Publication save error: ${(err as Error).message}`, 'error');
    }
  };

  const saveOrder = async () => {
    if (!ctx.isDev || !orderDirty) return;
    try {
      const res = await apiJson<{ publications: PublicationItem[] }>('/__admin-api/publications', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order: items.map((p) => p.id) }),
      });
      items = res.publications;
      orderDirty = false;
      renderSidebar();
      await ctx.refreshGitStatus('content(publications): reorder papers');
      ctx.setStatus('Saved publication order to src/data/publications.json', 'ok');
    } catch (err) {
      ctx.setStatus(`Order save error: ${(err as Error).message}`, 'error');
    }
  };

  const deleteCurrentItem = async () => {
    if (!ctx.isDev || !originalId) return;
    if (!confirm(`Delete publication "${originalId}" from src/data/publications.json?`)) return;
    try {
      const res = await apiJson<{ publications: PublicationItem[]; deleted: string }>(
        `/__admin-api/publications?id=${encodeURIComponent(originalId)}`,
        { method: 'DELETE' }
      );
      items = res.publications;
      orderDirty = false;
      if (items.length > 0) loadItem(items[0]);
      else startNewItem();
      await ctx.refreshGitStatus(`content(publications): remove ${res.deleted}`);
      ctx.setStatus(`Deleted publication ${res.deleted}`, 'ok');
    } catch (err) {
      ctx.setStatus(`Delete error: ${(err as Error).message}`, 'error');
    }
  };

  elTitle.addEventListener('input', () => {
    if (isNewItem) elId.value = slugify(elTitle.value);
  });

  document.getElementById('pb-new-btn')?.addEventListener('click', startNewItem);
  document.getElementById('pb-save-btn')?.addEventListener('click', save);
  document.getElementById('pb-delete-btn')?.addEventListener('click', deleteCurrentItem);
  elSaveOrderBtn?.addEventListener('click', saveOrder);

  if (items.length > 0) loadItem(items[0]);
  else startNewItem();

  return { save };
}
