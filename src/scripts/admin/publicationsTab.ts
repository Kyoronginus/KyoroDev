import type { PublicationItem } from '../../data/publications';
import {
  apiJson,
  bindDragReorder,
  escapeHtml,
  moveArrayItem,
  slugify,
  splitLines,
  splitParagraphs,
  type AdminContext,
} from './shared';

export function initPublicationsTab(
  ctx: AdminContext,
  initialPublications: PublicationItem[]
): { save: () => Promise<void>; isDirty: () => boolean } {
  let items = [...initialPublications];
  let originalId = '';
  let isNewItem = false;
  let idManuallyEdited = false;
  let orderDirty = false;
  let formDirty = false;
  let previewLang: 'en' | 'ja' = 'en';
  let previewView: 'both' | 'card' | 'detail' = 'both';
  let tagItems: string[] = [];

  const elForm = document.getElementById('pb-editor-form');
  const elPanes = document.getElementById('pb-panes');
  const elList = document.getElementById('pb-list');
  const elCountBadge = document.getElementById('tab-pubs-count');
  const elDirtyPill = document.getElementById('pb-dirty-pill');
  const elJaBadge = document.getElementById('pb-ja-badge');
  const elSaveOrderBtn = document.getElementById('pb-save-order-btn') as HTMLButtonElement | null;
  const elViewLink = document.getElementById('pb-view-link') as HTMLAnchorElement | null;
  const elSidebarSearch = document.getElementById('pb-sidebar-search') as HTMLInputElement | null;
  const elPreviewStage = document.getElementById('pb-preview-stage');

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

  const elTagsChips = document.getElementById('pb-tags-chips');
  const elTagsInput = document.getElementById('pb-tags-input') as HTMLInputElement;
  const elTagsAddBtn = document.getElementById('pb-tags-add-btn');

  const elSummary = document.getElementById('pb-summary-en') as HTMLTextAreaElement;
  const elSummaryJa = document.getElementById('pb-summary-ja') as HTMLTextAreaElement;
  const elAbstract = document.getElementById('pb-abstract-en') as HTMLTextAreaElement;
  const elAbstractJa = document.getElementById('pb-abstract-ja') as HTMLTextAreaElement;
  const elHighlights = document.getElementById('pb-highlights-en') as HTMLTextAreaElement;
  const elHighlightsJa = document.getElementById('pb-highlights-ja') as HTMLTextAreaElement;

  const setDirty = (dirty: boolean) => {
    formDirty = dirty;
    elDirtyPill?.classList.toggle('is-hidden', !dirty && !orderDirty);
    ctx.onDirtyChange?.();
  };

  const setOrderDirty = (dirty: boolean) => {
    orderDirty = dirty;
    elDirtyPill?.classList.toggle('is-hidden', !formDirty && !orderDirty);
    ctx.onDirtyChange?.();
  };

  const syncPaperUrlParam = (paperId: string) => {
    const nextUrl = new URL(window.location.href);
    if (nextUrl.searchParams.get('tab') !== 'publications') return;
    if (paperId) nextUrl.searchParams.set('paper', paperId);
    else nextUrl.searchParams.delete('paper');
    window.history.replaceState({}, '', `${nextUrl.pathname}?${nextUrl.searchParams.toString()}`);
  };

  const syncViewLink = () => {
    if (!elViewLink) return;
    const slug = elId.value.trim();
    elViewLink.href = !isNewItem && slug ? `/publications/${slug}` : '/publications';
  };

  const syncJaBadge = () => {
    if (!elJaBadge) return;
    const hasJa = Boolean(
      elPublishedDateJa.value.trim() ||
        elRoleJa.value.trim() ||
        elUrlLabelJa.value.trim() ||
        elSummaryJa.value.trim() ||
        elAbstractJa.value.trim() ||
        elHighlightsJa.value.trim()
    );
    elJaBadge.textContent = hasJa ? 'JA READY' : 'JA FALLBACK (EN)';
    elJaBadge.classList.toggle('is-ready', hasJa);
  };

  const syncPreview = () => {
    syncJaBadge();
    syncViewLink();
    if (!elPreviewStage) return;

    const useJa = previewLang === 'ja';
    const title = elTitle.value.trim() || 'Untitled Paper';
    const publisher = elPublisher.value.trim() || 'IEEE';
    const venue = elVenue.value.trim() || 'VENUE';
    const venueFull = elVenueFull.value.trim() || 'Full Conference / Journal';
    const year = elYear.value.trim() || String(new Date().getFullYear());
    const role = (useJa && elRoleJa.value.trim()) || elRole.value.trim() || 'Author';
    const pubDate = (useJa && elPublishedDateJa.value.trim()) || elPublishedDate.value.trim() || year;
    const doi = elDoi.value.trim();
    const urlLabel = elUrlLabel.value.trim() || 'READ PAPER';
    const summaryText =
      (useJa && elSummaryJa.value.trim()) || elSummary.value.trim() || 'Paper summary...';
    const abstractParas = splitParagraphs(
      useJa && elAbstractJa.value.trim() ? elAbstractJa.value : elAbstract.value
    );
    const highlightsList = splitLines(
      useJa && elHighlightsJa.value.trim() ? elHighlightsJa.value : elHighlights.value
    );

    const tagsHtml = tagItems.length
      ? `<div class="wk-prev-chips">${tagItems
          .map((t) => `<span class="wk-prev-chip">${escapeHtml(t)}</span>`)
          .join('')}</div>`
      : '';

    const sections: string[] = [];

    if (previewView === 'both' || previewView === 'card') {
      sections.push(`
        <div>
          <div class="wk-prev-block-label">
            <span>HOME CARD PREVIEW (${previewLang.toUpperCase()})</span>
            <span>#${isNewItem ? 1 : items.findIndex((p) => p.id === originalId) + 1}</span>
          </div>
          <div class="wk-prev-detail-card">
            <div class="wk-prev-detail-head">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span class="wk-prev-cat-badge" style="border-color:var(--accent);color:var(--accent);">${escapeHtml(publisher)}</span>
                <span class="wk-prev-chip">${escapeHtml(venue)}</span>
                <span style="font-size:0.72rem;color:var(--text-dim);">${escapeHtml(role)}</span>
              </div>
              <span style="font-size:0.78rem;color:var(--text-muted);">${escapeHtml(year)}</span>
            </div>
            <h3 class="wk-prev-detail-title" style="font-size:1rem;">${escapeHtml(title)}</h3>
            <div style="font-size:0.74rem;color:var(--text-dim);">${escapeHtml(venueFull)}</div>
            <p class="wk-prev-lead">${escapeHtml(summaryText)}</p>
            ${tagsHtml}
            <div style="display:flex;justify-content:flex-end;">
              <span class="wk-prev-details-link">READ ABSTRACT -></span>
            </div>
          </div>
        </div>
      `);
    }

    if (previewView === 'both' || previewView === 'detail') {
      const absHtml = abstractParas.length
        ? abstractParas.map((p) => `<p>${escapeHtml(p)}</p>`).join('')
        : '<p style="color:var(--text-dim);">No abstract paragraphs yet.</p>';

      const bulletsHtml = highlightsList.length
        ? `<div>
             <div class="wk-prev-subhead">KEY CONTRIBUTIONS</div>
             <ul class="wk-prev-bullets">${highlightsList
               .map((h) => `<li>${escapeHtml(h)}</li>`)
               .join('')}</ul>
           </div>`
        : '';

      sections.push(`
        <div>
          <div class="wk-prev-block-label">
            <span>DETAIL PAGE PREVIEW (/publications/${escapeHtml(elId.value.trim() || 'slug')})</span>
            <span>${previewLang.toUpperCase()}</span>
          </div>
          <div class="wk-prev-detail-card">
            <div class="wk-prev-detail-head">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span class="wk-prev-cat-badge" style="border-color:var(--accent);color:var(--accent);">${escapeHtml(publisher)}</span>
                <span class="wk-prev-chip">${escapeHtml(venue)}</span>
                <span style="font-size:0.72rem;color:var(--text-dim);">${escapeHtml(role)}</span>
              </div>
              <span style="font-size:0.74rem;color:var(--text-muted);">${escapeHtml(pubDate)}</span>
            </div>
            <h3 class="wk-prev-detail-title">${escapeHtml(title)}</h3>
            <div style="font-size:0.74rem;color:var(--text-dim);display:flex;gap:10px;flex-wrap:wrap;">
              <span>${escapeHtml(venueFull)}</span>
              ${doi ? `<span>DOI: ${escapeHtml(doi)}</span>` : ''}
            </div>
            <div>
              <div class="wk-prev-subhead">ABSTRACT</div>
              <div class="wk-prev-paragraphs">${absHtml}</div>
            </div>
            ${bulletsHtml}
            ${tagsHtml ? `<div><div class="wk-prev-subhead">KEYWORDS</div>${tagsHtml}</div>` : ''}
            ${elUrl.value.trim() ? `<div style="padding-top:4px;"><span class="badge-btn" style="font-size:0.72rem;padding:4px 10px;">${escapeHtml(urlLabel)} -></span></div>` : ''}
          </div>
        </div>
      `);
    }

    elPreviewStage.innerHTML = sections.join('');
  };

  const renderTagChips = () => {
    if (!elTagsChips) return;
    elTagsChips.innerHTML = '';
    tagItems.forEach((tag, idx) => {
      const chip = document.createElement('span');
      chip.className = 'stack-chip';
      chip.innerHTML = `<span>${escapeHtml(tag)}</span>`;
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'stack-chip-del';
      del.textContent = '×';
      del.addEventListener('click', () => {
        tagItems.splice(idx, 1);
        setDirty(true);
        renderTagChips();
        syncPreview();
      });
      chip.appendChild(del);
      elTagsChips.appendChild(chip);
    });
  };

  const addTagItems = (raw: string) => {
    const parts = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return;
    let added = false;
    const lower = new Set(tagItems.map((t) => t.toLowerCase()));
    parts.forEach((p) => {
      if (!lower.has(p.toLowerCase())) {
        tagItems.push(p);
        lower.add(p.toLowerCase());
        added = true;
      }
    });
    if (added) {
      setDirty(true);
      renderTagChips();
      syncPreview();
    }
  };

  const renderSidebar = () => {
    if (elCountBadge) elCountBadge.textContent = `(${items.length})`;
    if (elSaveOrderBtn) {
      elSaveOrderBtn.classList.toggle('is-dirty', orderDirty);
      elSaveOrderBtn.disabled = !orderDirty;
    }
    elDirtyPill?.classList.toggle('is-hidden', !formDirty && !orderDirty);
    if (!elList) return;
    elList.innerHTML = '';

    const query = (elSidebarSearch?.value || '').trim().toLowerCase();
    const isFiltered = Boolean(query);

    const visible = items
      .map((pub, idx) => ({ pub, idx }))
      .filter(({ pub }) => {
        if (!query) return true;
        return (
          pub.title.toLowerCase().includes(query) ||
          pub.venue.toLowerCase().includes(query) ||
          pub.id.toLowerCase().includes(query) ||
          pub.tags.join(' ').toLowerCase().includes(query)
        );
      });

    if (!visible.length) {
      elList.innerHTML = '<div class="media-empty">No matching publications.</div>';
      return;
    }

    visible.forEach(({ pub, idx }) => {
      const row = document.createElement('div');
      row.className = `sidebar-order-item ${!isNewItem && pub.id === originalId ? 'is-active' : ''}`;
      row.draggable = !isFiltered;
      row.dataset.dragId = pub.id;

      const grip = document.createElement('span');
      grip.className = 'drag-handle';
      grip.textContent = '⠿';
      grip.title = isFiltered ? 'Clear search to drag-reorder' : 'Drag to reorder';

      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'sidebar-order-select';
      selectBtn.innerHTML = `<span class="sp-title">${escapeHtml(pub.title)}</span><span class="sp-meta">#${idx + 1} · ${escapeHtml(pub.venue)} · ${escapeHtml(pub.year)}</span>`;
      selectBtn.addEventListener('click', () => {
        if (formDirty && !confirm('Discard unsaved edits to current publication?')) return;
        loadItem(pub);
      });

      const arrows = document.createElement('div');
      arrows.className = 'order-arrows';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'order-btn';
      upBtn.textContent = '↑';
      upBtn.disabled = isFiltered || idx === 0;
      upBtn.addEventListener('click', () => {
        if (moveArrayItem(items, idx, -1)) {
          setOrderDirty(true);
          renderSidebar();
          syncPreview();
          ctx.setStatus('Publication order updated — click SAVE ORDER to apply.');
        }
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'order-btn';
      downBtn.textContent = '↓';
      downBtn.disabled = isFiltered || idx === items.length - 1;
      downBtn.addEventListener('click', () => {
        if (moveArrayItem(items, idx, 1)) {
          setOrderDirty(true);
          renderSidebar();
          syncPreview();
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
      setOrderDirty(true);
      renderSidebar();
      syncPreview();
      ctx.setStatus('Publication order updated — click SAVE ORDER to apply.');
    }
  );

  const loadItem = (pub: PublicationItem) => {
    isNewItem = false;
    idManuallyEdited = false;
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
    tagItems = [...(pub.tags || [])];
    elSummary.value = pub.summary;
    elSummaryJa.value = pub.summaryJa || '';
    elAbstract.value = (pub.abstract || []).join('\n\n');
    elAbstractJa.value = (pub.abstractJa || []).join('\n\n');
    elHighlights.value = (pub.highlights || []).join('\n');
    elHighlightsJa.value = (pub.highlightsJa || []).join('\n');

    setDirty(false);
    renderTagChips();
    renderSidebar();
    syncPreview();
    syncPaperUrlParam(pub.id);
    ctx.setStatus(`Editing publication: ${pub.venue} (${pub.id})`);
  };

  const startNewItem = () => {
    if (formDirty && !confirm('Discard unsaved edits to current publication?')) return;
    isNewItem = true;
    idManuallyEdited = false;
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
    tagItems = [];
    elSummary.value = '';
    elSummaryJa.value = '';
    elAbstract.value = '';
    elAbstractJa.value = '';
    elHighlights.value = '';
    elHighlightsJa.value = '';

    setDirty(false);
    renderTagChips();
    renderSidebar();
    syncPreview();
    ctx.setStatus('Drafting new publication — press SAVE PAPER (⌘S) to save to src/data/publications.json');
    elTitle.focus();
  };

  const duplicateCurrentItem = () => {
    if (formDirty && !confirm('Duplicate current draft into a new publication?')) return;
    const srcTitle = elTitle.value.trim() || 'Untitled Paper';
    const baseId = (elId.value.trim() || slugify(srcTitle) || 'paper') + '-copy';
    const existingIds = new Set(items.map((p) => p.id));
    let candidate = baseId;
    let n = 2;
    while (existingIds.has(candidate)) {
      candidate = `${baseId}-${n++}`;
    }

    isNewItem = true;
    idManuallyEdited = true;
    originalId = '';
    elTitle.value = `${srcTitle} (Copy)`;
    elId.value = candidate;
    setDirty(true);
    renderSidebar();
    syncPreview();
    ctx.setStatus(`Duplicated into draft "${candidate}" — click SAVE PAPER (⌘S) to create.`);
  };

  const refreshFromDisk = async (preferredId?: string) => {
    if (!ctx.isDev) return;
    try {
      const res = await apiJson<{ publications: PublicationItem[] }>('/__admin-api/publications');
      if (!Array.isArray(res.publications) || formDirty || orderDirty) return;
      items = res.publications;
      const targetId = preferredId || originalId;
      const matched = targetId ? items.find((p) => p.id === targetId) : items[0];
      if (matched) loadItem(matched);
      else renderSidebar();
    } catch {
      // Ignore
    }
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

    if (elTagsInput?.value.trim()) {
      addTagItems(elTagsInput.value);
      elTagsInput.value = '';
    }

    const orderToPreserve = orderDirty
      ? isNewItem
        ? [id, ...items.map((p) => p.id)]
        : items.map((p) => p.id).map((pid) => (pid === originalId ? id : pid))
      : undefined;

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
      tags: tagItems,
      summary: elSummary.value.trim(),
      summaryJa: elSummaryJa.value.trim(),
      abstract: splitParagraphs(elAbstract.value),
      abstractJa: splitParagraphs(elAbstractJa.value),
      highlights: splitLines(elHighlights.value),
      highlightsJa: splitLines(elHighlightsJa.value),
      ...(orderToPreserve ? { order: orderToPreserve } : {}),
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
      setOrderDirty(false);
      isNewItem = false;
      idManuallyEdited = false;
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
      setOrderDirty(false);
      renderSidebar();
      syncPreview();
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
      setOrderDirty(false);
      setDirty(false);
      if (items.length > 0) loadItem(items[0]);
      else startNewItem();
      await ctx.refreshGitStatus(`content(publications): remove ${res.deleted}`);
      ctx.setStatus(`Deleted publication ${res.deleted}`, 'ok');
    } catch (err) {
      ctx.setStatus(`Delete error: ${(err as Error).message}`, 'error');
    }
  };

  elTitle.addEventListener('input', () => {
    if (isNewItem && !idManuallyEdited) elId.value = slugify(elTitle.value);
    setDirty(true);
    syncPreview();
  });

  elId.addEventListener('input', () => {
    if (isNewItem) idManuallyEdited = Boolean(elId.value.trim());
    setDirty(true);
    syncPreview();
  });

  [
    elYear,
    elPublishedDate,
    elPublishedDateJa,
    elPublisher,
    elVenue,
    elVenueFull,
    elRole,
    elRoleJa,
    elDoi,
    elUrl,
    elUrlLabel,
    elUrlLabelJa,
    elSummary,
    elSummaryJa,
    elAbstract,
    elAbstractJa,
    elHighlights,
    elHighlightsJa,
  ].forEach((el) =>
    el.addEventListener('input', () => {
      setDirty(true);
      syncPreview();
    })
  );

  elTagsAddBtn?.addEventListener('click', () => {
    if (!elTagsInput) return;
    addTagItems(elTagsInput.value);
    elTagsInput.value = '';
    elTagsInput.focus();
  });

  elTagsInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTagItems(elTagsInput.value);
      elTagsInput.value = '';
    }
  });

  const paneBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-pb-pane-mode]')
  );
  paneBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.pbPaneMode || 'split';
      paneBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      elPanes?.setAttribute('data-mode', mode);
    });
  });

  const copyLangBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-pb-lang-mode]')
  );
  const prevLangBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-pb-preview-lang]')
  );
  const prevViewBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-pb-preview-view]')
  );

  const setPreviewLang = (lang: 'en' | 'ja') => {
    previewLang = lang;
    prevLangBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.pbPreviewLang === lang));
    syncPreview();
  };

  copyLangBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn.dataset.pbLangMode as 'en' | 'ja' | 'both') || 'both';
      copyLangBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.pbLangMode === mode));
      elForm?.setAttribute('data-pb-lang-view', mode);
      if (mode === 'en' || mode === 'ja') setPreviewLang(mode);
    });
  });

  prevLangBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setPreviewLang((btn.dataset.pbPreviewLang as 'en' | 'ja') || 'en');
    });
  });

  prevViewBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      previewView = (btn.dataset.pbPreviewView as 'both' | 'card' | 'detail') || 'both';
      prevViewBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      syncPreview();
    });
  });

  document.getElementById('pb-copy-en-ja-btn')?.addEventListener('click', () => {
    if (!elPublishedDateJa.value.trim()) elPublishedDateJa.value = elPublishedDate.value.trim();
    if (!elRoleJa.value.trim()) elRoleJa.value = elRole.value.trim();
    if (!elUrlLabelJa.value.trim()) elUrlLabelJa.value = elUrlLabel.value.trim();
    if (!elSummaryJa.value.trim()) elSummaryJa.value = elSummary.value.trim();
    if (!elAbstractJa.value.trim()) elAbstractJa.value = elAbstract.value;
    if (!elHighlightsJa.value.trim()) elHighlightsJa.value = elHighlights.value;
    setDirty(true);
    syncPreview();
    ctx.setStatus('Copied EN fields into empty JA fields.', 'ok');
  });

  elSidebarSearch?.addEventListener('input', renderSidebar);
  document.getElementById('pb-new-btn')?.addEventListener('click', startNewItem);
  document.getElementById('pb-dup-btn')?.addEventListener('click', duplicateCurrentItem);
  document.getElementById('pb-save-btn')?.addEventListener('click', save);
  document.getElementById('pb-delete-btn')?.addEventListener('click', deleteCurrentItem);
  elSaveOrderBtn?.addEventListener('click', saveOrder);

  const params = new URLSearchParams(window.location.search);
  const requestedPaper = params.get('paper');
  const initialTarget = requestedPaper ? items.find((p) => p.id === requestedPaper) : items[0];
  if (initialTarget) loadItem(initialTarget);
  else startNewItem();

  refreshFromDisk(requestedPaper || undefined);

  return {
    save,
    isDirty: () => formDirty || orderDirty,
  };
}
