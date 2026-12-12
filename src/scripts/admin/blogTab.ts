import {
  apiJson,
  bindFileDropTarget,
  escapeHtml,
  formatBytes,
  isSafeMediaUrl,
  slugify,
  splitCommaList,
  uploadBinaryAsset,
  type AdminContext,
  type MediaAsset,
} from './shared';

interface EditorPost {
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

function formatInline(raw: string): string {
  let out = escapeHtml(raw);
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(
    /!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/[^\s)]+|blob:[^\s)]+)\)/g,
    '<img src="$2" alt="$1" loading="lazy" />'
  );
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  out = out.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
  );
  return out;
}

function renderMarkdownPreview(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let inCode = false;
  let codeBuf: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  let tableRows: string[][] = [];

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
    const bodyRows = tableRows.length > 1 && isSeparatorRow(tableRows[1]) ? tableRows.slice(2) : tableRows.slice(1);
    html.push(
      `<table><thead><tr>${header
        .map((c) => `<th>${formatInline(c)}</th>`)
        .join('')}</tr></thead><tbody>${bodyRows
        .map((row) => `<tr>${row.map((c) => `<td>${formatInline(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody></table>`
    );
    tableRows = [];
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      flushList();
      flushTable();
      if (!inCode) {
        inCode = true;
        codeBuf = [];
      } else {
        html.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`);
        inCode = false;
      }
      continue;
    }

    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      flushTable();
      continue;
    }

    if (/^\|.+\|$/.test(trimmed)) {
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
      flushList();
      html.push('<hr />');
      continue;
    }

    const standaloneImg = trimmed.match(
      /^!\[([^\]]*)\]\((https?:\/\/[^\s)]+|\/[^\s)]+|blob:[^\s)]+)\)$/
    );
    if (standaloneImg) {
      flushList();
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
      flushList();
      html.push(`<video src="${escapeHtml(videoMatch[1])}" controls playsinline></video>`);
      continue;
    }

    const audioMatch = trimmed.match(/^<audio\b[^>]*\bsrc=["']([^"']+)["'][^>]*>[\s\S]*<\/audio>$/i);
    if (audioMatch && isSafeMediaUrl(audioMatch[1])) {
      flushList();
      html.push(`<audio src="${escapeHtml(audioMatch[1])}" controls></audio>`);
      continue;
    }

    if (trimmed.startsWith('### ')) {
      flushList();
      html.push(`<h3>${formatInline(trimmed.slice(4))}</h3>`);
    } else if (trimmed.startsWith('## ')) {
      flushList();
      html.push(`<h2>${formatInline(trimmed.slice(3))}</h2>`);
    } else if (trimmed.startsWith('# ')) {
      flushList();
      html.push(`<h2>${formatInline(trimmed.slice(2))}</h2>`);
    } else if (trimmed.startsWith('> ')) {
      flushList();
      html.push(`<blockquote>${formatInline(trimmed.slice(2))}</blockquote>`);
    } else if (/^[-*]\s+/.test(trimmed)) {
      if (listType !== 'ul') {
        flushList();
        html.push('<ul>');
        listType = 'ul';
      }
      html.push(`<li>${formatInline(trimmed.replace(/^[-*]\s+/, ''))}</li>`);
    } else if (/^\d+\.\s+/.test(trimmed)) {
      if (listType !== 'ol') {
        flushList();
        html.push('<ol>');
        listType = 'ol';
      }
      html.push(`<li>${formatInline(trimmed.replace(/^\d+\.\s+/, ''))}</li>`);
    } else {
      flushList();
      html.push(`<p>${formatInline(trimmed)}</p>`);
    }
  }

  flushList();
  flushTable();
  if (inCode) {
    html.push(`<pre><code>${escapeHtml(codeBuf.join('\n'))}</code></pre>`);
  }

  return html.join('\n');
}

export function initBlogTab(
  ctx: AdminContext,
  initialPosts: EditorPost[]
): { save: () => Promise<void>; isDirty: () => boolean } {
  let posts = [...initialPosts];
  let mediaFiles: MediaAsset[] = [];
  let originalSlug = '';
  let isNewPost = false;
  let formDirty = false;
  let statusFilter: 'all' | 'published' | 'draft' = 'all';

  const elTabCount = document.getElementById('tab-blog-count');
  const elDirtyPill = document.getElementById('ed-dirty-pill');
  const elSidebarSearch = document.getElementById('ed-sidebar-search') as HTMLInputElement | null;
  const elList = document.getElementById('ed-post-list');
  const elTitle = document.getElementById('ed-title') as HTMLInputElement;
  const elSlug = document.getElementById('ed-slug') as HTMLInputElement;
  const elDate = document.getElementById('ed-date') as HTMLInputElement;
  const elReadTime = document.getElementById('ed-readtime') as HTMLInputElement;
  const elTags = document.getElementById('ed-tags') as HTMLInputElement;
  const elSummary = document.getElementById('ed-summary') as HTMLInputElement;
  const elCoverDropzone = document.getElementById('ed-cover-dropzone');
  const elCover = document.getElementById('ed-cover') as HTMLInputElement;
  const elCoverThumb = document.getElementById('ed-cover-thumb');
  const elCoverUploadBtn = document.getElementById('ed-cover-upload-btn');
  const elCoverClearBtn = document.getElementById('ed-cover-clear-btn');
  const elCoverFileInput = document.getElementById('ed-cover-file-input') as HTMLInputElement;
  const elDraft = document.getElementById('ed-draft') as HTMLInputElement;
  const elBody = document.getElementById('ed-body') as HTMLTextAreaElement;
  const elWritePane = document.getElementById('ed-write-pane');
  const elWriteHint = document.getElementById('ed-write-hint');
  const elPreviewTitle = document.getElementById('ed-preview-title');
  const elPreviewSummary = document.getElementById('ed-preview-summary');
  const elPreviewCover = document.getElementById('ed-preview-cover');
  const elPreviewBody = document.getElementById('ed-preview-body');
  const elViewBtn = document.getElementById('ed-view-btn') as HTMLAnchorElement | null;
  const elPanes = document.getElementById('ed-panes');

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

  const setDirty = (dirty: boolean) => {
    formDirty = dirty;
    elDirtyPill?.classList.toggle('is-hidden', !dirty);
  };

  const syncCoverVisuals = () => {
    const coverUrl = elCover.value.trim();
    const valid = Boolean(coverUrl && isSafeMediaUrl(coverUrl));

    if (elCoverThumb) {
      if (valid) {
        elCoverThumb.classList.remove('is-empty');
        elCoverThumb.innerHTML = `<img src="${escapeHtml(coverUrl)}" alt="Cover preview" />`;
      } else {
        elCoverThumb.classList.add('is-empty');
        elCoverThumb.innerHTML = '<span>NO COVER</span>';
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

  const syncPreview = () => {
    if (elPreviewTitle) elPreviewTitle.textContent = elTitle.value.trim() || 'Untitled post';
    if (elPreviewSummary) elPreviewSummary.textContent = elSummary.value.trim();
    syncCoverVisuals();
    if (elPreviewBody) elPreviewBody.innerHTML = renderMarkdownPreview(elBody.value);
    if (elViewBtn) {
      const slug = elSlug.value.trim();
      elViewBtn.href = !isNewPost && slug && !elDraft.checked ? `/blog/${slug}` : '/blog';
    }
  };

  const insertSnippetAtCursor = (snippet: string) => {
    const start = elBody.selectionStart ?? elBody.value.length;
    const end = elBody.selectionEnd ?? elBody.value.length;
    const before = elBody.value.slice(0, start);
    const after = elBody.value.slice(end);
    const lead = before.length > 0 && !before.endsWith('\n') ? '\n\n' : '';
    const trail = after.length > 0 && !after.startsWith('\n') ? '\n\n' : '\n';
    elBody.setRangeText(`${lead}${snippet}${trail}`, start, end, 'end');
    elBody.focus();
    setDirty(true);
    syncPreview();
  };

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
      btn.innerHTML = `<span class="sp-title">${escapeHtml(p.title)}</span><span class="sp-meta">${escapeHtml(p.date.replaceAll('-', '.'))}${p.draft ? ' · DRAFT' : ''}</span>`;
      btn.addEventListener('click', () => {
        if (formDirty && !confirm('Discard unsaved edits to current post?')) return;
        loadPost(p);
      });
      elList.appendChild(btn);
    }
  };

  const loadPost = (post: EditorPost) => {
    isNewPost = false;
    originalSlug = post.slug;
    elTitle.value = post.title;
    elSlug.value = post.slug;
    elDate.value = post.date;
    elReadTime.value = post.readTime || '4 min';
    elTags.value = (post.tags || []).join(', ');
    elSummary.value = post.summary || '';
    elCover.value = post.cover || '';
    elDraft.checked = Boolean(post.draft);
    elBody.value = post.body || '';
    setDirty(false);
    syncPreview();
    renderSidebar();
    ctx.setStatus(`Editing src/content/blog/${post.slug}.md`);
  };

  const startNewPost = () => {
    if (formDirty && !confirm('Discard unsaved edits to current post?')) return;
    isNewPost = true;
    originalSlug = '';
    elTitle.value = '';
    elSlug.value = '';
    elDate.value = new Date().toISOString().slice(0, 10);
    elReadTime.value = '4 min';
    elTags.value = '';
    elSummary.value = '';
    elCover.value = '';
    elDraft.checked = false;
    elBody.value = '## Overview\n\nStart writing here...\n';
    setDirty(false);
    syncPreview();
    renderSidebar();
    ctx.setStatus('Drafting new post — press Save (⌘S) to create src/content/blog/<slug>.md');
    elTitle.focus();
  };

  const duplicateCurrentPost = () => {
    if (formDirty && !confirm('Duplicate current draft into a new post?')) return;
    const srcTitle = elTitle.value.trim() || 'Untitled post';
    const baseSlug = (elSlug.value.trim() || slugify(srcTitle) || 'post') + '-copy';
    const existing = new Set(posts.map((p) => p.slug));
    let candidate = baseSlug;
    let n = 2;
    while (existing.has(candidate)) {
      candidate = `${baseSlug}-${n++}`;
    }

    isNewPost = true;
    originalSlug = '';
    elTitle.value = `${srcTitle} (Copy)`;
    elSlug.value = candidate;
    elDate.value = new Date().toISOString().slice(0, 10);
    setDirty(true);
    renderSidebar();
    syncPreview();
    ctx.setStatus(`Duplicated into draft "${candidate}" — click SAVE POST (⌘S) to create.`);
  };

  const refreshFromDisk = async (selectSlug?: string, force = false) => {
    if (!ctx.isDev) return;
    try {
      const json = await apiJson<{ posts: EditorPost[] }>('/__blog-api/posts');
      if (!force && formDirty) return;
      posts = json.posts || [];
      renderSidebar();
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
    const slug = (elSlug.value.trim() || slugify(title)).toLowerCase();
    if (!title || !slug) {
      ctx.setStatus('Enter a title and valid lowercase slug before saving.', 'error');
      return;
    }
    elSlug.value = slug;

    const words = elBody.value.trim().split(/\s+/).filter(Boolean).length;
    const readTime = elReadTime.value.trim() || `${Math.max(1, Math.round(words / 200))} min`;
    elReadTime.value = readTime;

    const payload = {
      slug,
      originalSlug: isNewPost ? '' : originalSlug,
      title,
      date: elDate.value || new Date().toISOString().slice(0, 10),
      summary: elSummary.value.trim(),
      cover: elCover.value.trim(),
      tags: splitCommaList(elTags.value),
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
      isNewPost = false;
      originalSlug = slug;
      setDirty(false);
      await Promise.all([
        refreshFromDisk(slug, true),
        ctx.refreshGitStatus(`content(blog): update ${slug}`),
      ]);
      ctx.setStatus(`Saved ${data.file}`, 'ok');
    } catch (err) {
      ctx.setStatus(`Save error: ${(err as Error).message}`, 'error');
    }
  };

  const deleteCurrentPost = async () => {
    if (!ctx.isDev || !originalSlug) return;
    if (!confirm(`Delete src/content/blog/${originalSlug}.md?`)) return;
    try {
      const data = await apiJson<{ deleted: string }>(
        `/__blog-api/posts?slug=${encodeURIComponent(originalSlug)}`,
        { method: 'DELETE' }
      );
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
    const slug = (elSlug.value.trim() || slugify(elTitle.value) || 'untitled-post').toLowerCase();
    const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    const tags = splitCommaList(elTags.value)
      .map((t) => `"${esc(t)}"`)
      .join(', ');
    const cover = elCover.value.trim();
    const md = [
      '---',
      `title: "${esc(elTitle.value)}"`,
      `date: "${esc(elDate.value || new Date().toISOString().slice(0, 10))}"`,
      `summary: "${esc(elSummary.value)}"`,
      ...(cover ? [`cover: "${esc(cover)}"`] : []),
      `tags: [${tags}]`,
      `readTime: "${esc(elReadTime.value || '4 min')}"`,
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

  elTitle.addEventListener('input', () => {
    if (isNewPost) elSlug.value = slugify(elTitle.value);
    setDirty(true);
    syncPreview();
  });
  [elSlug, elDate, elReadTime, elTags, elSummary, elCover, elBody, elDraft].forEach((el) =>
    el.addEventListener('input', () => {
      setDirty(true);
      syncPreview();
    })
  );

  elCoverUploadBtn?.addEventListener('click', () => elCoverFileInput.click());
  elCoverThumb?.addEventListener('click', () => elCoverFileInput.click());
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
    ctx.setStatus('Cleared cover image');
  });

  bindFileDropTarget(elCoverDropzone, (files) => handleMediaUpload(files, 'cover'));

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
          : 'DROP OR PASTE MEDIA DIRECTLY';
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
      const pattern = (btn.dataset.mdWrap || '').replace(/\\n/g, '\n');
      const [before, after = ''] = pattern.split('|');
      const start = elBody.selectionStart;
      const end = elBody.selectionEnd;
      const selected = elBody.value.slice(start, end) || 'text';
      elBody.setRangeText(`${before}${selected}${after}`, start, end, 'select');
      elBody.focus();
      setDirty(true);
      syncPreview();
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

  const params = new URLSearchParams(window.location.search);
  const requestedSlug = params.get('slug');
  const matched = requestedSlug ? posts.find((p) => p.slug === requestedSlug) : posts[0];
  if (matched) loadPost(matched);
  else startNewPost();

  refreshFromDisk(requestedSlug || undefined);
  refreshMediaLibrary();

  return {
    save,
    isDirty: () => formDirty,
  };
}
