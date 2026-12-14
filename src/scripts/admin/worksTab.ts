import type { ProjectGalleryItem, ProjectItem } from '../../data/projects';
import {
  apiJson,
  bindDragReorder,
  bindFileDropTarget,
  escapeHtml,
  formatBytes,
  isSafeMediaUrl,
  moveArrayItem,
  slugify,
  splitLines,
  splitParagraphs,
  uploadBinaryAsset,
  type AdminContext,
  type MediaAsset,
} from './shared';

export interface WorksTabOptions {
  homeLimit?: number;
}

const STACK_SUGGESTIONS = [
  'TypeScript',
  'Rust',
  'Astro',
  'React',
  'Three.js',
  'WebGL',
  'SwiftUI',
  'Tauri v2',
  'Firebase',
  'CoreML',
  'Vision',
  'Docker',
];

export function initWorksTab(
  ctx: AdminContext,
  initialWorks: ProjectItem[],
  options: WorksTabOptions = {}
): { save: () => Promise<void>; setHomeLimit: (limit: number) => void; isDirty: () => boolean } {
  let works = [...initialWorks];
  let homeLimit = Math.max(1, options.homeLimit ?? 6);
  let mediaFiles: MediaAsset[] = [];
  let mediaFilter: 'all' | 'projects' | 'banners' = 'all';
  let sidebarCatFilter: 'all' | 'web' | 'app' | 'game' = 'all';
  let originalId = '';
  let isNewWork = false;
  let idManuallyEdited = false;
  let orderDirty = false;
  let formDirty = false;
  let previewLang: 'en' | 'ja' = 'en';
  let previewView: 'both' | 'home' | 'detail' = 'both';
  let stackItems: string[] = [];
  let galleryItems: ProjectGalleryItem[] = [];

  const elForm = document.getElementById('wk-editor-form');
  const elPanes = document.getElementById('wk-panes');
  const elList = document.getElementById('wk-list');
  const elCountBadge = document.getElementById('tab-works-count');
  const elHomeNote = document.getElementById('wk-home-note');
  const elHomeSlotBadge = document.getElementById('wk-home-slot-badge');
  const elDirtyPill = document.getElementById('wk-dirty-pill');
  const elSaveOrderBtn = document.getElementById('wk-save-order-btn') as HTMLButtonElement | null;
  const elViewLink = document.getElementById('wk-view-link') as HTMLAnchorElement | null;
  const elSidebarSearch = document.getElementById('wk-sidebar-search') as HTMLInputElement | null;

  const elTitle = document.getElementById('wk-title') as HTMLInputElement;
  const elTitleJa = document.getElementById('wk-title-ja') as HTMLInputElement;
  const elId = document.getElementById('wk-id') as HTMLInputElement;
  const elCategory = document.getElementById('wk-category') as HTMLSelectElement;
  const elYear = document.getElementById('wk-year') as HTMLInputElement;
  const elPreviewMode = document.getElementById('wk-preview-mode') as HTMLSelectElement;
  const elCoverFit = document.getElementById('wk-cover-fit') as HTMLSelectElement;
  const elAccent = document.getElementById('wk-accent') as HTMLInputElement;
  const elAccentColor = document.getElementById('wk-accent-picker') as HTMLInputElement;
  const elLinkLabel = document.getElementById('wk-link-label') as HTMLInputElement;
  const elLiveUrl = document.getElementById('wk-live-url') as HTMLInputElement;
  const elRepoUrl = document.getElementById('wk-repo-url') as HTMLInputElement;

  const elStackChips = document.getElementById('wk-stack-chips');
  const elStackInput = document.getElementById('wk-stack-input') as HTMLInputElement;
  const elStackAddBtn = document.getElementById('wk-stack-add-btn');
  const elStackSuggestions = document.getElementById('wk-stack-suggestions');

  const elCoverDropzone = document.getElementById('wk-cover-dropzone');
  const elCoverThumb = document.getElementById('wk-cover-thumb');
  const elCover = document.getElementById('wk-cover') as HTMLInputElement;
  const elCoverAlt = document.getElementById('wk-cover-alt') as HTMLInputElement;
  const elCoverClearBtn = document.getElementById('wk-cover-clear-btn');
  const elCoverFile = document.getElementById('wk-cover-file') as HTMLInputElement;
  const elCoverUploadBtn = document.getElementById('wk-cover-upload-btn');

  const elToolbarMediaBtn = document.getElementById('wk-toolbar-media-btn');
  const elMediaToggleBtn = document.getElementById('wk-media-toggle-btn');
  const elMediaCount = document.getElementById('wk-media-count');
  const elMediaDrawer = document.getElementById('wk-media-drawer');
  const elLibDropzone = document.getElementById('wk-lib-dropzone');
  const elMediaUrlInput = document.getElementById('wk-media-url-input') as HTMLInputElement | null;
  const elMediaAltInput = document.getElementById('wk-media-alt-input') as HTMLInputElement | null;
  const elMediaUrlCoverBtn = document.getElementById('wk-media-url-cover-btn');
  const elMediaUrlScreenBtn = document.getElementById('wk-media-url-screen-btn');
  const elMediaGrid = document.getElementById('wk-media-grid');

  const elGalleryDropzone = document.getElementById('wk-gallery-dropzone');
  const elGalleryUploadBtn = document.getElementById('wk-gallery-upload-btn');
  const elGalleryAddUrlBtn = document.getElementById('wk-gallery-add-url-btn');
  const elGalleryFile = document.getElementById('wk-gallery-file') as HTMLInputElement;
  const elGalleryList = document.getElementById('wk-gallery-list');

  const elSummary = document.getElementById('wk-summary') as HTMLInputElement;
  const elSummaryJa = document.getElementById('wk-summary-ja') as HTMLInputElement;
  const elDescEn = document.getElementById('wk-desc-en') as HTMLTextAreaElement;
  const elDescJa = document.getElementById('wk-desc-ja') as HTMLTextAreaElement;
  const elHighlightsEn = document.getElementById('wk-highlights-en') as HTMLTextAreaElement;
  const elHighlightsJa = document.getElementById('wk-highlights-ja') as HTMLTextAreaElement;

  const elJaBadge = document.getElementById('wk-ja-badge');
  const elPreviewStage = document.getElementById('wk-preview-stage');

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

  const syncWorkUrlParam = (workId: string) => {
    const nextUrl = new URL(window.location.href);
    if (nextUrl.searchParams.get('tab') !== 'works') return;
    if (workId) nextUrl.searchParams.set('work', workId);
    else nextUrl.searchParams.delete('work');
    window.history.replaceState({}, '', `${nextUrl.pathname}?${nextUrl.searchParams.toString()}`);
  };

  const syncHomeNote = () => {
    if (elHomeNote) {
      elHomeNote.textContent = `Top ${homeLimit} appear on Home · drag sidebar cards or use ↑↓ to reorder.`;
    }
    if (elHomeSlotBadge) {
      if (isNewWork) {
        elHomeSlotBadge.textContent = 'NEW WORK (INSERTED AT #1 ON SAVE)';
      } else {
        const idx = works.findIndex((w) => w.id === originalId);
        if (idx >= 0) {
          elHomeSlotBadge.textContent =
            idx < homeLimit
              ? `POSITION #${idx + 1} · VISIBLE ON HOME`
              : `POSITION #${idx + 1} · ARCHIVE ONLY (/works)`;
        }
      }
    }
  };

  const syncJaBadge = () => {
    if (!elJaBadge) return;
    const hasJa = Boolean(
      elTitleJa?.value.trim() ||
        elSummaryJa.value.trim() ||
        elDescJa.value.trim() ||
        elHighlightsJa.value.trim()
    );
    elJaBadge.textContent = hasJa ? 'JA READY' : 'JA FALLBACK (EN)';
    elJaBadge.classList.toggle('is-ready', hasJa);
  };

  const syncCoverThumb = () => {
    const url = elCover.value.trim();
    if (!elCoverThumb) return;
    if (url && isSafeMediaUrl(url)) {
      elCoverThumb.classList.remove('is-empty');
      elCoverThumb.innerHTML = `<img src="${escapeHtml(url)}" alt="Cover preview" />`;
    } else {
      elCoverThumb.classList.add('is-empty');
      elCoverThumb.innerHTML = '<span>DROP IMG</span>';
    }
  };

  const syncViewLink = () => {
    if (!elViewLink) return;
    const slug = elId.value.trim();
    elViewLink.href = !isNewWork && slug ? `/works/${slug}` : '/works';
  };

  const syncPreview = () => {
    syncCoverThumb();
    syncJaBadge();
    syncHomeNote();
    syncViewLink();
    if (!elPreviewStage) return;

    const useJa = previewLang === 'ja';
    const title = (useJa && elTitleJa?.value.trim()) || elTitle.value.trim() || 'Untitled Project';
    const cat = (elCategory.value || 'web').toUpperCase();
    const year = elYear.value.trim() || String(new Date().getFullYear());
    const accent = /^#[0-9a-fA-F]{3,8}$/.test(elAccent.value.trim())
      ? elAccent.value.trim()
      : '#37c13e';
    const previewMode = elPreviewMode.value || 'cover';
    const coverFit = elCoverFit.value;
    const cover = elCover.value.trim();
    const firstGallery = galleryItems.find((g) => g.src.trim())?.src.trim() || '';
    const isDual = previewMode === 'dual' && Boolean(firstGallery);

    const summaryText =
      (useJa ? elSummaryJa.value.trim() : '') || elSummary.value.trim() || 'Project summary...';
    const descParas = splitParagraphs(useJa && elDescJa.value.trim() ? elDescJa.value : elDescEn.value);
    const highlightsList = splitLines(
      useJa && elHighlightsJa.value.trim() ? elHighlightsJa.value : elHighlightsEn.value
    );

    const coverFrameClass = previewMode === 'contain-light' ? 'is-light-frame' : '';
    const imgClass =
      previewMode === 'contain-light'
        ? 'wk-prev-img is-contain'
        : previewMode === 'focus-mid'
          ? 'wk-prev-img is-focus-mid'
          : 'wk-prev-img';

    const mediaHtml = isDual
      ? `<div class="wk-prev-dual">
           <img src="${escapeHtml(cover)}" alt="" />
           <img src="${escapeHtml(firstGallery)}" alt="" />
         </div>`
      : isSafeMediaUrl(cover)
        ? `<img src="${escapeHtml(cover)}" alt="" class="${imgClass}" />`
        : `<div style="display:flex;height:100%;align-items:center;justify-content:center;font-size:0.7rem;color:var(--text-dim);">NO COVER</div>`;

    const currentIdx = isNewWork ? 0 : works.findIndex((w) => w.id === originalId);
    const inHome = currentIdx >= 0 && currentIdx < homeLimit;
    const slotText = isNewWork
      ? '#1 · WILL SHOW ON HOME'
      : `#${currentIdx + 1} OF ${works.length} · ${inHome ? 'VISIBLE ON HOME' : '/works ARCHIVE ONLY'}`;

    const sections: string[] = [];

    if (previewView === 'both' || previewView === 'home') {
      sections.push(`
        <div>
          <div class="wk-prev-block-label">
            <span>HOME ROW PREVIEW (${previewLang.toUpperCase()})</span>
            <span class="wk-slot-pill ${inHome ? 'is-home' : ''}">${slotText}</span>
          </div>
          <div class="wk-prev-row" style="--row-accent: ${escapeHtml(accent)};">
            <div>
              <div class="wk-prev-title">${escapeHtml(title)}</div>
              <div class="wk-prev-meta">${escapeHtml(cat)} · ${escapeHtml(year)}</div>
            </div>
            <div>
              <p class="wk-prev-desc">${escapeHtml(descParas[0] || summaryText)}</p>
              <div class="wk-prev-stack">Stack — ${escapeHtml(stackItems.join(' · ') || '—')}</div>
            </div>
            <div class="wk-prev-col-media">
              <div class="wk-prev-frame ${coverFrameClass}">${mediaHtml}</div>
              <span class="wk-prev-details-link">DETAILS -></span>
            </div>
          </div>
        </div>
      `);
    }

    if (previewView === 'both' || previewView === 'detail') {
      const validGallery = galleryItems.filter((g) => isSafeMediaUrl(g.src));
      const detailHeroHtml = isSafeMediaUrl(cover)
        ? `<div class="wk-prev-detail-hero ${coverFrameClass}"><img src="${escapeHtml(cover)}" alt="" style="${
            coverFit === 'contain' ? 'object-fit:contain;' : coverFit === 'cover' ? 'object-fit:cover;' : ''
          }" /></div>`
        : '';

      const paraHtml = descParas.length
        ? descParas.map((p) => `<p>${escapeHtml(p)}</p>`).join('')
        : `<p style="color:var(--text-dim);">No description paragraphs yet.</p>`;

      const bulletsHtml = highlightsList.length
        ? `<div>
             <div class="wk-prev-subhead">KEY DETAILS</div>
             <ul class="wk-prev-bullets">${highlightsList.map((h) => `<li>${escapeHtml(h)}</li>`).join('')}</ul>
           </div>`
        : '';

      const stackHtml = stackItems.length
        ? `<div>
             <div class="wk-prev-subhead">TECH STACK</div>
             <div class="wk-prev-chips">${stackItems.map((s) => `<span class="wk-prev-chip">${escapeHtml(s)}</span>`).join('')}</div>
           </div>`
        : '';

      const linksHtml =
        elLiveUrl.value.trim() || elRepoUrl.value.trim()
          ? `<div style="display:flex;gap:8px;flex-wrap:wrap;padding-top:4px;">
               ${elLiveUrl.value.trim() ? `<span class="badge-btn" style="font-size:0.72rem;padding:4px 10px;">OPEN LIVE SITE -></span>` : ''}
               ${elRepoUrl.value.trim() ? `<span class="badge-btn" style="font-size:0.72rem;padding:4px 10px;">GITHUB REPO -></span>` : ''}
             </div>`
          : '';

      const galHtml = validGallery.length
        ? `<div>
             <div class="wk-prev-subhead">ADDITIONAL SCREENS (${validGallery.length})</div>
             <div class="wk-prev-gal-grid">
               ${validGallery
                 .map(
                   (g) => `<div class="wk-prev-gal-item">
                     <img src="${escapeHtml(g.src)}" alt="${escapeHtml(g.alt)}" />
                     <span class="wk-prev-gal-cap">${escapeHtml(g.alt || 'Screen')}</span>
                   </div>`
                 )
                 .join('')}
             </div>
           </div>`
        : '';

      const rawTitleUrl = elLiveUrl.value.trim() || elRepoUrl.value.trim();
      const previewTitleHtml = /^https?:\/\//i.test(rawTitleUrl)
        ? `${escapeHtml(title)} <span style="font-size:0.75em;color:var(--text-muted);">-></span>`
        : escapeHtml(title);

      sections.push(`
        <div>
          <div class="wk-prev-block-label">
            <span>DETAIL PAGE PREVIEW (/works/${escapeHtml(elId.value.trim() || 'slug')})</span>
            <span>${previewLang.toUpperCase()}</span>
          </div>
          <div class="wk-prev-detail-card">
            ${detailHeroHtml}
            <div class="wk-prev-detail-head">
              <h3 class="wk-prev-detail-title">${previewTitleHtml}</h3>
              <span class="wk-prev-cat-badge" style="border-color:${escapeHtml(accent)};color:${escapeHtml(accent)};">
                ${escapeHtml(cat)} · ${escapeHtml(year)}
              </span>
            </div>
            <p class="wk-prev-lead">${escapeHtml(summaryText)}</p>
            <div class="wk-prev-paragraphs">${paraHtml}</div>
            ${bulletsHtml}
            ${stackHtml}
            ${linksHtml}
            ${galHtml}
          </div>
        </div>
      `);
    }

    elPreviewStage.innerHTML = sections.join('');
  };

  const renderStackChips = () => {
    if (elStackChips) {
      elStackChips.innerHTML = '';
      stackItems.forEach((tech, idx) => {
        const chip = document.createElement('span');
        chip.className = 'stack-chip';
        chip.innerHTML = `<span>${escapeHtml(tech)}</span>`;
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'stack-chip-del';
        del.textContent = '×';
        del.title = `Remove ${tech}`;
        del.addEventListener('click', () => {
          stackItems.splice(idx, 1);
          setDirty(true);
          renderStackChips();
          syncPreview();
        });
        chip.appendChild(del);
        elStackChips.appendChild(chip);
      });
    }

    if (elStackSuggestions) {
      const existingLower = new Set(stackItems.map((s) => s.toLowerCase()));
      elStackSuggestions.innerHTML = '';
      STACK_SUGGESTIONS.forEach((s) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'stack-sugg-btn';
        btn.textContent = `+ ${s}`;
        btn.disabled = existingLower.has(s.toLowerCase());
        btn.addEventListener('click', () => addStackItem(s));
        elStackSuggestions.appendChild(btn);
      });
    }
  };

  const addStackItem = (raw: string) => {
    const parts = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return;
    let added = false;
    const existingLower = new Set(stackItems.map((s) => s.toLowerCase()));
    parts.forEach((p) => {
      if (!existingLower.has(p.toLowerCase())) {
        stackItems.push(p);
        existingLower.add(p.toLowerCase());
        added = true;
      }
    });
    if (added) {
      setDirty(true);
      renderStackChips();
      syncPreview();
    }
  };

  const renderGalleryCards = () => {
    if (!elGalleryList) return;
    elGalleryList.innerHTML = '';
    if (!galleryItems.length) {
      elGalleryList.innerHTML =
        '<div class="media-empty">No additional screens yet. Drop, paste, or click "+ ADD URL SLOT" above.</div>';
      return;
    }

    const isDual = elPreviewMode.value === 'dual';

    galleryItems.forEach((item, idx) => {
      const card = document.createElement('div');
      card.className = 'wk-gal-card';
      card.draggable = true;
      card.dataset.dragId = String(idx);

      const grip = document.createElement('span');
      grip.className = 'drag-handle';
      grip.textContent = '⠿';
      grip.title = 'Drag screen to reorder';

      const thumb = document.createElement('div');
      thumb.className = 'wk-gal-thumb';
      thumb.innerHTML = isSafeMediaUrl(item.src)
        ? `<img src="${escapeHtml(item.src)}" alt="${escapeHtml(item.alt)}" loading="lazy" />`
        : '<span>URL</span>';

      const inputs = document.createElement('div');
      inputs.className = 'wk-gal-inputs';

      const srcInput = document.createElement('input');
      srcInput.type = 'text';
      srcInput.placeholder = '/assets/projects/...';
      srcInput.value = item.src;
      srcInput.addEventListener('input', () => {
        galleryItems[idx].src = srcInput.value.trim();
        thumb.innerHTML = isSafeMediaUrl(galleryItems[idx].src)
          ? `<img src="${escapeHtml(galleryItems[idx].src)}" alt="" loading="lazy" />`
          : '<span>URL</span>';
        setDirty(true);
        syncPreview();
      });

      const altInput = document.createElement('input');
      altInput.type = 'text';
      altInput.placeholder = 'Caption / alt text...';
      altInput.value = item.alt;
      altInput.addEventListener('input', () => {
        galleryItems[idx].alt = altInput.value;
        setDirty(true);
        syncPreview();
      });

      inputs.append(srcInput, altInput);

      const actions = document.createElement('div');
      actions.className = 'wk-gal-actions';

      if (isDual && idx === 0) {
        const badge = document.createElement('span');
        badge.className = 'wk-dual-badge';
        badge.textContent = 'DUAL RIGHT';
        actions.appendChild(badge);
      }

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'order-btn';
      upBtn.textContent = '↑';
      upBtn.disabled = idx === 0;
      upBtn.addEventListener('click', () => {
        if (moveArrayItem(galleryItems, idx, -1)) {
          setDirty(true);
          renderGalleryCards();
          syncPreview();
        }
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'order-btn';
      downBtn.textContent = '↓';
      downBtn.disabled = idx === galleryItems.length - 1;
      downBtn.addEventListener('click', () => {
        if (moveArrayItem(galleryItems, idx, 1)) {
          setDirty(true);
          renderGalleryCards();
          syncPreview();
        }
      });

      const makeCoverBtn = document.createElement('button');
      makeCoverBtn.type = 'button';
      makeCoverBtn.className = 'tb-btn';
      makeCoverBtn.textContent = 'COVER';
      makeCoverBtn.title = 'Promote this screen to cover';
      makeCoverBtn.addEventListener('click', () => {
        if (!item.src) return;
        elCover.value = item.src;
        if (!elCoverAlt.value.trim() && item.alt) elCoverAlt.value = item.alt;
        setDirty(true);
        syncPreview();
        ctx.setStatus(`Set cover to ${item.src}`, 'ok');
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'tb-btn btn-danger';
      delBtn.textContent = '×';
      delBtn.title = 'Remove screen';
      delBtn.addEventListener('click', () => {
        galleryItems.splice(idx, 1);
        setDirty(true);
        renderGalleryCards();
        syncPreview();
      });

      actions.append(upBtn, downBtn, makeCoverBtn, delBtn);
      card.append(grip, thumb, inputs, actions);
      elGalleryList.appendChild(card);
    });
  };

  if (elGalleryList) {
    bindDragReorder(
      elGalleryList,
      '.wk-gal-card',
      () => galleryItems.map((g, i) => ({ ...g, _idx: String(i) })),
      (g) => g._idx,
      (reordered) => {
        galleryItems = reordered.map(({ src, alt }) => ({ src, alt }));
        setDirty(true);
        renderGalleryCards();
        syncPreview();
      }
    );
  }

  const renderSidebar = () => {
    if (elCountBadge) elCountBadge.textContent = `(${works.length})`;
    if (elSaveOrderBtn) {
      elSaveOrderBtn.classList.toggle('is-dirty', orderDirty);
      elSaveOrderBtn.disabled = !orderDirty;
    }
    elDirtyPill?.classList.toggle('is-hidden', !formDirty && !orderDirty);
    syncHomeNote();
    if (!elList) return;
    elList.innerHTML = '';

    const query = (elSidebarSearch?.value || '').trim().toLowerCase();
    const isFiltered = sidebarCatFilter !== 'all' || Boolean(query);

    const visibleItems = works
      .map((w, idx) => ({ w, idx }))
      .filter(({ w }) => {
        const catOk = sidebarCatFilter === 'all' || w.category === sidebarCatFilter;
        const textOk =
          !query ||
          w.title.toLowerCase().includes(query) ||
          (w.titleJa || '').toLowerCase().includes(query) ||
          w.id.toLowerCase().includes(query) ||
          w.stack.join(' ').toLowerCase().includes(query);
        return catOk && textOk;
      });

    if (!visibleItems.length) {
      elList.innerHTML = '<div class="media-empty">No matching projects.</div>';
      return;
    }

    visibleItems.forEach(({ w, idx }) => {
      if (!isFiltered && idx === homeLimit && homeLimit < works.length) {
        const divider = document.createElement('div');
        divider.className = 'wk-home-divider';
        divider.textContent = `BELOW ARCHIVE ONLY (${works.length - homeLimit})`;
        elList.appendChild(divider);
      }

      const row = document.createElement('div');
      row.className = `sidebar-order-item ${!isNewWork && w.id === originalId ? 'is-active' : ''}`;
      row.draggable = !isFiltered;
      row.dataset.dragId = w.id;

      const handle = document.createElement('span');
      handle.className = 'drag-handle';
      handle.textContent = '⠿';
      handle.title = isFiltered ? 'Reset filter to ALL to drag-reorder' : 'Drag to reorder';

      const thumb = document.createElement('div');
      thumb.className = 'wk-side-thumb';
      thumb.innerHTML = isSafeMediaUrl(w.cover)
        ? `<img src="${escapeHtml(w.cover)}" alt="" loading="lazy" />`
        : '<span>—</span>';

      const selectBtn = document.createElement('button');
      selectBtn.type = 'button';
      selectBtn.className = 'sidebar-order-select';
      selectBtn.innerHTML = `
        <span class="sp-title">${escapeHtml(w.title)}</span>
        <span class="sp-meta">#${idx + 1} · ${escapeHtml(w.category.toUpperCase())} · ${escapeHtml(w.year)}${idx < homeLimit ? ' · HOME' : ''}</span>
      `;
      selectBtn.addEventListener('click', () => {
        if (formDirty && !confirm('Discard unsaved edits to current work?')) return;
        loadWork(w);
      });

      const arrows = document.createElement('div');
      arrows.className = 'order-arrows';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'order-btn';
      upBtn.textContent = '↑';
      upBtn.disabled = isFiltered || idx === 0;
      upBtn.title = 'Move up';
      upBtn.addEventListener('click', () => {
        if (moveArrayItem(works, idx, -1)) {
          setOrderDirty(true);
          renderSidebar();
          syncPreview();
          ctx.setStatus('Work sequence updated — click SAVE ORDER to apply.');
        }
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'order-btn';
      downBtn.textContent = '↓';
      downBtn.disabled = isFiltered || idx === works.length - 1;
      downBtn.title = 'Move down';
      downBtn.addEventListener('click', () => {
        if (moveArrayItem(works, idx, 1)) {
          setOrderDirty(true);
          renderSidebar();
          syncPreview();
          ctx.setStatus('Work sequence updated — click SAVE ORDER to apply.');
        }
      });

      arrows.append(upBtn, downBtn);
      row.append(handle, thumb, selectBtn, arrows);
      elList.appendChild(row);
    });
  };

  bindDragReorder(
    elList,
    '.sidebar-order-item',
    () => works,
    (w) => w.id,
    (reordered) => {
      works = reordered;
      setOrderDirty(true);
      renderSidebar();
      syncPreview();
      ctx.setStatus('Work sequence reordered — click SAVE ORDER to apply.');
    }
  );

  const loadWork = (w: ProjectItem) => {
    isNewWork = false;
    idManuallyEdited = false;
    originalId = w.id;
    elTitle.value = w.title;
    if (elTitleJa) elTitleJa.value = w.titleJa || '';
    elId.value = w.id;
    elYear.value = w.year;
    elCategory.value = w.category;
    elPreviewMode.value = w.previewMode || 'cover';
    elCoverFit.value = w.coverFit || '';
    const color = w.accentColor || '#37c13e';
    elAccent.value = color;
    elAccentColor.value = /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#37c13e';
    elSummary.value = w.summary;
    elSummaryJa.value = w.summaryJa || '';
    elDescEn.value = (w.description || []).join('\n\n');
    elDescJa.value = (w.descriptionJa || []).join('\n\n');
    elHighlightsEn.value = (w.highlights || []).join('\n');
    elHighlightsJa.value = (w.highlightsJa || []).join('\n');
    elCover.value = w.cover;
    elCoverAlt.value = w.coverAlt;
    elLiveUrl.value = w.liveUrl || '';
    elRepoUrl.value = w.repoUrl || '';
    elLinkLabel.value = w.linkLabel || '';

    stackItems = [...(w.stack || [])];
    galleryItems = (w.gallery || []).map((g) => ({ ...g }));
    setDirty(false);

    renderStackChips();
    renderGalleryCards();
    renderSidebar();
    syncPreview();
    syncWorkUrlParam(w.id);
    ctx.setStatus(`Editing work: ${w.title} (${w.id})`);
  };

  const startNewWork = () => {
    if (formDirty && !confirm('Discard unsaved edits to current work?')) return;
    isNewWork = true;
    idManuallyEdited = false;
    originalId = '';
    elTitle.value = '';
    if (elTitleJa) elTitleJa.value = '';
    elId.value = '';
    elYear.value = String(new Date().getFullYear());
    elCategory.value = 'web';
    elPreviewMode.value = 'cover';
    elCoverFit.value = '';
    elAccent.value = '#37c13e';
    elAccentColor.value = '#37c13e';
    elSummary.value = '';
    elSummaryJa.value = '';
    elDescEn.value = '';
    elDescJa.value = '';
    elHighlightsEn.value = '';
    elHighlightsJa.value = '';
    elCover.value = '';
    elCoverAlt.value = '';
    elLiveUrl.value = '';
    elRepoUrl.value = '';
    elLinkLabel.value = '';

    stackItems = [];
    galleryItems = [];
    setDirty(false);

    renderStackChips();
    renderGalleryCards();
    renderSidebar();
    syncPreview();
    ctx.setStatus('Drafting new work — press SAVE WORK (⌘S) to save to src/data/projects.json');
    elTitle.focus();
  };

  const duplicateCurrentWork = () => {
    if (formDirty && !confirm('Create duplicate draft from current edits?')) return;
    const srcTitle = elTitle.value.trim() || 'Untitled Project';
    const baseSlug = (elId.value.trim() || slugify(srcTitle) || 'project') + '-copy';
    const existingIds = new Set(works.map((w) => w.id));
    let candidate = baseSlug;
    let n = 2;
    while (existingIds.has(candidate)) {
      candidate = `${baseSlug}-${n++}`;
    }

    isNewWork = true;
    idManuallyEdited = true;
    originalId = '';
    elTitle.value = `${srcTitle} (Copy)`;
    if (elTitleJa && elTitleJa.value.trim()) {
      elTitleJa.value = `${elTitleJa.value.trim()}（複製）`;
    }
    elId.value = candidate;
    setDirty(true);
    renderSidebar();
    syncPreview();
    ctx.setStatus(`Duplicated into draft "${candidate}" — click SAVE WORK (⌘S) to create.`);
  };

  const renderMediaPicker = () => {
    if (elMediaCount) elMediaCount.textContent = `(${mediaFiles.length})`;
    if (!elMediaGrid) return;

    const filtered = mediaFiles.filter((m) =>
      mediaFilter === 'all' ? true : m.source === mediaFilter
    );

    if (!filtered.length) {
      elMediaGrid.innerHTML =
        '<div class="media-empty">No images in this folder yet. Drop or upload above.</div>';
      return;
    }

    elMediaGrid.innerHTML = '';
    for (const item of filtered) {
      const card = document.createElement('div');
      card.className = 'media-card';
      card.innerHTML = `
        <div class="media-thumb">
          <img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.name)}" loading="lazy" />
          <span class="media-kind-badge">${escapeHtml((item.source || 'IMG').toUpperCase())}</span>
        </div>
        <div class="media-meta">
          <span class="media-name" title="${escapeHtml(item.url)}">${escapeHtml(item.name)}</span>
          <span class="media-size">${escapeHtml(formatBytes(item.size))}</span>
        </div>
      `;
      const actions = document.createElement('div');
      actions.className = 'media-actions';

      const setCoverBtn = document.createElement('button');
      setCoverBtn.type = 'button';
      setCoverBtn.className = 'media-act-btn';
      setCoverBtn.textContent = 'COVER';
      setCoverBtn.addEventListener('click', () => {
        elCover.value = item.url;
        setDirty(true);
        syncPreview();
        ctx.setStatus(`Set work cover to ${item.url}`, 'ok');
      });

      const addGalleryBtn = document.createElement('button');
      addGalleryBtn.type = 'button';
      addGalleryBtn.className = 'media-act-btn';
      addGalleryBtn.textContent = '+ SCREEN';
      addGalleryBtn.addEventListener('click', () => {
        galleryItems.push({
          src: item.url,
          alt: item.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
        });
        setDirty(true);
        renderGalleryCards();
        syncPreview();
        ctx.setStatus(`Added ${item.url} to gallery screens`, 'ok');
      });

      actions.append(setCoverBtn, addGalleryBtn);

      if (ctx.isDev && item.deletable) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'media-act-btn media-act-del';
        delBtn.textContent = '×';
        delBtn.title = `Delete public/assets/projects/${item.name}`;
        delBtn.addEventListener('click', () => deleteProjectAsset(item.name));
        actions.appendChild(delBtn);
      }

      card.appendChild(actions);
      elMediaGrid.appendChild(card);
    }
  };

  const refreshMediaPicker = async () => {
    if (!ctx.isDev) return;
    try {
      const data = await apiJson<{ files: MediaAsset[] }>('/__admin-api/works-media');
      mediaFiles = data.files || [];
      renderMediaPicker();
    } catch {
      // Ignore
    }
  };

  const refreshFromDisk = async (preferredId?: string) => {
    if (!ctx.isDev) return;
    try {
      const data = await apiJson<{ works: ProjectItem[] }>('/__admin-api/works');
      if (!Array.isArray(data.works)) return;
      if (formDirty || orderDirty) return;
      works = data.works;
      const targetId = preferredId || originalId;
      const matched = targetId ? works.find((w) => w.id === targetId) : works[0];
      if (matched) loadWork(matched);
      else renderSidebar();
    } catch {
      // Ignore
    }
  };

  const deleteProjectAsset = async (name: string) => {
    if (!ctx.isDev || !confirm(`Delete public/assets/projects/${name}?`)) return;
    try {
      const data = await apiJson<{ deleted: string }>(
        `/__admin-api/works-media?name=${encodeURIComponent(name)}`,
        { method: 'DELETE' }
      );
      const removedUrl = `/assets/projects/${data.deleted}`;
      if (elCover.value.trim() === removedUrl) {
        elCover.value = '';
        setDirty(true);
      }
      if (galleryItems.some((g) => g.src === removedUrl)) {
        galleryItems = galleryItems.filter((g) => g.src !== removedUrl);
        setDirty(true);
      }
      renderGalleryCards();
      syncPreview();
      await Promise.all([refreshMediaPicker(), ctx.refreshGitStatus()]);
      ctx.setStatus(`Deleted public/assets/projects/${data.deleted}`, 'ok');
    } catch (err) {
      ctx.setStatus(`Asset delete error: ${(err as Error).message}`, 'error');
    }
  };

  const uploadProjectImages = async (
    files: FileList | File[],
    target: 'cover' | 'gallery' | 'auto'
  ) => {
    const fileArray = Array.from(files).filter((f) => f && f.size > 0);
    if (!ctx.isDev || !fileArray.length) return;
    const prefix = (elId.value.trim() || slugify(elTitle.value)).toLowerCase();

    try {
      for (const file of fileArray) {
        ctx.setStatus(`Uploading ${file.name || 'image'}...`);
        const asset = await uploadBinaryAsset('/__admin-api/works-media', file, prefix);
        const useAsCover =
          target === 'cover' || (target === 'auto' && !elCover.value.trim());

        if (useAsCover) {
          elCover.value = asset.url;
          if (!elCoverAlt.value.trim()) {
            elCoverAlt.value = elTitle.value.trim() || asset.name.replace(/\.[^.]+$/, '');
          }
        } else {
          galleryItems.push({
            src: asset.url,
            alt: elTitle.value.trim() || asset.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
          });
        }
      }
      setDirty(true);
      renderGalleryCards();
      syncPreview();
      await Promise.all([refreshMediaPicker(), ctx.refreshGitStatus()]);
      ctx.setStatus('Uploaded project image(s) to public/assets/projects/', 'ok');
    } catch (err) {
      ctx.setStatus(`Upload error: ${(err as Error).message}`, 'error');
    }
  };

  const save = async () => {
    if (!ctx.isDev) return;
    const title = elTitle.value.trim();
    const id = (elId.value.trim() || slugify(title)).toLowerCase();
    if (!title || !id) {
      ctx.setStatus('Enter a project title and ID before saving.', 'error');
      return;
    }
    elId.value = id;

    if (elStackInput.value.trim()) {
      addStackItem(elStackInput.value);
      elStackInput.value = '';
    }

    const orderToPreserve = orderDirty
      ? isNewWork
        ? [id, ...works.map((w) => w.id)]
        : works.map((w) => w.id).map((wid) => (wid === originalId ? id : wid))
      : undefined;

    const payload = {
      id,
      originalId: isNewWork ? '' : originalId,
      title,
      titleJa: elTitleJa?.value.trim() || '',
      year: elYear.value.trim() || String(new Date().getFullYear()),
      category: elCategory.value,
      previewMode: elPreviewMode.value,
      coverFit: elCoverFit.value || undefined,
      accentColor: elAccent.value.trim() || '#37c13e',
      summary: elSummary.value.trim(),
      summaryJa: elSummaryJa.value.trim(),
      description: splitParagraphs(elDescEn.value),
      descriptionJa: splitParagraphs(elDescJa.value),
      highlights: splitLines(elHighlightsEn.value),
      highlightsJa: splitLines(elHighlightsJa.value),
      stack: stackItems,
      cover: elCover.value.trim(),
      coverAlt: elCoverAlt.value.trim() || `${title} preview`,
      gallery: galleryItems.filter((g) => g.src.trim()),
      linkLabel: elLinkLabel.value.trim(),
      liveUrl: elLiveUrl.value.trim(),
      repoUrl: elRepoUrl.value.trim(),
      ...(orderToPreserve ? { order: orderToPreserve } : {}),
    };

    try {
      ctx.setStatus(`Saving ${id} to src/data/projects.json...`);
      const res = await apiJson<{ id: string; works: ProjectItem[] }>('/__admin-api/works', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      works = res.works;
      setOrderDirty(false);
      isNewWork = false;
      idManuallyEdited = false;
      originalId = res.id;
      const saved = works.find((w) => w.id === res.id);
      if (saved) loadWork(saved);
      else renderSidebar();
      await ctx.refreshGitStatus(`content(works): update ${res.id}`);
      ctx.setStatus(`Saved work "${title}" to src/data/projects.json`, 'ok');
    } catch (err) {
      ctx.setStatus(`Work save error: ${(err as Error).message}`, 'error');
    }
  };

  const saveOrder = async () => {
    if (!ctx.isDev || !orderDirty) return;
    try {
      const res = await apiJson<{ works: ProjectItem[] }>('/__admin-api/works', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order: works.map((w) => w.id) }),
      });
      works = res.works;
      setOrderDirty(false);
      renderSidebar();
      syncPreview();
      await ctx.refreshGitStatus('content(works): reorder projects');
      ctx.setStatus('Saved project display order to src/data/projects.json', 'ok');
    } catch (err) {
      ctx.setStatus(`Order save error: ${(err as Error).message}`, 'error');
    }
  };

  const deleteCurrentWork = async () => {
    if (!ctx.isDev || !originalId) return;
    if (!confirm(`Delete work "${originalId}" from src/data/projects.json?`)) return;
    try {
      const res = await apiJson<{ works: ProjectItem[]; deleted: string }>(
        `/__admin-api/works?id=${encodeURIComponent(originalId)}`,
        { method: 'DELETE' }
      );
      works = res.works;
      setOrderDirty(false);
      setDirty(false);
      if (works.length > 0) loadWork(works[0]);
      else startNewWork();
      await ctx.refreshGitStatus(`content(works): remove ${res.deleted}`);
      ctx.setStatus(`Deleted work ${res.deleted}`, 'ok');
    } catch (err) {
      ctx.setStatus(`Delete error: ${(err as Error).message}`, 'error');
    }
  };

  // --- Wire Events ---
  elTitle.addEventListener('input', () => {
    if (isNewWork && !idManuallyEdited) elId.value = slugify(elTitle.value);
    setDirty(true);
    syncPreview();
  });

  elId.addEventListener('input', () => {
    if (isNewWork) idManuallyEdited = Boolean(elId.value.trim());
    setDirty(true);
    syncPreview();
  });

  [
    elTitleJa,
    elCategory,
    elYear,
    elPreviewMode,
    elCoverFit,
    elLinkLabel,
    elLiveUrl,
    elRepoUrl,
    elCover,
    elCoverAlt,
    elSummary,
    elSummaryJa,
    elDescEn,
    elDescJa,
    elHighlightsEn,
    elHighlightsJa,
  ].forEach((el) =>
    el?.addEventListener('input', () => {
      setDirty(true);
      if (el === elPreviewMode) renderGalleryCards();
      syncPreview();
    })
  );

  elAccentColor.addEventListener('input', () => {
    elAccent.value = elAccentColor.value;
    setDirty(true);
    syncPreview();
  });

  elAccent.addEventListener('input', () => {
    if (/^#[0-9a-fA-F]{6}$/.test(elAccent.value)) {
      elAccentColor.value = elAccent.value;
    }
    setDirty(true);
    syncPreview();
  });

  elStackAddBtn?.addEventListener('click', () => {
    addStackItem(elStackInput.value);
    elStackInput.value = '';
    elStackInput.focus();
  });

  elStackInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addStackItem(elStackInput.value);
      elStackInput.value = '';
    }
  });

  elCoverUploadBtn?.addEventListener('click', () => elCoverFile.click());
  elCoverThumb?.addEventListener('click', () => elCoverFile.click());
  elCoverFile.addEventListener('change', () => {
    if (elCoverFile.files?.length) {
      uploadProjectImages(elCoverFile.files, 'cover');
      elCoverFile.value = '';
    }
  });

  elCoverClearBtn?.addEventListener('click', () => {
    elCover.value = '';
    setDirty(true);
    syncPreview();
    ctx.setStatus('Cleared cover image');
  });

  elGalleryUploadBtn?.addEventListener('click', () => elGalleryFile.click());
  elToolbarMediaBtn?.addEventListener('click', () => elGalleryFile.click());
  elLibDropzone?.addEventListener('click', () => elGalleryFile.click());
  elGalleryDropzone?.addEventListener('click', () => elGalleryFile.click());
  elGalleryDropzone?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      elGalleryFile.click();
    }
  });
  elLibDropzone?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      elGalleryFile.click();
    }
  });

  elGalleryFile.addEventListener('change', () => {
    if (elGalleryFile.files?.length) {
      uploadProjectImages(elGalleryFile.files, 'auto');
      elGalleryFile.value = '';
    }
  });

  elGalleryAddUrlBtn?.addEventListener('click', () => {
    galleryItems.push({ src: '', alt: '' });
    setDirty(true);
    renderGalleryCards();
    syncPreview();
  });

  elMediaUrlCoverBtn?.addEventListener('click', () => {
    const url = elMediaUrlInput?.value.trim() || '';
    if (!url || !isSafeMediaUrl(url)) {
      ctx.setStatus('Enter a valid relative (/assets/...) or https:// image URL.', 'error');
      return;
    }
    elCover.value = url;
    if (elMediaAltInput?.value.trim()) elCoverAlt.value = elMediaAltInput.value.trim();
    if (elMediaUrlInput) elMediaUrlInput.value = '';
    if (elMediaAltInput) elMediaAltInput.value = '';
    setDirty(true);
    syncPreview();
    ctx.setStatus(`Set cover to ${url}`, 'ok');
  });

  elMediaUrlScreenBtn?.addEventListener('click', () => {
    const url = elMediaUrlInput?.value.trim() || '';
    if (!url || !isSafeMediaUrl(url)) {
      ctx.setStatus('Enter a valid relative (/assets/...) or https:// image URL.', 'error');
      return;
    }
    galleryItems.push({
      src: url,
      alt: elMediaAltInput?.value.trim() || elTitle.value.trim() || 'Project screen',
    });
    if (elMediaUrlInput) elMediaUrlInput.value = '';
    if (elMediaAltInput) elMediaAltInput.value = '';
    setDirty(true);
    renderGalleryCards();
    syncPreview();
    ctx.setStatus(`Added screen ${url}`, 'ok');
  });

  bindFileDropTarget(elCoverDropzone, (files) => uploadProjectImages(files, 'cover'));
  bindFileDropTarget(elGalleryDropzone, (files) => uploadProjectImages(files, 'gallery'));
  bindFileDropTarget(elLibDropzone, (files) => uploadProjectImages(files, 'auto'));

  elForm?.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      uploadProjectImages(files, 'auto');
    }
  });

  elMediaToggleBtn?.addEventListener('click', () => {
    const willOpen = elMediaDrawer?.classList.contains('is-hidden') ?? false;
    elMediaDrawer?.classList.toggle('is-hidden', !willOpen);
    elMediaToggleBtn.classList.toggle('is-active', willOpen);
    elMediaToggleBtn.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) refreshMediaPicker();
  });

  const mediaFilterBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-wk-media-filter]')
  );
  mediaFilterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      mediaFilter = (btn.dataset.wkMediaFilter as 'all' | 'projects' | 'banners') || 'all';
      mediaFilterBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderMediaPicker();
    });
  });

  const paneBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-wk-pane-mode]')
  );
  paneBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.wkPaneMode || 'split';
      paneBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      elPanes?.setAttribute('data-mode', mode);
    });
  });

  // Synced language toggles (toolbar + inline copy card + preview)
  const copyLangBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-wk-lang-mode]')
  );
  const prevLangBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-wk-preview-lang]')
  );
  const prevViewBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-wk-preview-view]')
  );

  const setPreviewLang = (lang: 'en' | 'ja') => {
    previewLang = lang;
    prevLangBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.wkPreviewLang === lang));
    syncPreview();
  };

  const setCopyLangMode = (mode: 'en' | 'ja' | 'both') => {
    copyLangBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.wkLangMode === mode));
    elForm?.setAttribute('data-wk-lang-view', mode);
    if (mode === 'en' || mode === 'ja') {
      setPreviewLang(mode);
    }
  };

  copyLangBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = (btn.dataset.wkLangMode as 'en' | 'ja' | 'both') || 'both';
      setCopyLangMode(mode);
    });
  });

  prevLangBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const lang = (btn.dataset.wkPreviewLang as 'en' | 'ja') || 'en';
      setPreviewLang(lang);
    });
  });

  prevViewBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      previewView = (btn.dataset.wkPreviewView as 'both' | 'home' | 'detail') || 'both';
      prevViewBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      syncPreview();
    });
  });

  document.getElementById('wk-copy-en-ja-btn')?.addEventListener('click', () => {
    if (elTitleJa && !elTitleJa.value.trim()) elTitleJa.value = elTitle.value.trim();
    if (!elSummaryJa.value.trim()) elSummaryJa.value = elSummary.value.trim();
    if (!elDescJa.value.trim()) elDescJa.value = elDescEn.value;
    if (!elHighlightsJa.value.trim()) elHighlightsJa.value = elHighlightsEn.value;
    setDirty(true);
    syncPreview();
    ctx.setStatus('Copied EN copy into empty JA fields.', 'ok');
  });

  elSidebarSearch?.addEventListener('input', renderSidebar);
  const catBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-wk-cat-filter]')
  );
  catBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      sidebarCatFilter = (btn.dataset.wkCatFilter as 'all' | 'web' | 'app' | 'game') || 'all';
      catBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderSidebar();
    });
  });

  document.getElementById('wk-new-btn')?.addEventListener('click', startNewWork);
  document.getElementById('wk-dup-btn')?.addEventListener('click', duplicateCurrentWork);
  document.getElementById('wk-save-btn')?.addEventListener('click', save);
  document.getElementById('wk-delete-btn')?.addEventListener('click', deleteCurrentWork);
  elSaveOrderBtn?.addEventListener('click', saveOrder);

  const params = new URLSearchParams(window.location.search);
  const requestedWork = params.get('work');
  const initialTarget = requestedWork ? works.find((w) => w.id === requestedWork) : works[0];
  if (initialTarget) loadWork(initialTarget);
  else startNewWork();

  refreshFromDisk(requestedWork || undefined);
  refreshMediaPicker();

  return {
    save,
    isDirty: () => formDirty || orderDirty,
    setHomeLimit(limit: number) {
      homeLimit = Math.max(1, limit || 6);
      renderSidebar();
      syncPreview();
    },
  };
}
