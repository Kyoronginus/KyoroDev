import {
  apiJson,
  bindFileDropTarget,
  escapeHtml,
  estimateReadTime,
  formatBytes,
  isSafeMediaUrl,
  slugify,
  suggestFallbackSlug,
  uploadBinaryAsset,
  type AdminContext,
  type MediaAsset,
} from './shared';

export interface EditorPost {
  slug: string;
  title: string;
  date: string;
  summary: string;
  cover?: string;
  tags: string[];
  readTime: string;
  draft: boolean;
  body: string;
}

interface LocalDraftSnapshot {
  title: string;
  slug: string;
  date: string;
  readTime: string;
  tags: string[];
  summary: string;
  cover: string;
  draft: boolean;
  body: string;
  savedAt: number;
}

interface SlashCommand {
  id: string;
  label: string;
  hint: string;
  keywords: string;
  badge: string;
  run: () => void;
}

const DRAFT_STORAGE_PREFIX = 'kyorodev_admin_blog_draft_v1:';
const DEFAULT_TAG_SUGGESTIONS = ['WebGL', 'Rust', 'TypeScript', 'Astro', 'Shader', 'Devlog', 'Notes'];

function inferMediaKind(url: string): 'image' | 'video' | 'audio' {
  const cleanPath = url.split(/[?#]/)[0].toLowerCase();
  if (/\.(mp4|webm|mov|m4v)$/.test(cleanPath)) return 'video';
  if (/\.(mp3|wav|ogg|m4a|flac)$/.test(cleanPath)) return 'audio';
  return 'image';
}

function buildMediaSnippet(url: string, kind: 'image' | 'video' | 'audio', altText = ''): string {
  const cleanAlt = altText.trim().replace(/[\r\n\]]+/g, ' ');
  if (kind === 'video') return `<video src="${url}" controls playsinline></video>`;
  if (kind === 'audio') return `<audio src="${url}" controls></audio>`;
  return `![${cleanAlt || 'image'}](${url})`;
}

export function formatInlineMarkdown(raw: string): string {
  const codeTokens: string[] = [];
  const withPlaceholders = String(raw || '').replace(/`([^`\n]+)`/g, (_match, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code>${escapeHtml(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  let out = escapeHtml(withPlaceholders);

  out = out.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/[^\s)]+|blob:[^\s)]+)\)/g,
    '<img src="$2" alt="$1" loading="lazy" />'
  );
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+|#[^\s)]+|mailto:[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  out = out.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  out = out.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

  out = out.replace(/\u0000CODE(\d+)\u0000/g, (_match, idxStr) => codeTokens[Number(idxStr)] || '');
  return out;
}

export function renderMarkdownPreview(md: string): string {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inCode = false;
  let codeLang = '';
  let codeBuf: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let tableRows: string[][] = [];
  let quoteBuf: string[] = [];
  let paraBuf: string[] = [];

  const flushPara = () => {
    if (!paraBuf.length) return;
    html.push(`<p>${paraBuf.map((l) => formatInlineMarkdown(l)).join('<br />')}</p>`);
    paraBuf = [];
  };

  const flushQuote = () => {
    if (!quoteBuf.length) return;
    html.push(`<blockquote><p>${quoteBuf.map((l) => formatInlineMarkdown(l)).join('<br />')}</p></blockquote>`);
    quoteBuf = [];
  };

  const flushList = () => {
    if (listType) {
      html.push(`</${listType}>`);
      listType = null;
    }
  };

  const flushTable = () => {
    if (!tableRows.length) return;
    const isSeparatorRow = (cells: string[]) => cells.every((c) => /^:?-+:?$/.test(c.trim()));
    const header = tableRows[0];
    const bodyRows =
      tableRows.length > 1 && isSeparatorRow(tableRows[1]) ? tableRows.slice(2) : tableRows.slice(1);
    html.push(
      `<div class="preview-table-wrap"><table><thead><tr>${header
        .map((c) => `<th>${formatInlineMarkdown(c)}</th>`)
        .join('')}</tr></thead><tbody>${bodyRows
        .map((row) => `<tr>${row.map((c) => `<td>${formatInlineMarkdown(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody></table></div>`
    );
    tableRows = [];
  };

  const flushAll = () => {
    flushPara();
    flushQuote();
    flushList();
    flushTable();
  };

  const emitCodeBlock = () => {
    const langTag = codeLang
      ? `<span class="preview-code-lang">${escapeHtml(codeLang.toUpperCase())}</span>`
      : '';
    html.push(
      `<div class="preview-code-wrap">${langTag}<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre></div>`
    );
  };

  for (const line of lines) {
    const fenceMatch = line.trim().match(/^```([a-zA-Z0-9_+-]*)/);
    if (fenceMatch) {
      flushAll();
      if (!inCode) {
        inCode = true;
        codeLang = fenceMatch[1] || '';
        codeBuf = [];
      } else {
        emitCodeBlock();
        inCode = false;
        codeLang = '';
        codeBuf = [];
      }
      continue;
    }

    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      flushAll();
      continue;
    }

    if (/^\|.+\|$/.test(trimmed)) {
      flushPara();
      flushQuote();
      flushList();
      const cells = trimmed
        .slice(1, -1)
        .split('|')
        .map((c) => c.trim());
      tableRows.push(cells);
      continue;
    }
    flushTable();

    if (/^([-*_])\1{2,}$/.test(trimmed)) {
      flushAll();
      html.push('<hr />');
      continue;
    }

    const standaloneImg = trimmed.match(
      /^!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/[^\s)]+|blob:[^\s)]+)\)$/
    );
    if (standaloneImg) {
      flushAll();
      const alt = escapeHtml(standaloneImg[1]);
      const src = escapeHtml(standaloneImg[2]);
      html.push(
        alt && alt !== 'image'
          ? `<figure><img src="${src}" alt="${alt}" loading="lazy" /><figcaption>${alt}</figcaption></figure>`
          : `<img src="${src}" alt="${alt}" loading="lazy" />`
      );
      continue;
    }

    const videoMatch = trimmed.match(/^<video\b[^>]*\bsrc=["']([^"']+)["'][^>]*>[\s\S]*<\/video>$/i);
    if (videoMatch && isSafeMediaUrl(videoMatch[1])) {
      flushAll();
      html.push(`<video src="${escapeHtml(videoMatch[1])}" controls playsinline></video>`);
      continue;
    }

    const audioMatch = trimmed.match(/^<audio\b[^>]*\bsrc=["']([^"']+)["'][^>]*>[\s\S]*<\/audio>$/i);
    if (audioMatch && isSafeMediaUrl(audioMatch[1])) {
      flushAll();
      html.push(`<audio src="${escapeHtml(audioMatch[1])}" controls></audio>`);
      continue;
    }

    if (trimmed.startsWith('#### ')) {
      flushAll();
      html.push(`<h4>${formatInlineMarkdown(trimmed.slice(5))}</h4>`);
    } else if (trimmed.startsWith('### ')) {
      flushAll();
      html.push(`<h3>${formatInlineMarkdown(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith('## ')) {
      flushAll();
      html.push(`<h2>${formatInlineMarkdown(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith('# ')) {
      flushAll();
      html.push(`<h2>${formatInlineMarkdown(trimmed.slice(2))}</h2>`);
    } else if (trimmed.startsWith('>')) {
      flushPara();
      flushList();
      quoteBuf.push(trimmed.replace(/^>\s?/, ''));
    } else if (/^[-*+]\s+/.test(trimmed)) {
      flushPara();
      flushQuote();
      if (listType !== 'ul') {
        flushList();
        html.push('<ul>');
        listType = 'ul';
      }
      html.push(`<li>${formatInlineMarkdown(trimmed.replace(/^[-*+]\s+/, ''))}</li>`);
    } else if (/^\d+\.\s+/.test(trimmed)) {
      flushPara();
      flushQuote();
      if (listType !== 'ol') {
        flushList();
        html.push('<ol>');
        listType = 'ol';
      }
      html.push(`<li>${formatInlineMarkdown(trimmed.replace(/^\d+\.\s+/, ''))}</li>`);
    } else {
      flushQuote();
      flushList();
      paraBuf.push(trimmed);
    }
  }

  flushAll();
  if (inCode) {
    emitCodeBlock();
  }

  return html.join('\n');
}

export function initBlogTab(
  ctx: AdminContext,
  initialPosts: EditorPost[]
): { save: () => Promise<void>; isDirty: () => boolean; exitFocus: () => void } {
  let posts = [...initialPosts];
  let mediaFiles: MediaAsset[] = [];
  let originalSlug = '';
  let isNewPost = false;
  let slugManuallyEdited = false;
  let readTimeManuallyEdited = false;
  let formDirty = false;
  let statusFilter: 'all' | 'published' | 'draft' = 'all';
  let tagItems: string[] = [];
  let isFocusMode = false;
  let autosaveTimer: number | null = null;
  let pendingRecovery: LocalDraftSnapshot | null = null;

  let slashMode: 'slash' | 'button' | null = null;
  let slashQuery = '';
  let slashLineStart = 0;
  let slashActiveIndex = 0;

  const elRoot = document.querySelector<HTMLElement>('[data-admin-root]');
  const elTabCount = document.getElementById('tab-blog-count');
  const elDirtyPill = document.getElementById('ed-dirty-pill');
  const elSidebarSearch = document.getElementById('ed-sidebar-search') as HTMLInputElement | null;
  const elList = document.getElementById('ed-post-list');
  const elSaveBtn = document.getElementById('ed-save-btn') as HTMLButtonElement | null;
  const elFocusExitBtn = document.getElementById('ed-focus-exit-btn');
  const elFocusSaveBtn = document.getElementById('ed-focus-save-btn');
  const elFocusStatusLabel = document.getElementById('ed-focus-status');
  const elFocusBtn = document.getElementById('ed-focus-btn');

  // Recovery banner
  const elRecoveryBanner = document.getElementById('ed-recovery-banner');
  const elRecoveryText = document.getElementById('ed-recovery-text');
  const elRecoveryRestoreBtn = document.getElementById('ed-recovery-restore-btn');
  const elRecoveryDiscardBtn = document.getElementById('ed-recovery-discard-btn');

  // Top visual cover banner
  const elCoverBanner = document.getElementById('ed-cover-banner');
  const elCoverBannerEmpty = document.getElementById('ed-cover-banner-empty');
  const elCoverBannerImg = document.getElementById('ed-cover-banner-img') as HTMLImageElement | null;
  const elCoverChangeBtn = document.getElementById('ed-cover-upload-btn');
  const elCoverPickLibBtn = document.getElementById('ed-cover-lib-btn');
  const elCoverClearBtn = document.getElementById('ed-cover-clear-btn');
  const elCoverFileInput = document.getElementById('ed-cover-file-input') as HTMLInputElement;

  // Canvas headline & summary
  const elTitle = document.getElementById('ed-title') as HTMLInputElement;
  const elSummary = document.getElementById('ed-summary') as HTMLTextAreaElement;

  // Inline compact meta strip + collapsible Settings drawer
  const elMetaSummaryText = document.getElementById('ed-meta-summary-text');
  const elSettingsToggleBtn = document.getElementById('ed-settings-toggle-btn');
  const elSettingsDrawer = document.getElementById('ed-settings-drawer');
  const elSlug = document.getElementById('ed-slug') as HTMLInputElement;
  const elSlugAutoBtn = document.getElementById('ed-slug-auto-btn');
  const elDate = document.getElementById('ed-date') as HTMLInputElement;
  const elReadTime = document.getElementById('ed-readtime') as HTMLInputElement;
  const elReadTimeAutoBtn = document.getElementById('ed-readtime-auto-btn');
  const elCover = document.getElementById('ed-cover') as HTMLInputElement;
  const elDraft = document.getElementById('ed-draft') as HTMLInputElement;
  const elStatusBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-ed-publish-state]')
  );

  // Interactive Tags
  const elTagsChips = document.getElementById('ed-tags-chips');
  const elTagsInput = document.getElementById('ed-tags-input') as HTMLInputElement | null;
  const elTagsAddBtn = document.getElementById('ed-tags-add-btn');
  const elTagsSuggestions = document.getElementById('ed-tags-suggestions');

  // Editor panes, slash command menu, footer stats
  const elBody = document.getElementById('ed-body') as HTMLTextAreaElement;
  const elWritePane = document.getElementById('ed-write-pane');
  const elWriteHint = document.getElementById('ed-write-hint');
  const elBlockMenuBtn = document.getElementById('ed-block-menu-btn');
  const elSlashMenu = document.getElementById('ed-slash-menu');
  const elSlashList = document.getElementById('ed-slash-list');
  const elSlashHeader = document.getElementById('ed-slash-header');
  const elFooterStats = document.getElementById('ed-footer-stats');
  const elFooterAutosave = document.getElementById('ed-footer-autosave');

  // Live Preview pane
  const elPreviewPane = document.getElementById('ed-preview-pane');
  const elPreviewMeta = document.getElementById('ed-preview-meta');
  const elPreviewTitle = document.getElementById('ed-preview-title');
  const elPreviewSummary = document.getElementById('ed-preview-summary');
  const elPreviewTags = document.getElementById('ed-preview-tags');
  const elPreviewCover = document.getElementById('ed-preview-cover');
  const elPreviewBody = document.getElementById('ed-preview-body');
  const elViewBtn = document.getElementById('ed-view-btn') as HTMLAnchorElement | null;
  const elPanes = document.getElementById('ed-panes');

  // Media Drawer
  const elMediaUploadBtn = document.getElementById('ed-media-upload-btn');
  const elMediaToggleBtn = document.getElementById('ed-media-toggle-btn');
  const elMediaCount = document.getElementById('ed-media-count');
  const elMediaDrawer = document.getElementById('ed-media-drawer');
  const elMediaDropzone = document.getElementById('ed-media-dropzone');
  const elMediaFileInput = document.getElementById('ed-media-file-input') as HTMLInputElement;
  const elMediaUrlInput = document.getElementById('ed-media-url-input') as HTMLInputElement;
  const elMediaAltInput = document.getElementById('ed-media-alt-input') as HTMLInputElement;
  const elMediaUrlInsertBtn = document.getElementById('ed-media-url-insert-btn');
  const elMediaUrlCoverBtn = document.getElementById('ed-media-url-cover-btn');
  const elMediaGrid = document.getElementById('ed-media-grid');

  const getDraftKey = () => `${DRAFT_STORAGE_PREFIX}${isNewPost ? '__new__' : originalSlug || '__new__'}`;

  const clearLocalBackup = (key?: string) => {
    try {
      window.localStorage.removeItem(key || getDraftKey());
    } catch {
      // Ignore storage quota / private mode
    }
  };

  const readLocalBackup = (key: string): LocalDraftSnapshot | null => {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as LocalDraftSnapshot;
      if (!parsed || typeof parsed !== 'object' || typeof parsed.savedAt !== 'number') return null;
      return parsed;
    } catch {
      return null;
    }
  };

  const saveLocalBackupNow = () => {
    if (!formDirty) return;
    const snap: LocalDraftSnapshot = {
      title: elTitle.value,
      slug: elSlug.value,
      date: elDate.value,
      readTime: elReadTime.value,
      tags: [...tagItems],
      summary: elSummary.value,
      cover: elCover.value,
      draft: elDraft.checked,
      body: elBody.value,
      savedAt: Date.now(),
    };
    try {
      window.localStorage.setItem(getDraftKey(), JSON.stringify(snap));
      const stamp = new Date(snap.savedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      if (elFooterAutosave) elFooterAutosave.textContent = `Draft backed up locally at ${stamp}`;
    } catch {
      // Ignore storage errors
    }
  };

  const scheduleAutosave = () => {
    if (autosaveTimer !== null) window.clearTimeout(autosaveTimer);
    autosaveTimer = window.setTimeout(() => {
      autosaveTimer = null;
      saveLocalBackupNow();
    }, 600);
  };

  const hideRecoveryBanner = () => {
    pendingRecovery = null;
    elRecoveryBanner?.classList.add('is-hidden');
  };

  const checkForRecovery = (diskState: EditorPost) => {
    const key = getDraftKey();
    const snap = readLocalBackup(key);
    if (!snap) {
      hideRecoveryBanner();
      return;
    }
    const differs =
      snap.title !== diskState.title ||
      snap.summary !== diskState.summary ||
      snap.cover !== (diskState.cover || '') ||
      snap.body !== diskState.body ||
      snap.draft !== Boolean(diskState.draft) ||
      JSON.stringify(snap.tags || []) !== JSON.stringify(diskState.tags || []);

    if (!differs) {
      clearLocalBackup(key);
      hideRecoveryBanner();
      return;
    }

    pendingRecovery = snap;
    const when = new Date(snap.savedAt).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    if (elRecoveryText) {
      elRecoveryText.textContent = `Unsaved local draft backup found (${when}). Restore your previous edits?`;
    }
    elRecoveryBanner?.classList.remove('is-hidden');
  };

  const autoResizeSummary = () => {
    if (!elSummary) return;
    elSummary.style.height = 'auto';
    elSummary.style.height = `${Math.max(36, elSummary.scrollHeight)}px`;
  };

  const syncPublishStatusUI = () => {
    const isDraft = elDraft.checked;
    elStatusBtns.forEach((btn) => {
      const targetDraft = btn.dataset.edPublishState === 'draft';
      btn.classList.toggle('is-active', targetDraft === isDraft);
      btn.setAttribute('aria-pressed', String(targetDraft === isDraft));
    });
    if (elSaveBtn) {
      elSaveBtn.textContent = isDraft
        ? 'SAVE DRAFT (⌘S)'
        : isNewPost
          ? 'PUBLISH POST (⌘S)'
          : 'SAVE & UPDATE (⌘S)';
    }
    if (elFocusSaveBtn) {
      elFocusSaveBtn.textContent = isDraft ? 'SAVE DRAFT (⌘S)' : 'SAVE POST (⌘S)';
    }
  };

  const setDirty = (dirty: boolean) => {
    formDirty = dirty;
    elDirtyPill?.classList.toggle('is-hidden', !dirty);
    if (dirty) {
      scheduleAutosave();
    } else if (elFooterAutosave) {
      elFooterAutosave.textContent = isNewPost ? 'New draft' : 'Synced with disk';
    }
    ctx.onDirtyChange?.();
  };

  const syncPostUrlParam = (slug: string) => {
    const nextUrl = new URL(window.location.href);
    const currentTab = nextUrl.searchParams.get('tab');
    if (currentTab && currentTab !== 'blog') return;
    if (slug) nextUrl.searchParams.set('post', slug);
    else nextUrl.searchParams.delete('post');
    window.history.replaceState({}, '', `${nextUrl.pathname}?${nextUrl.searchParams.toString()}`);
  };

  const makeUniqueSlug = (base: string): string => {
    const clean = slugify(base) || suggestFallbackSlug('post', elDate.value);
    const existing = new Set(posts.map((p) => p.slug));
    if (!existing.has(clean) || (!isNewPost && clean === originalSlug)) return clean;
    let n = 2;
    while (existing.has(`${clean}-${n}`)) n++;
    return `${clean}-${n}`;
  };

  const syncCoverVisuals = () => {
    const coverUrl = elCover.value.trim();
    const valid = Boolean(coverUrl && isSafeMediaUrl(coverUrl));

    if (elCoverBanner) {
      elCoverBanner.classList.toggle('has-cover', valid);
    }
    if (elCoverBannerEmpty) {
      elCoverBannerEmpty.classList.toggle('is-hidden', valid);
    }
    if (elCoverBannerImg) {
      if (valid) {
        elCoverBannerImg.src = coverUrl;
        elCoverBannerImg.alt = elTitle.value.trim() || 'Cover preview';
        elCoverBannerImg.classList.remove('is-hidden');
      } else {
        elCoverBannerImg.removeAttribute('src');
        elCoverBannerImg.classList.add('is-hidden');
      }
    }

    if (elPreviewCover) {
      if (valid) {
        elPreviewCover.classList.remove('is-hidden');
        elPreviewCover.innerHTML = `<img src="${escapeHtml(coverUrl)}" alt="${escapeHtml(elTitle.value.trim() || 'Post cover')}" />`;
      } else {
        elPreviewCover.classList.add('is-hidden');
        elPreviewCover.innerHTML = '';
      }
    }
  };

  const syncStatsAndMeta = () => {
    const metrics = estimateReadTime(elBody.value);
    if (!readTimeManuallyEdited) {
      elReadTime.value = metrics.label;
    }

    const displaySlug = elSlug.value.trim() || 'auto-slug';
    const displayDate = elDate.value || new Date().toISOString().slice(0, 10);
    const displayRead = elReadTime.value.trim() || metrics.label;
    const statusLabel = elDraft.checked ? 'DRAFT' : 'LIVE';

    if (elMetaSummaryText) {
      elMetaSummaryText.textContent = `/blog/${displaySlug} · ${displayDate} · ${displayRead} · ${statusLabel}`;
    }

    const statParts: string[] = [];
    if (metrics.cjkChars > 0) statParts.push(`${metrics.chars.toLocaleString()} chars`);
    if (metrics.words > 0) statParts.push(`${metrics.words.toLocaleString()} words`);
    if (!statParts.length) statParts.push('0 chars');
    statParts.push(`~${metrics.label} read`);

    const statLine = statParts.join(' · ');
    if (elFooterStats) elFooterStats.textContent = statLine;
    if (elFocusStatusLabel) {
      elFocusStatusLabel.textContent = `${statusLabel} · ${statLine}${formDirty ? ' · UNSAVED' : ''}`;
    }
  };

  const syncPreview = () => {
    syncPublishStatusUI();
    syncStatsAndMeta();
    syncCoverVisuals();

    const title = elTitle.value.trim() || 'Untitled post';
    const summary = elSummary.value.trim();
    const dateStr = (elDate.value || new Date().toISOString().slice(0, 10)).replaceAll('-', '.');
    const readTime = elReadTime.value.trim() || estimateReadTime(elBody.value).label;

    if (elPreviewMeta) {
      elPreviewMeta.innerHTML = `
        <span>${escapeHtml(dateStr)}</span>
        <span class="preview-pill">LOCAL</span>
        <span>${escapeHtml(readTime)}</span>
        ${elDraft.checked ? '<span class="preview-pill is-draft">DRAFT</span>' : ''}
      `;
    }
    if (elPreviewTitle) elPreviewTitle.textContent = title;
    if (elPreviewSummary) {
      elPreviewSummary.textContent = summary;
      elPreviewSummary.classList.toggle('is-hidden', !summary);
    }
    if (elPreviewTags) {
      elPreviewTags.innerHTML = tagItems
        .map((t) => `<span class="preview-tag">#${escapeHtml(t)}</span>`)
        .join('');
      elPreviewTags.classList.toggle('is-hidden', tagItems.length === 0);
    }
    if (elPreviewBody) {
      elPreviewBody.innerHTML = renderMarkdownPreview(elBody.value);
    }
    if (elViewBtn) {
      const slug = elSlug.value.trim();
      elViewBtn.href = !isNewPost && slug && !elDraft.checked ? `/blog/${slug}` : '/blog';
    }
  };

  const renderTagChips = () => {
    if (elTagsChips) {
      elTagsChips.innerHTML = '';
      tagItems.forEach((tag, idx) => {
        const chip = document.createElement('span');
        chip.className = 'stack-chip';
        chip.innerHTML = `<span>#${escapeHtml(tag)}</span>`;
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'stack-chip-del';
        del.textContent = '×';
        del.title = `Remove #${tag}`;
        del.addEventListener('click', () => {
          tagItems.splice(idx, 1);
          setDirty(true);
          renderTagChips();
          syncPreview();
        });
        chip.appendChild(del);
        elTagsChips.appendChild(chip);
      });
    }

    if (elTagsSuggestions) {
      const pool = new Map<string, string>();
      for (const p of posts) {
        for (const t of p.tags || []) {
          const k = t.trim().toLowerCase();
          if (k && !pool.has(k)) pool.set(k, t.trim());
        }
      }
      for (const def of DEFAULT_TAG_SUGGESTIONS) {
        const k = def.toLowerCase();
        if (!pool.has(k)) pool.set(k, def);
      }

      const activeLower = new Set(tagItems.map((t) => t.toLowerCase()));
      elTagsSuggestions.innerHTML = '';
      Array.from(pool.values())
        .slice(0, 12)
        .forEach((tag) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'stack-sugg-btn';
          btn.textContent = `+ ${tag}`;
          btn.disabled = activeLower.has(tag.toLowerCase());
          btn.addEventListener('click', () => addTagItems(tag));
          elTagsSuggestions.appendChild(btn);
        });
    }
  };

  const addTagItems = (raw: string) => {
    const parts = raw
      .split(',')
      .map((s) => s.trim().replace(/^#+/, ''))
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

  const insertSnippetAtCursor = (snippet: string, selectInner?: { offset: number; length: number }) => {
    const start = elBody.selectionStart ?? elBody.value.length;
    const end = elBody.selectionEnd ?? elBody.value.length;
    const before = elBody.value.slice(0, start);
    const after = elBody.value.slice(end);
    const lead = before.length > 0 && !before.endsWith('\n') ? '\n\n' : '';
    const trail = after.length > 0 && !after.startsWith('\n') ? '\n\n' : '\n';
    const insertion = `${lead}${snippet}${trail}`;
    elBody.setRangeText(insertion, start, end, 'end');
    if (selectInner) {
      const selStart = start + lead.length + selectInner.offset;
      elBody.setSelectionRange(selStart, selStart + selectInner.length);
    }
    elBody.focus();
    setDirty(true);
    syncPreview();
  };

  const wrapSelection = (before: string, after = '', placeholder = 'text') => {
    const start = elBody.selectionStart ?? elBody.value.length;
    const end = elBody.selectionEnd ?? elBody.value.length;
    const selected = elBody.value.slice(start, end);
    const inner = selected || placeholder;
    elBody.setRangeText(`${before}${inner}${after}`, start, end, 'select');
    const innerStart = start + before.length;
    elBody.setSelectionRange(innerStart, innerStart + inner.length);
    elBody.focus();
    setDirty(true);
    syncPreview();
  };

  const insertSmartLink = () => {
    const start = elBody.selectionStart ?? elBody.value.length;
    const end = elBody.selectionEnd ?? elBody.value.length;
    const selected = elBody.value.slice(start, end).trim();
    if (/^https?:\/\//i.test(selected)) {
      const text = `[link text](${selected})`;
      elBody.setRangeText(text, start, end, 'select');
      elBody.setSelectionRange(start + 1, start + 10);
    } else {
      const label = selected || 'link text';
      const url = 'https://';
      const text = `[${label}](${url})`;
      elBody.setRangeText(text, start, end, 'select');
      const urlStart = start + label.length + 3;
      elBody.setSelectionRange(urlStart, urlStart + url.length);
    }
    elBody.focus();
    setDirty(true);
    syncPreview();
  };

  const openMediaDrawer = (focusUrl = false) => {
    elMediaDrawer?.classList.remove('is-hidden');
    elMediaToggleBtn?.classList.add('is-active');
    elMediaToggleBtn?.setAttribute('aria-expanded', 'true');
    refreshMediaLibrary();
    if (focusUrl) {
      window.setTimeout(() => elMediaUrlInput?.focus(), 30);
    }
  };

  const toggleSettingsDrawer = (forceOpen?: boolean) => {
    const currentlyHidden = elSettingsDrawer?.classList.contains('is-hidden') ?? true;
    const nextOpen = typeof forceOpen === 'boolean' ? forceOpen : currentlyHidden;
    elSettingsDrawer?.classList.toggle('is-hidden', !nextOpen);
    elSettingsToggleBtn?.classList.toggle('is-active', nextOpen);
    elSettingsToggleBtn?.setAttribute('aria-expanded', String(nextOpen));
  };

  // --- Slash Command / Block Inserter ---
  const replaceSlashLineWith = (snippet: string, cursorOffsetFromSnippetStart?: number) => {
    if (slashMode === 'slash') {
      const cursor = elBody.selectionStart ?? elBody.value.length;
      elBody.setRangeText(snippet, slashLineStart, cursor, 'end');
      if (typeof cursorOffsetFromSnippetStart === 'number') {
        const pos = slashLineStart + cursorOffsetFromSnippetStart;
        elBody.setSelectionRange(pos, pos);
      }
      elBody.focus();
      setDirty(true);
      syncPreview();
    } else {
      insertSnippetAtCursor(snippet);
      if (typeof cursorOffsetFromSnippetStart === 'number') {
        const end = elBody.selectionEnd;
        const delta = snippet.length - cursorOffsetFromSnippetStart;
        const pos = Math.max(0, end - delta - 1);
        elBody.setSelectionRange(pos, pos);
      }
    }
  };

  const SLASH_COMMANDS: SlashCommand[] = [
    {
      id: 'h2',
      label: 'Heading 2',
      hint: 'Major section heading',
      keywords: 'h2 heading section title',
      badge: 'H2',
      run: () => replaceSlashLineWith('## ', 3),
    },
    {
      id: 'h3',
      label: 'Heading 3',
      hint: 'Subsection heading',
      keywords: 'h3 subheading subtitle',
      badge: 'H3',
      run: () => replaceSlashLineWith('### ', 4),
    },
    {
      id: 'media',
      label: 'Upload Media',
      hint: 'Upload image, video, or audio file',
      keywords: 'image photo picture video audio upload file media',
      badge: 'IMG',
      run: () => {
        if (slashMode === 'slash') replaceSlashLineWith('', 0);
        elMediaFileInput.click();
      },
    },
    {
      id: 'library',
      label: 'Media Library',
      hint: 'Pick existing asset from public/assets/blog/',
      keywords: 'library gallery assets browse',
      badge: 'LIB',
      run: () => {
        if (slashMode === 'slash') replaceSlashLineWith('', 0);
        openMediaDrawer(false);
      },
    },
    {
      id: 'embed',
      label: 'Embed Media URL',
      hint: 'Insert external image, video, or audio URL',
      keywords: 'url embed link external image video',
      badge: 'URL',
      run: () => {
        if (slashMode === 'slash') replaceSlashLineWith('', 0);
        openMediaDrawer(true);
      },
    },
    {
      id: 'code-ts',
      label: 'Code Block (TypeScript)',
      hint: 'Fenced TypeScript snippet',
      keywords: 'code ts typescript snippet javascript js',
      badge: 'TS',
      run: () => replaceSlashLineWith('```ts\n\n```', 6),
    },
    {
      id: 'code-rs',
      label: 'Code Block (Rust)',
      hint: 'Fenced Rust snippet',
      keywords: 'code rs rust cargo',
      badge: 'RS',
      run: () => replaceSlashLineWith('```rust\n\n```', 8),
    },
    {
      id: 'code-glsl',
      label: 'Code Block (GLSL Shader)',
      hint: 'Fenced GLSL / WebGL shader snippet',
      keywords: 'code glsl shader webgl fragment vertex',
      badge: 'GLSL',
      run: () => replaceSlashLineWith('```glsl\n\n```', 8),
    },
    {
      id: 'code-sh',
      label: 'Code Block (Shell)',
      hint: 'Terminal / bash command block',
      keywords: 'code bash shell sh cli terminal command',
      badge: 'SH',
      run: () => replaceSlashLineWith('```bash\n\n```', 8),
    },
    {
      id: 'quote',
      label: 'Blockquote',
      hint: 'Callout or highlighted quotation',
      keywords: 'quote blockquote callout note',
      badge: '>',
      run: () => replaceSlashLineWith('> ', 2),
    },
    {
      id: 'ul',
      label: 'Bullet List',
      hint: 'Unordered list item',
      keywords: 'list bullet ul items',
      badge: '•',
      run: () => replaceSlashLineWith('- ', 2),
    },
    {
      id: 'ol',
      label: 'Numbered List',
      hint: 'Ordered step-by-step list',
      keywords: 'list numbered ol steps',
      badge: '1.',
      run: () => replaceSlashLineWith('1. ', 3),
    },
    {
      id: 'table',
      label: 'Comparison Table',
      hint: 'Insert 2-column Markdown table',
      keywords: 'table grid columns matrix',
      badge: 'TBL',
      run: () =>
        replaceSlashLineWith('| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |', 2),
    },
    {
      id: 'hr',
      label: 'Section Divider',
      hint: 'Horizontal rule separator',
      keywords: 'divider hr line separator rule',
      badge: '---',
      run: () => replaceSlashLineWith('---\n\n', 5),
    },
  ];

  const getFilteredSlashCommands = (): SlashCommand[] => {
    const q = slashQuery.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.id.includes(q) ||
        cmd.label.toLowerCase().includes(q) ||
        cmd.keywords.toLowerCase().includes(q)
    );
  };

  const closeSlashMenu = () => {
    slashMode = null;
    slashQuery = '';
    slashActiveIndex = 0;
    elSlashMenu?.classList.add('is-hidden');
    elBlockMenuBtn?.classList.remove('is-active');
  };

  const renderSlashMenu = () => {
    if (!elSlashMenu || !elSlashList || !slashMode) return;
    const cmds = getFilteredSlashCommands();
    if (!cmds.length) {
      elSlashList.innerHTML = '<div class="slash-empty">No matching blocks. Press Esc to close.</div>';
      return;
    }
    slashActiveIndex = Math.max(0, Math.min(slashActiveIndex, cmds.length - 1));
    if (elSlashHeader) {
      elSlashHeader.textContent =
        slashMode === 'slash'
          ? `INSERT BLOCK ${slashQuery ? `· /${slashQuery}` : '· TYPE TO FILTER'}`
          : 'INSERT BLOCK · ↑↓ SELECT · ENTER';
    }

    elSlashList.innerHTML = '';
    cmds.forEach((cmd, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `slash-item ${idx === slashActiveIndex ? 'is-selected' : ''}`;
      btn.innerHTML = `
        <span class="slash-badge">${escapeHtml(cmd.badge)}</span>
        <span class="slash-text">
          <span class="slash-label">${escapeHtml(cmd.label)}</span>
          <span class="slash-hint">${escapeHtml(cmd.hint)}</span>
        </span>
      `;
      btn.addEventListener('mouseenter', () => {
        slashActiveIndex = idx;
        elSlashList
          .querySelectorAll('.slash-item')
          .forEach((node, i) => node.classList.toggle('is-selected', i === idx));
      });
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        const modeBeforeClose = slashMode;
        slashMode = modeBeforeClose;
        cmd.run();
        closeSlashMenu();
      });
      elSlashList.appendChild(btn);
    });

    const activeBtn = elSlashList.querySelector<HTMLElement>('.slash-item.is-selected');
    activeBtn?.scrollIntoView({ block: 'nearest' });
  };

  const detectSlashTrigger = () => {
    const pos = elBody.selectionStart ?? 0;
    if (pos !== elBody.selectionEnd) {
      if (slashMode === 'slash') closeSlashMenu();
      return;
    }
    const lineStart = elBody.value.lastIndexOf('\n', pos - 1) + 1;
    const beforeCursor = elBody.value.slice(lineStart, pos);
    const match = beforeCursor.match(/^\/([a-z0-9-]*)$/i);
    if (match) {
      slashMode = 'slash';
      slashLineStart = lineStart;
      slashQuery = match[1] || '';
      slashActiveIndex = 0;
      elSlashMenu?.classList.remove('is-hidden');
      renderSlashMenu();
    } else if (slashMode === 'slash') {
      closeSlashMenu();
    }
  };

  // --- Focus / Zen Mode ---
  const setFocusMode = (next: boolean) => {
    isFocusMode = next;
    elRoot?.classList.toggle('is-blog-focus', next);
    elFocusBtn?.classList.toggle('is-active', next);
    elFocusBtn?.setAttribute('aria-pressed', String(next));
    if (next) {
      // Default to distraction-free WRITE view unless already in split/preview by user choice
      if (elPanes?.getAttribute('data-mode') === 'preview') {
        elPanes.setAttribute('data-mode', 'write');
      }
      elBody.focus();
    }
  };

  // --- Media Library ---
  const renderMediaGrid = () => {
    if (elMediaCount) elMediaCount.textContent = `(${mediaFiles.length})`;
    if (!elMediaGrid) return;

    if (!mediaFiles.length) {
      elMediaGrid.innerHTML =
        '<div class="media-empty">No uploaded media in public/assets/blog/ yet.</div>';
      return;
    }

    elMediaGrid.innerHTML = '';
    for (const item of mediaFiles) {
      const card = document.createElement('div');
      card.className = 'media-card';

      const thumb = document.createElement('div');
      thumb.className = 'media-thumb';
      if (item.kind === 'image') {
        thumb.innerHTML = `<img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.name)}" loading="lazy" /><span class="media-kind-badge">IMG</span>`;
      } else if (item.kind === 'video') {
        thumb.innerHTML = `<video src="${escapeHtml(item.url)}" muted preload="metadata" playsinline></video><span class="media-kind-badge">VID</span>`;
      } else {
        thumb.innerHTML = `<span class="media-audio-label">AUDIO</span><span class="media-kind-badge">AUD</span>`;
      }

      const meta = document.createElement('div');
      meta.className = 'media-meta';
      meta.innerHTML = `<span class="media-name" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</span><span class="media-size">${escapeHtml(formatBytes(item.size))}</span>`;

      const actions = document.createElement('div');
      actions.className = 'media-actions';

      const insertBtn = document.createElement('button');
      insertBtn.type = 'button';
      insertBtn.className = 'media-act-btn';
      insertBtn.textContent = 'INSERT';
      insertBtn.addEventListener('click', () => {
        const defaultAlt = item.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
        insertSnippetAtCursor(buildMediaSnippet(item.url, item.kind, defaultAlt));
        ctx.setStatus(`Inserted ${item.url}`, 'ok');
      });
      actions.appendChild(insertBtn);

      if (item.kind === 'image') {
        const coverBtn = document.createElement('button');
        coverBtn.type = 'button';
        coverBtn.className = 'media-act-btn';
        coverBtn.textContent = 'COVER';
        coverBtn.addEventListener('click', () => {
          elCover.value = item.url;
          setDirty(true);
          syncPreview();
          ctx.setStatus(`Set cover image to ${item.url}`, 'ok');
        });
        actions.appendChild(coverBtn);
      }

      if (ctx.isDev) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'media-act-btn media-act-del';
        delBtn.textContent = '×';
        delBtn.title = `Delete ${item.name}`;
        delBtn.addEventListener('click', () => deleteMediaFile(item.name));
        actions.appendChild(delBtn);
      }

      card.append(thumb, meta, actions);
      elMediaGrid.appendChild(card);
    }
  };

  const refreshMediaLibrary = async () => {
    if (!ctx.isDev) return renderMediaGrid();
    try {
      const json = await apiJson<{ files: MediaAsset[] }>('/__blog-api/media');
      mediaFiles = json.files || [];
      renderMediaGrid();
    } catch {
      // Ignore offline errors
    }
  };

  const handleMediaUpload = async (
    fileList: FileList | File[],
    mode: 'insert' | 'cover' = 'insert'
  ) => {
    if (!ctx.isDev) return;
    const files = Array.from(fileList).filter((f) => f && f.size > 0);
    if (!files.length) return;

    const slugPrefix = (elSlug.value.trim() || slugify(elTitle.value)).toLowerCase();
    const snippets: string[] = [];
    let lastAsset: MediaAsset | null = null;

    try {
      for (const file of files) {
        ctx.setStatus(`Uploading ${file.name || 'media'}...`);
        const uploaded = await uploadBinaryAsset('/__blog-api/media', file, slugPrefix);
        lastAsset = uploaded;
        if (mode === 'insert') {
          const alt = uploaded.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
          snippets.push(buildMediaSnippet(uploaded.url, uploaded.kind, alt));
        }
      }

      if (mode === 'cover' && lastAsset) {
        elCover.value = lastAsset.url;
        setDirty(true);
        syncPreview();
        ctx.setStatus(`Uploaded cover to public/assets/blog/${lastAsset.name}`, 'ok');
      } else if (snippets.length > 0) {
        insertSnippetAtCursor(snippets.join('\n\n'));
        ctx.setStatus(
          snippets.length === 1 && lastAsset
            ? `Uploaded & inserted public/assets/blog/${lastAsset.name}`
            : `Uploaded & inserted ${snippets.length} media files`,
          'ok'
        );
      }
      await Promise.all([refreshMediaLibrary(), ctx.refreshGitStatus()]);
    } catch (err) {
      ctx.setStatus(`Media upload error: ${(err as Error).message}`, 'error');
    }
  };

  const deleteMediaFile = async (name: string) => {
    if (!ctx.isDev || !confirm(`Delete public/assets/blog/${name}?`)) return;
    try {
      const data = await apiJson<{ deleted: string }>(
        `/__blog-api/media?name=${encodeURIComponent(name)}`,
        { method: 'DELETE' }
      );
      if (elCover.value.trim() === `/assets/blog/${name}`) {
        elCover.value = '';
        setDirty(true);
        syncPreview();
      }
      await Promise.all([refreshMediaLibrary(), ctx.refreshGitStatus()]);
      ctx.setStatus(`Deleted public/assets/blog/${data.deleted}`, 'ok');
    } catch (err) {
      ctx.setStatus(`Media delete error: ${(err as Error).message}`, 'error');
    }
  };

  // --- Sidebar & Post Lifecycle ---
  const renderSidebar = () => {
    if (elTabCount) elTabCount.textContent = `(${posts.length})`;
    if (!elList) return;
    elList.innerHTML = '';

    const query = (elSidebarSearch?.value || '').trim().toLowerCase();
    const filtered = posts.filter((p) => {
      const statusOk =
        statusFilter === 'all' || (statusFilter === 'draft' ? p.draft : !p.draft);
      const textOk =
        !query ||
        p.title.toLowerCase().includes(query) ||
        p.slug.toLowerCase().includes(query) ||
        (p.tags || []).join(' ').toLowerCase().includes(query);
      return statusOk && textOk;
    });

    if (!filtered.length) {
      elList.innerHTML = '<div class="media-empty">No matching blog posts.</div>';
      return;
    }

    for (const p of filtered) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sidebar-post-btn ${!isNewPost && p.slug === originalSlug ? 'is-active' : ''}`;
      btn.dataset.selectSlug = p.slug;
      const thumbHtml =
        p.cover && isSafeMediaUrl(p.cover)
          ? `<div class="sp-thumb"><img src="${escapeHtml(p.cover)}" alt="" loading="lazy" /></div>`
          : '';
      btn.innerHTML = `
        <div class="sp-row">
          ${thumbHtml}
          <div class="sp-info">
            <span class="sp-title">${escapeHtml(p.title)}</span>
            <span class="sp-meta">${escapeHtml(p.date.replaceAll('-', '.'))}${
              p.draft ? ' · <span class="sp-draft-tag">DRAFT</span>' : ''
            }</span>
          </div>
        </div>
      `;
      btn.addEventListener('click', () => {
        if (formDirty && !confirm('Discard unsaved edits to current post?')) return;
        loadPost(p);
      });
      elList.appendChild(btn);
    }
  };

  const loadPost = (post: EditorPost) => {
    closeSlashMenu();
    isNewPost = false;
    slugManuallyEdited = false;
    originalSlug = post.slug;

    elTitle.value = post.title;
    elSlug.value = post.slug;
    elDate.value = post.date;
    const autoEstimate = estimateReadTime(post.body || '').label;
    elReadTime.value = post.readTime || autoEstimate;
    readTimeManuallyEdited = Boolean(post.readTime && post.readTime.trim() !== autoEstimate);
    tagItems = [...(post.tags || [])];
    elSummary.value = post.summary || '';
    elCover.value = post.cover || '';
    elDraft.checked = Boolean(post.draft);
    elBody.value = post.body || '';

    autoResizeSummary();
    setDirty(false);
    renderTagChips();
    syncPreview();
    renderSidebar();
    syncPostUrlParam(post.slug);
    checkForRecovery(post);
    ctx.setStatus(`Editing src/content/blog/${post.slug}.md`);
  };

  const startNewPost = () => {
    if (formDirty && !confirm('Discard unsaved edits to current post?')) return;
    closeSlashMenu();
    isNewPost = true;
    slugManuallyEdited = false;
    readTimeManuallyEdited = false;
    originalSlug = '';

    const today = new Date().toISOString().slice(0, 10);
    elTitle.value = '';
    elSlug.value = '';
    elDate.value = today;
    elReadTime.value = '1 min';
    tagItems = [];
    elSummary.value = '';
    elCover.value = '';
    elDraft.checked = true; // Safe default: start new drafts privately until switched to Published
    elBody.value = '';

    autoResizeSummary();
    setDirty(false);
    renderTagChips();
    syncPreview();
    renderSidebar();
    syncPostUrlParam('');
    checkForRecovery({
      slug: '',
      title: '',
      date: today,
      summary: '',
      cover: '',
      tags: [],
      readTime: '1 min',
      draft: true,
      body: '',
    });
    ctx.setStatus('New draft ready — type a title, or type / in the editor to insert blocks');
    elTitle.focus();
  };

  const duplicateCurrentPost = () => {
    if (formDirty && !confirm('Duplicate current draft into a new post?')) return;
    closeSlashMenu();
    const srcTitle = elTitle.value.trim() || 'Untitled post';
    const baseSlug = (elSlug.value.trim() || slugify(srcTitle) || 'post') + '-copy';
    const candidate = makeUniqueSlug(baseSlug);

    isNewPost = true;
    slugManuallyEdited = true;
    originalSlug = '';
    elTitle.value = `${srcTitle} (Copy)`;
    elSlug.value = candidate;
    elDate.value = new Date().toISOString().slice(0, 10);
    elDraft.checked = true;
    hideRecoveryBanner();
    setDirty(true);
    renderSidebar();
    syncPreview();
    ctx.setStatus(`Duplicated into draft "${candidate}" — click SAVE DRAFT (⌘S) to create.`);
  };

  const refreshFromDisk = async (selectSlug?: string, force = false) => {
    if (!ctx.isDev) return;
    try {
      const json = await apiJson<{ posts: EditorPost[] }>('/__blog-api/posts');
      if (!force && formDirty) return;
      posts = json.posts || [];
      renderSidebar();
      renderTagChips();
      if (selectSlug) {
        const target = posts.find((p) => p.slug === selectSlug);
        if (target) loadPost(target);
      }
    } catch {
      // Fallback to SSR snapshot
    }
  };

  const save = async () => {
    if (!ctx.isDev) return;
    const title = elTitle.value.trim();
    if (!title) {
      ctx.setStatus('Enter a post title before saving.', 'error');
      elTitle.focus();
      return;
    }

    if (elTagsInput?.value.trim()) {
      addTagItems(elTagsInput.value);
      elTagsInput.value = '';
    }

    let slug = elSlug.value.trim().toLowerCase();
    if (!slug) {
      slug = makeUniqueSlug(slugify(title) || suggestFallbackSlug('post', elDate.value));
      elSlug.value = slug;
    }

    if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) {
      toggleSettingsDrawer(true);
      elSlug.focus();
      ctx.setStatus('Slug must use lowercase letters, numbers, and hyphens only.', 'error');
      return;
    }

    const readTime = elReadTime.value.trim() || estimateReadTime(elBody.value).label;
    elReadTime.value = readTime;

    const keyBeforeSave = getDraftKey();
    const payload = {
      slug,
      originalSlug: isNewPost ? '' : originalSlug,
      title,
      date: elDate.value || new Date().toISOString().slice(0, 10),
      summary: elSummary.value.replace(/[\r\n]+/g, ' ').trim(),
      cover: elCover.value.trim(),
      tags: tagItems,
      readTime,
      draft: elDraft.checked,
      body: elBody.value,
    };

    try {
      ctx.setStatus(`Saving src/content/blog/${slug}.md...`);
      const data = await apiJson<{ file: string }>('/__blog-api/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      clearLocalBackup(keyBeforeSave);
      clearLocalBackup(`${DRAFT_STORAGE_PREFIX}${slug}`);
      hideRecoveryBanner();
      isNewPost = false;
      slugManuallyEdited = false;
      originalSlug = slug;
      setDirty(false);
      await Promise.all([
        refreshFromDisk(slug, true),
        ctx.refreshGitStatus(`content(blog): update ${slug}`),
      ]);
      ctx.setStatus(`Saved ${data.file}${payload.draft ? ' (Draft)' : ' (Published)'}`, 'ok');
    } catch (err) {
      ctx.setStatus(`Save error: ${(err as Error).message}`, 'error');
    }
  };

  const deleteCurrentPost = async () => {
    if (!ctx.isDev || !originalSlug) return;
    if (!confirm(`Delete src/content/blog/${originalSlug}.md?`)) return;
    const deletedKey = getDraftKey();
    try {
      const data = await apiJson<{ deleted: string }>(
        `/__blog-api/posts?slug=${encodeURIComponent(originalSlug)}`,
        { method: 'DELETE' }
      );
      clearLocalBackup(deletedKey);
      hideRecoveryBanner();
      setDirty(false);
      await Promise.all([
        refreshFromDisk(undefined, true),
        ctx.refreshGitStatus(`content(blog): remove ${data.deleted}`),
      ]);
      if (posts.length > 0) loadPost(posts[0]);
      else startNewPost();
      ctx.setStatus(`Deleted ${data.deleted}.md`, 'ok');
    } catch (err) {
      ctx.setStatus(`Delete error: ${(err as Error).message}`, 'error');
    }
  };

  const exportMarkdown = () => {
    const slug = (
      elSlug.value.trim() ||
      slugify(elTitle.value) ||
      suggestFallbackSlug('post', elDate.value)
    ).toLowerCase();
    const esc = (s: string) =>
      s
        .replace(/[\r\n]+/g, ' ')
        .trim()
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"');
    const tags = tagItems.map((t) => `"${esc(t)}"`).join(', ');
    const cover = elCover.value.trim();
    const md = [
      '---',
      `title: "${esc(elTitle.value)}"`,
      `date: "${esc(elDate.value || new Date().toISOString().slice(0, 10))}"`,
      `summary: "${esc(elSummary.value)}"`,
      ...(cover ? [`cover: "${esc(cover)}"`] : []),
      `tags: [${tags}]`,
      `readTime: "${esc(elReadTime.value || estimateReadTime(elBody.value).label)}"`,
      ...(elDraft.checked ? ['draft: true'] : []),
      '---',
      '',
      elBody.value,
      '',
    ].join('\n');

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug}.md`;
    a.click();
    URL.revokeObjectURL(url);
    ctx.setStatus(`Exported ${slug}.md`, 'ok');
  };

  // --- Wire Events ---
  elTitle.addEventListener('input', () => {
    if (isNewPost && !slugManuallyEdited) {
      const latinSlug = slugify(elTitle.value);
      elSlug.value = latinSlug || (elTitle.value.trim() ? makeUniqueSlug(suggestFallbackSlug('post', elDate.value)) : '');
    }
    setDirty(true);
    syncPreview();
  });

  elTitle.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      elSummary.focus();
    }
  });

  elSummary.addEventListener('input', () => {
    autoResizeSummary();
    setDirty(true);
    syncPreview();
  });

  elSummary.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      elBody.focus();
    }
  });

  elSlug.addEventListener('input', () => {
    if (isNewPost) slugManuallyEdited = Boolean(elSlug.value.trim());
    setDirty(true);
    syncPreview();
  });

  elSlugAutoBtn?.addEventListener('click', () => {
    slugManuallyEdited = false;
    elSlug.value = makeUniqueSlug(slugify(elTitle.value) || suggestFallbackSlug('post', elDate.value));
    setDirty(true);
    syncPreview();
  });

  elReadTime.addEventListener('input', () => {
    readTimeManuallyEdited = Boolean(elReadTime.value.trim());
    setDirty(true);
    syncPreview();
  });

  elReadTimeAutoBtn?.addEventListener('click', () => {
    readTimeManuallyEdited = false;
    elReadTime.value = estimateReadTime(elBody.value).label;
    setDirty(true);
    syncPreview();
  });

  [elDate, elCover, elDraft].forEach((el) =>
    el.addEventListener('input', () => {
      setDirty(true);
      syncPreview();
    })
  );

  elStatusBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextDraft = btn.dataset.edPublishState === 'draft';
      if (elDraft.checked !== nextDraft) {
        elDraft.checked = nextDraft;
        setDirty(true);
        syncPreview();
      }
    });
  });

  elSettingsToggleBtn?.addEventListener('click', () => toggleSettingsDrawer());

  // Tags input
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
    } else if (e.key === 'Backspace' && !elTagsInput.value && tagItems.length > 0) {
      tagItems.pop();
      setDirty(true);
      renderTagChips();
      syncPreview();
    }
  });

  // Recovery banner actions
  elRecoveryRestoreBtn?.addEventListener('click', () => {
    if (!pendingRecovery) return;
    const snap = pendingRecovery;
    elTitle.value = snap.title;
    elSlug.value = snap.slug;
    elDate.value = snap.date;
    elReadTime.value = snap.readTime;
    tagItems = [...(snap.tags || [])];
    elSummary.value = snap.summary;
    elCover.value = snap.cover;
    elDraft.checked = Boolean(snap.draft);
    elBody.value = snap.body;
    autoResizeSummary();
    hideRecoveryBanner();
    renderTagChips();
    setDirty(true);
    syncPreview();
    ctx.setStatus('Restored unsaved local draft backup.', 'ok');
  });

  elRecoveryDiscardBtn?.addEventListener('click', () => {
    clearLocalBackup();
    hideRecoveryBanner();
    ctx.setStatus('Discarded local draft backup.');
  });

  // Body writing experience: slash menu, shortcuts, smart lists, Tab indent, scroll sync
  elBody.addEventListener('input', () => {
    setDirty(true);
    syncPreview();
    detectSlashTrigger();
  });

  elBody.addEventListener('click', () => {
    if (slashMode === 'slash') detectSlashTrigger();
  });

  elBody.addEventListener('keydown', (e) => {
    // 1. Handle Slash Command Menu navigation when open
    if (slashMode) {
      const cmds = getFilteredSlashCommands();
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSlashMenu();
        return;
      }
      if (e.key === 'ArrowDown' && cmds.length > 0) {
        e.preventDefault();
        slashActiveIndex = (slashActiveIndex + 1) % cmds.length;
        renderSlashMenu();
        return;
      }
      if (e.key === 'ArrowUp' && cmds.length > 0) {
        e.preventDefault();
        slashActiveIndex = (slashActiveIndex - 1 + cmds.length) % cmds.length;
        renderSlashMenu();
        return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && cmds.length > 0) {
        e.preventDefault();
        const chosen = cmds[slashActiveIndex];
        if (chosen) {
          chosen.run();
          closeSlashMenu();
        }
        return;
      }
    }

    // 2. Formatting hotkeys (Cmd/Ctrl + B/I/E/K/Shift+X)
    if (e.metaKey || e.ctrlKey) {
      const key = e.key.toLowerCase();
      if (key === 'b') {
        e.preventDefault();
        wrapSelection('**', '**', 'bold text');
        return;
      }
      if (key === 'i') {
        e.preventDefault();
        wrapSelection('*', '*', 'italic text');
        return;
      }
      if (key === 'e') {
        e.preventDefault();
        wrapSelection('`', '`', 'code');
        return;
      }
      if (key === 'k') {
        e.preventDefault();
        insertSmartLink();
        return;
      }
      if (e.shiftKey && key === 'x') {
        e.preventDefault();
        wrapSelection('~~', '~~', 'strikethrough');
        return;
      }
      if (e.shiftKey && key === 'f') {
        e.preventDefault();
        setFocusMode(!isFocusMode);
        return;
      }
    }

    // 3. Tab / Shift+Tab indentation inside textarea
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = elBody.selectionStart;
      const end = elBody.selectionEnd;
      if (start === end && !e.shiftKey) {
        elBody.setRangeText('  ', start, end, 'end');
      } else {
        const lineStart = elBody.value.lastIndexOf('\n', start - 1) + 1;
        const block = elBody.value.slice(lineStart, end);
        const lines = block.split('\n');
        const updated = e.shiftKey
          ? lines.map((l) => l.replace(/^ {1,2}/, '')).join('\n')
          : lines.map((l) => `  ${l}`).join('\n');
        elBody.setRangeText(updated, lineStart, end, 'select');
      }
      setDirty(true);
      syncPreview();
      return;
    }

    // 4. Smart list & blockquote continuation on Enter
    if (e.key === 'Enter' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const pos = elBody.selectionStart;
      if (pos === elBody.selectionEnd) {
        const lineStart = elBody.value.lastIndexOf('\n', pos - 1) + 1;
        const currentLine = elBody.value.slice(lineStart, pos);

        // Empty list/quote marker -> exit list cleanly
        const emptyMarker = currentLine.match(/^(\s*)(?:[-*+]|\d+\.|>)\s*$/);
        if (emptyMarker) {
          e.preventDefault();
          elBody.setRangeText('', lineStart, pos, 'end');
          setDirty(true);
          syncPreview();
          return;
        }

        // Unordered list continuation
        const ulMatch = currentLine.match(/^(\s*)([-*+])\s+(.+)$/);
        if (ulMatch) {
          e.preventDefault();
          elBody.setRangeText(`\n${ulMatch[1]}${ulMatch[2]} `, pos, pos, 'end');
          setDirty(true);
          syncPreview();
          return;
        }

        // Ordered list continuation
        const olMatch = currentLine.match(/^(\s*)(\d+)\.\s+(.+)$/);
        if (olMatch) {
          e.preventDefault();
          const nextNum = Number(olMatch[2]) + 1;
          elBody.setRangeText(`\n${olMatch[1]}${nextNum}. `, pos, pos, 'end');
          setDirty(true);
          syncPreview();
          return;
        }

        // Blockquote continuation
        const quoteMatch = currentLine.match(/^(\s*>)\s+(.+)$/);
        if (quoteMatch) {
          e.preventDefault();
          elBody.setRangeText(`\n${quoteMatch[1]} `, pos, pos, 'end');
          setDirty(true);
          syncPreview();
          return;
        }
      }
    }
  });

  // Proportional scroll sync in Split mode
  elBody.addEventListener('scroll', () => {
    if (!elPreviewPane || elPanes?.getAttribute('data-mode') !== 'split') return;
    const maxBody = elBody.scrollHeight - elBody.clientHeight;
    const maxPrev = elPreviewPane.scrollHeight - elPreviewPane.clientHeight;
    if (maxBody > 20 && maxPrev > 20) {
      elPreviewPane.scrollTop = (elBody.scrollTop / maxBody) * maxPrev;
    }
  });

  // Block menu toolbar button
  elBlockMenuBtn?.addEventListener('click', () => {
    if (slashMode === 'button') {
      closeSlashMenu();
    } else {
      slashMode = 'button';
      slashQuery = '';
      slashActiveIndex = 0;
      elSlashMenu?.classList.remove('is-hidden');
      elBlockMenuBtn.classList.add('is-active');
      renderSlashMenu();
    }
  });

  document.addEventListener('click', (e) => {
    if (!slashMode) return;
    const target = e.target as Node;
    if (elSlashMenu?.contains(target) || elBlockMenuBtn?.contains(target) || target === elBody) {
      return;
    }
    closeSlashMenu();
  });

  // Cover banner interactions
  elCoverBannerEmpty?.addEventListener('click', () => elCoverFileInput.click());
  elCoverBannerEmpty?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      elCoverFileInput.click();
    }
  });
  elCoverChangeBtn?.addEventListener('click', () => elCoverFileInput.click());
  elCoverPickLibBtn?.addEventListener('click', () => openMediaDrawer(false));
  elCoverFileInput?.addEventListener('change', () => {
    if (elCoverFileInput.files?.length) {
      handleMediaUpload(elCoverFileInput.files, 'cover');
      elCoverFileInput.value = '';
    }
  });
  elCoverClearBtn?.addEventListener('click', () => {
    elCover.value = '';
    setDirty(true);
    syncPreview();
    ctx.setStatus('Removed cover image');
  });
  bindFileDropTarget(elCoverBanner, (files) => handleMediaUpload(files, 'cover'));

  // Media toolbar & drawer
  elMediaUploadBtn?.addEventListener('click', () => elMediaFileInput.click());
  elMediaFileInput?.addEventListener('change', () => {
    if (elMediaFileInput.files?.length) {
      handleMediaUpload(elMediaFileInput.files, 'insert');
      elMediaFileInput.value = '';
    }
  });

  elMediaToggleBtn?.addEventListener('click', () => {
    const willOpen = elMediaDrawer?.classList.contains('is-hidden') ?? false;
    elMediaDrawer?.classList.toggle('is-hidden', !willOpen);
    elMediaToggleBtn.classList.toggle('is-active', willOpen);
    elMediaToggleBtn.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) refreshMediaLibrary();
  });

  elMediaDropzone?.addEventListener('click', () => elMediaFileInput.click());
  elMediaDropzone?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      elMediaFileInput.click();
    }
  });

  elMediaUrlInsertBtn?.addEventListener('click', () => {
    const url = elMediaUrlInput.value.trim();
    if (!url || !isSafeMediaUrl(url)) {
      ctx.setStatus('Enter a valid relative (/assets/...) or https:// media URL.', 'error');
      return;
    }
    const kind = inferMediaKind(url);
    insertSnippetAtCursor(buildMediaSnippet(url, kind, elMediaAltInput.value));
    elMediaUrlInput.value = '';
    elMediaAltInput.value = '';
    ctx.setStatus(`Inserted ${kind} from URL`, 'ok');
  });

  elMediaUrlCoverBtn?.addEventListener('click', () => {
    const url = elMediaUrlInput.value.trim();
    if (!url || !isSafeMediaUrl(url)) {
      ctx.setStatus('Enter a valid image URL to use as cover.', 'error');
      return;
    }
    elCover.value = url;
    setDirty(true);
    syncPreview();
    ctx.setStatus(`Set cover image to ${url}`, 'ok');
  });

  bindFileDropTarget(
    elWritePane,
    (files) => handleMediaUpload(files, 'insert'),
    (active) => {
      if (elWriteHint) {
        elWriteHint.textContent = active
          ? 'RELEASE TO UPLOAD & INSERT MEDIA'
          : 'TYPE / FOR BLOCKS · DROP OR PASTE MEDIA';
      }
    }
  );
  bindFileDropTarget(elMediaDropzone, (files) => handleMediaUpload(files, 'insert'));

  elBody.addEventListener('paste', (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (
        item.kind === 'file' &&
        (item.type.startsWith('image/') ||
          item.type.startsWith('video/') ||
          item.type.startsWith('audio/'))
      ) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      handleMediaUpload(files, 'insert');
    }
  });

  document.querySelectorAll<HTMLButtonElement>('[data-md-wrap]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const action = btn.dataset.mdWrap || '';
      if (action === '__link__') {
        insertSmartLink();
        return;
      }
      if (action === '__table__') {
        insertSnippetAtCursor('| Column A | Column B |\n| --- | --- |\n| Value 1 | Value 2 |');
        return;
      }
      const pattern = action.replace(/\\n/g, '\n');
      const [before, after = ''] = pattern.split('|');
      wrapSelection(before, after, 'text');
    });
  });

  const modeBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-pane-mode]'));
  modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.paneMode || 'split';
      modeBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      elPanes?.setAttribute('data-mode', mode);
    });
  });

  elFocusBtn?.addEventListener('click', () => setFocusMode(!isFocusMode));
  elFocusExitBtn?.addEventListener('click', () => setFocusMode(false));
  elFocusSaveBtn?.addEventListener('click', save);

  elSidebarSearch?.addEventListener('input', renderSidebar);
  const statusBtns = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-ed-status-filter]')
  );
  statusBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      statusFilter = (btn.dataset.edStatusFilter as 'all' | 'published' | 'draft') || 'all';
      statusBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      renderSidebar();
    });
  });

  document.getElementById('ed-new-btn')?.addEventListener('click', startNewPost);
  document.getElementById('ed-dup-btn')?.addEventListener('click', duplicateCurrentPost);
  document.getElementById('ed-save-btn')?.addEventListener('click', save);
  document.getElementById('ed-delete-btn')?.addEventListener('click', deleteCurrentPost);
  document.getElementById('ed-export-btn')?.addEventListener('click', exportMarkdown);

  // Initial load (respects ?post=slug or ?new=1)
  const params = new URLSearchParams(window.location.search);
  const requestedPost = params.get('post');
  if (params.get('new') === '1') {
    startNewPost();
  } else if (requestedPost) {
    const found = posts.find((p) => p.slug === requestedPost);
    if (found) loadPost(found);
    else if (posts.length > 0) loadPost(posts[0]);
    else startNewPost();
  } else if (posts.length > 0) {
    loadPost(posts[0]);
  } else {
    startNewPost();
  }

  refreshFromDisk(requestedPost || undefined);
  refreshMediaLibrary();

  return {
    save,
    isDirty: () => formDirty,
    exitFocus: () => {
      if (isFocusMode) setFocusMode(false);
    },
  };
}
