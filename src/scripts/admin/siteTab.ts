import type { ExternalFeedSource, SiteConfig } from '../../config/site';
import {
  apiJson,
  escapeHtml,
  isSafeMediaUrl,
  splitLines,
  splitParagraphs,
  uploadBinaryAsset,
  type AdminContext,
  type MediaAsset,
} from './shared';

export interface SiteTabOptions {
  onWorksMaxVisibleChange?: (limit: number) => void;
}

const AVAILABLE_3D_LETTERS = new Set(['A', 'D', 'E', 'G', 'K', 'N', 'O', 'P', 'R', 'V', 'Y', '.']);
const AVAILABLE_3D_LIST = [...AVAILABLE_3D_LETTERS].join(', ');

export function initSiteTab(
  ctx: AdminContext,
  initialSite: SiteConfig,
  options: SiteTabOptions = {}
): { save: () => Promise<void>; isDirty: () => boolean } {
  let site: SiteConfig = structuredClone(initialSite);
  let feeds: ExternalFeedSource[] = [...(site.externalFeeds || [])];
  let allAssets: MediaAsset[] = [];
  let formDirty = false;
  let activeUploadTargetInput: HTMLInputElement | null = null;

  const elForm = document.getElementById('st-editor-form');
  const elDirtyPill = document.getElementById('st-dirty-pill');

  const elTitle = document.getElementById('st-title') as HTMLInputElement;
  const elHandle = document.getElementById('st-handle') as HTMLInputElement;
  const elJpName = document.getElementById('st-jp-name') as HTMLInputElement;
  const elDomain = document.getElementById('st-domain') as HTMLInputElement;
  const elDesc = document.getElementById('st-description') as HTMLInputElement;
  const elDiscordId = document.getElementById('st-discord-id') as HTMLInputElement;
  const elStatusLabel = document.getElementById('st-status-label') as HTMLInputElement;
  const elStatusActivity = document.getElementById('st-status-activity') as HTMLInputElement;

  const elHeroBgWord = document.getElementById('st-hero-bg-word') as HTMLInputElement;
  const elHeroWord = document.getElementById('st-hero-word') as HTMLInputElement;
  const elHeroWordCheck = document.getElementById('st-hero-word-check');
  const elHeroSubtitle = document.getElementById('st-hero-subtitle') as HTMLInputElement;
  const elWorksMaxVisible = document.getElementById('st-works-max-visible') as HTMLInputElement;

  const elHeroWorksPreview = document.getElementById('st-hero-works-preview') as HTMLInputElement;
  const elHeroWorksThumb = document.getElementById('st-hero-works-thumb');
  const elHeroWorksHover = document.getElementById('st-hero-works-hover') as HTMLInputElement;
  const elHeroWorksHoverThumb = document.getElementById('st-hero-works-hover-thumb');
  const elHeroBlogPreview = document.getElementById('st-hero-blog-preview') as HTMLInputElement;
  const elHeroBlogThumb = document.getElementById('st-hero-blog-thumb');
  const elHeroBlogHover = document.getElementById('st-hero-blog-hover') as HTMLInputElement;
  const elHeroBlogHoverThumb = document.getElementById('st-hero-blog-hover-thumb');

  const elImageUploadFile = document.getElementById('st-img-upload-file') as HTMLInputElement;
  const elHeroNoteEn = document.getElementById('st-hero-note-en') as HTMLTextAreaElement;
  const elHeroNoteJa = document.getElementById('st-hero-note-ja') as HTMLTextAreaElement;

  const elSpEnabled = document.getElementById('st-sp-enabled') as HTMLInputElement;
  const elSpLanyard = document.getElementById('st-sp-lanyard') as HTMLInputElement;
  const elSpApiUrl = document.getElementById('st-sp-api-url') as HTMLInputElement;
  const elSpTrackUrl = document.getElementById('st-sp-track-url') as HTMLInputElement;
  const elSpFetchBtn = document.getElementById('st-sp-fetch-btn') as HTMLButtonElement | null;
  const elSpTrackTitle = document.getElementById('st-sp-track-title') as HTMLInputElement;
  const elSpArtist = document.getElementById('st-sp-artist') as HTMLInputElement;
  const elSpAlbum = document.getElementById('st-sp-album') as HTMLInputElement;
  const elSpCoverUrl = document.getElementById('st-sp-cover-url') as HTMLInputElement;
  const elSpCoverThumb = document.getElementById('st-sp-cover-thumb');
  const elSpStatusEn = document.getElementById('st-sp-status-en') as HTMLInputElement;
  const elSpStatusJa = document.getElementById('st-sp-status-ja') as HTMLInputElement;

  const elMottoEn = document.getElementById('st-motto-en') as HTMLTextAreaElement;
  const elMottoJa = document.getElementById('st-motto-ja') as HTMLTextAreaElement;
  const elIntroEn = document.getElementById('st-intro-en') as HTMLTextAreaElement;
  const elIntroJa = document.getElementById('st-intro-ja') as HTMLTextAreaElement;
  const elFactsEn = document.getElementById('st-facts-en') as HTMLTextAreaElement;
  const elFactsJa = document.getElementById('st-facts-ja') as HTMLTextAreaElement;
  const elExpIntroEn = document.getElementById('st-exp-intro-en') as HTMLTextAreaElement | null;
  const elExpIntroJa = document.getElementById('st-exp-intro-ja') as HTMLTextAreaElement | null;
  const elExpEn = document.getElementById('st-exp-en') as HTMLTextAreaElement | null;
  const elExpJa = document.getElementById('st-exp-ja') as HTMLTextAreaElement | null;

  const elEmailUser = document.getElementById('st-email-user') as HTMLInputElement;
  const elEmailDomain = document.getElementById('st-email-domain') as HTMLInputElement;
  const elGithubUser = document.getElementById('st-github-user') as HTMLInputElement;
  const elXUrl = document.getElementById('st-x-url') as HTMLInputElement;
  const elLinkedinUrl = document.getElementById('st-linkedin-url') as HTMLInputElement;
  const elArtistUrl = document.getElementById('st-artist-url') as HTMLInputElement;
  const elContactIntroEn = document.getElementById('st-contact-intro-en') as HTMLTextAreaElement;
  const elContactIntroJa = document.getElementById('st-contact-intro-ja') as HTMLTextAreaElement;
  const elFeedsList = document.getElementById('st-feeds-list');

  const setDirty = (dirty: boolean) => {
    formDirty = dirty;
    elDirtyPill?.classList.toggle('is-hidden', !dirty);
    ctx.onDirtyChange?.();
  };

  const syncMiniThumb = (input: HTMLInputElement | null, thumb: HTMLElement | null, fallbackLabel = 'NONE') => {
    if (!input || !thumb) return;
    const url = input.value.trim();
    if (url && isSafeMediaUrl(url)) {
      thumb.classList.remove('is-empty');
      thumb.innerHTML = `<img src="${escapeHtml(url)}" alt="" />`;
    } else {
      thumb.classList.add('is-empty');
      thumb.innerHTML = `<span>${escapeHtml(fallbackLabel)}</span>`;
    }
  };

  const syncHeroWordCheck = () => {
    if (!elHeroWordCheck || !elHeroWord) return;
    const word = elHeroWord.value.trim().toUpperCase();
    const chars = Array.from(word.replace(/\s+/g, ''));
    const missing = [...new Set(chars.filter((c) => !AVAILABLE_3D_LETTERS.has(c)))];
    if (!chars.length) {
      elHeroWordCheck.textContent = `Enter 1+ glyphs (available .glb: ${AVAILABLE_3D_LIST})`;
      elHeroWordCheck.className = 'pane-hint';
    } else if (missing.length) {
      elHeroWordCheck.textContent = `Missing .glb models for: ${missing.join(', ')} (available: ${AVAILABLE_3D_LIST})`;
      elHeroWordCheck.className = 'pane-hint is-warn';
    } else {
      elHeroWordCheck.textContent = `All ${chars.length} 3D glyphs available in public/assets/3D/`;
      elHeroWordCheck.className = 'pane-hint is-ok';
    }
  };

  const syncAllVisuals = () => {
    syncHeroWordCheck();
    syncMiniThumb(elHeroWorksPreview, elHeroWorksThumb, 'NO IMG');
    syncMiniThumb(elHeroWorksHover, elHeroWorksHoverThumb, 'NONE');
    syncMiniThumb(elHeroBlogPreview, elHeroBlogThumb, 'NO IMG');
    syncMiniThumb(elHeroBlogHover, elHeroBlogHoverThumb, 'NONE');
    syncMiniThumb(elSpCoverUrl, elSpCoverThumb, 'VINYL');
  };

  const populateAssetSelects = () => {
    const selects = Array.from(document.querySelectorAll<HTMLSelectElement>('[data-st-asset-select]'));
    selects.forEach((sel) => {
      const targetId = sel.dataset.stAssetSelect || '';
      const targetInput = document.getElementById(targetId) as HTMLInputElement | null;
      const currentVal = targetInput?.value.trim() || '';

      sel.innerHTML = '<option value="">Pick image from /assets/...</option>';
      for (const item of allAssets) {
        const opt = document.createElement('option');
        opt.value = item.url;
        opt.textContent = `${item.source ? `[${item.source}] ` : ''}${item.name}`;
        if (item.url === currentVal) opt.selected = true;
        sel.appendChild(opt);
      }
    });
  };

  const loadAssets = async () => {
    if (!ctx.isDev) return;
    try {
      const data = await apiJson<{ files: MediaAsset[] }>('/__admin-api/works-media?include=all');
      allAssets = data.files || [];
      populateAssetSelects();
    } catch {
      // Ignore
    }
  };

  const renderFeeds = () => {
    if (!elFeedsList) return;
    elFeedsList.innerHTML = '';

    feeds.forEach((feed, idx) => {
      const rowWrap = document.createElement('div');
      rowWrap.className = 'feed-edit-wrap';

      const row = document.createElement('div');
      row.className = 'feed-edit-row';
      row.innerHTML = `
        <select data-feed-field="id">
          <option value="zenn" ${feed.id === 'zenn' ? 'selected' : ''}>zenn</option>
          <option value="github" ${feed.id === 'github' ? 'selected' : ''}>github</option>
          <option value="note" ${feed.id === 'note' ? 'selected' : ''}>note</option>
          <option value="qiita" ${feed.id === 'qiita' ? 'selected' : ''}>qiita</option>
        </select>
        <input type="text" data-feed-field="label" placeholder="Label" value="${escapeHtml(feed.label)}" />
        <input type="text" data-feed-field="shortTag" placeholder="Tag (ZN)" value="${escapeHtml(feed.shortTag)}" maxlength="4" />
        <input type="text" data-feed-field="feedUrl" placeholder="RSS / Atom URL (leave empty to disable fetch)" value="${escapeHtml(feed.feedUrl || '')}" />
        <input type="text" data-feed-field="profileUrl" placeholder="Profile URL" value="${escapeHtml(feed.profileUrl)}" />
      `;

      const statusLine = document.createElement('div');
      statusLine.className = 'pane-hint';

      const inputs = row.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-feed-field]');
      inputs.forEach((input) => {
        input.addEventListener('input', () => {
          const field = input.dataset.feedField as keyof ExternalFeedSource;
          if (field === 'feedUrl') {
            feeds[idx].feedUrl = input.value.trim() || null;
          } else if (field === 'id') {
            feeds[idx].id = input.value as ExternalFeedSource['id'];
          } else if (field === 'shortTag') {
            feeds[idx].shortTag = input.value.toUpperCase();
          } else {
            feeds[idx][field] = input.value;
          }
          setDirty(true);
        });
      });

      const actWrap = document.createElement('div');
      actWrap.className = 'toolbar-buttons';

      const testBtn = document.createElement('button');
      testBtn.type = 'button';
      testBtn.className = 'tb-btn';
      testBtn.textContent = 'TEST';
      testBtn.addEventListener('click', async () => {
        const url = feeds[idx].feedUrl || '';
        if (!url) {
          statusLine.textContent = 'No RSS/Atom URL set — feed fetch disabled (only profile link shown).';
          statusLine.className = 'pane-hint';
          return;
        }
        testBtn.disabled = true;
        statusLine.textContent = 'Testing feed...';
        statusLine.className = 'pane-hint';
        try {
          const res = await apiJson<{ count: number; latestTitle: string }>(
            `/__admin-api/test-feed?url=${encodeURIComponent(url)}`
          );
          statusLine.textContent = `OK: ${res.count} items parsed${res.latestTitle ? ` — latest: "${res.latestTitle}"` : ''}`;
          statusLine.className = 'pane-hint is-ok';
        } catch (err) {
          statusLine.textContent = `Feed error: ${(err as Error).message}`;
          statusLine.className = 'pane-hint is-warn';
        } finally {
          testBtn.disabled = false;
        }
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'tb-btn btn-danger';
      delBtn.textContent = '×';
      delBtn.title = 'Remove feed source';
      delBtn.addEventListener('click', () => {
        feeds.splice(idx, 1);
        setDirty(true);
        renderFeeds();
      });

      actWrap.append(testBtn, delBtn);
      row.appendChild(actWrap);
      rowWrap.append(row, statusLine);
      elFeedsList.appendChild(rowWrap);
    });
  };

  const populate = (cfg: SiteConfig) => {
    site = structuredClone(cfg);
    feeds = [...(cfg.externalFeeds || [])];
    elTitle.value = cfg.title;
    elHandle.value = cfg.handle;
    elJpName.value = cfg.jpName;
    elDomain.value = cfg.domain;
    elDesc.value = cfg.description;
    if (elDiscordId) elDiscordId.value = cfg.discordUserId || '';
    elStatusLabel.value = cfg.statusLabel;
    elStatusActivity.value = cfg.statusActivity;
    elHeroBgWord.value = cfg.heroBgWord;
    elHeroWord.value = cfg.heroWord;
    elHeroSubtitle.value = cfg.heroSubtitle;
    elWorksMaxVisible.value = String(cfg.worksMaxVisible ?? 6);
    elHeroWorksPreview.value = cfg.heroWorksPreview;
    elHeroWorksHover.value = cfg.heroWorksHoverPreview || '';
    elHeroBlogPreview.value = cfg.heroBlogPreview;
    elHeroBlogHover.value = cfg.heroBlogHoverPreview || '';
    elHeroNoteEn.value = (cfg.heroNoteEn || []).join('\n');
    elHeroNoteJa.value = (cfg.heroNoteJa || []).join('\n');

    const sp = cfg.spotify || ({} as SiteConfig['spotify']);
    elSpEnabled.checked = sp.enabled !== false;
    elSpLanyard.value = sp.lanyardUserId || '';
    elSpApiUrl.value = sp.apiUrl || '';
    elSpTrackUrl.value = sp.trackUrl || '';
    elSpTrackTitle.value = sp.trackTitle || '';
    elSpArtist.value = sp.artist || '';
    elSpAlbum.value = sp.album || '';
    elSpCoverUrl.value = sp.coverUrl || '';
    elSpStatusEn.value = sp.statusEn || 'ON REPEAT';
    elSpStatusJa.value = sp.statusJa || 'よく聴く曲';

    elMottoEn.value = (cfg.profileMottoEn || []).join('\n');
    elMottoJa.value = (cfg.profileMottoJa || []).join('\n');
    elIntroEn.value = (cfg.aboutIntroEn || []).join('\n\n');
    elIntroJa.value = (cfg.aboutIntroJa || []).join('\n\n');
    elFactsEn.value = (cfg.aboutFactsEn || []).join('\n');
    elFactsJa.value = (cfg.aboutFactsJa || []).join('\n');
    if (elExpIntroEn) elExpIntroEn.value = (cfg.aboutExperienceIntroEn || []).join('\n\n');
    if (elExpIntroJa) elExpIntroJa.value = (cfg.aboutExperienceIntroJa || []).join('\n\n');
    if (elExpEn) elExpEn.value = (cfg.aboutExperienceEn || []).join('\n');
    if (elExpJa) elExpJa.value = (cfg.aboutExperienceJa || []).join('\n');
    elEmailUser.value = cfg.emailUser;
    elEmailDomain.value = cfg.emailDomain;
    elGithubUser.value = cfg.githubUsername;
    elXUrl.value = cfg.xUrl;
    elLinkedinUrl.value = cfg.linkedinUrl || '';
    elArtistUrl.value = cfg.artistSiteUrl;
    if (elContactIntroEn) elContactIntroEn.value = (cfg.contactIntroEn || []).join('\n\n');
    if (elContactIntroJa) elContactIntroJa.value = (cfg.contactIntroJa || []).join('\n\n');
    setDirty(false);
    renderFeeds();
    populateAssetSelects();
    syncAllVisuals();
  };

  const refreshFromDisk = async () => {
    if (!ctx.isDev || formDirty) return;
    try {
      const res = await apiJson<{ site: SiteConfig }>('/__admin-api/site');
      if (res.site && !formDirty) populate(res.site);
    } catch {
      // Ignore
    }
  };

  const fetchSpotifyMetadata = async () => {
    const rawUrl = elSpTrackUrl.value.trim();
    if (!rawUrl.includes('open.spotify.com/')) {
      ctx.setStatus('Paste an open.spotify.com track/playlist/album URL first.', 'error');
      return;
    }
    try {
      ctx.setStatus('Fetching Spotify metadata...');
      const res = await fetch(
        `https://open.spotify.com/oembed?url=${encodeURIComponent(rawUrl)}`
      );
      if (!res.ok) throw new Error(`Spotify oEmbed returned ${res.status}`);
      const data = await res.json();
      if (data.title) elSpTrackTitle.value = data.title;
      if (data.thumbnail_url) elSpCoverUrl.value = data.thumbnail_url;
      setDirty(true);
      syncAllVisuals();
      ctx.setStatus('Fetched Spotify title & cover art — save settings to apply.', 'ok');
    } catch (err) {
      ctx.setStatus(
        `Could not auto-fetch (${(err as Error).message}). Enter title/artist manually.`,
        'error'
      );
    }
  };

  const save = async () => {
    if (!ctx.isDev) return;
    const worksMaxVisible = Math.max(1, Math.min(24, Number(elWorksMaxVisible.value) || 6));
    const payload = {
      title: elTitle.value.trim(),
      handle: elHandle.value.trim(),
      jpName: elJpName.value.trim(),
      domain: elDomain.value.trim(),
      description: elDesc.value.trim(),
      discordUserId: elDiscordId?.value.trim() || '',
      statusLabel: elStatusLabel.value.trim(),
      statusActivity: elStatusActivity.value.trim(),
      heroBgWord: elHeroBgWord.value.trim().toUpperCase(),
      heroWord: elHeroWord.value.trim().toUpperCase(),
      heroSubtitle: elHeroSubtitle.value.trim(),
      worksMaxVisible,
      heroWorksPreview: elHeroWorksPreview.value.trim(),
      heroWorksHoverPreview: elHeroWorksHover.value.trim(),
      heroBlogPreview: elHeroBlogPreview.value.trim(),
      heroBlogHoverPreview: elHeroBlogHover.value.trim(),
      heroNoteEn: splitLines(elHeroNoteEn.value),
      heroNoteJa: splitLines(elHeroNoteJa.value),
      spotify: {
        enabled: elSpEnabled.checked,
        lanyardUserId: elSpLanyard.value.trim(),
        apiUrl: elSpApiUrl.value.trim(),
        trackUrl: elSpTrackUrl.value.trim(),
        trackTitle: elSpTrackTitle.value.trim(),
        artist: elSpArtist.value.trim(),
        album: elSpAlbum.value.trim(),
        coverUrl: elSpCoverUrl.value.trim(),
        statusEn: elSpStatusEn.value.trim() || 'ON REPEAT',
        statusJa: elSpStatusJa.value.trim() || 'よく聴く曲',
      },
      profileMottoEn: splitLines(elMottoEn.value),
      profileMottoJa: splitLines(elMottoJa.value),
      aboutIntroEn: splitParagraphs(elIntroEn.value),
      aboutIntroJa: splitParagraphs(elIntroJa.value),
      aboutFactsEn: splitLines(elFactsEn.value),
      aboutFactsJa: splitLines(elFactsJa.value),
      aboutExperienceIntroEn: splitParagraphs(elExpIntroEn?.value || ''),
      aboutExperienceIntroJa: splitParagraphs(elExpIntroJa?.value || ''),
      aboutExperienceEn: splitLines(elExpEn?.value || ''),
      aboutExperienceJa: splitLines(elExpJa?.value || ''),
      emailUser: elEmailUser.value.trim(),
      emailDomain: elEmailDomain.value.trim(),
      githubUsername: elGithubUser.value.trim(),
      xUrl: elXUrl.value.trim(),
      linkedinUrl: elLinkedinUrl.value.trim(),
      artistSiteUrl: elArtistUrl.value.trim(),
      contactIntroEn: splitParagraphs(elContactIntroEn?.value || ''),
      contactIntroJa: splitParagraphs(elContactIntroJa?.value || ''),
      externalFeeds: feeds,
    };

    try {
      ctx.setStatus('Saving site & profile settings to src/data/site.json...');
      const res = await apiJson<{ site: SiteConfig }>('/__admin-api/site', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      populate(res.site);
      options.onWorksMaxVisibleChange?.(res.site.worksMaxVisible ?? 6);
      await ctx.refreshGitStatus('config(site): update site & profile settings');
      ctx.setStatus('Saved settings to src/data/site.json', 'ok');
    } catch (err) {
      ctx.setStatus(`Site save error: ${(err as Error).message}`, 'error');
    }
  };

  elForm?.addEventListener('input', (e) => {
    const target = e.target;
    if (target instanceof HTMLSelectElement && target.dataset.stAssetSelect) {
      const targetInput = document.getElementById(target.dataset.stAssetSelect) as HTMLInputElement | null;
      if (targetInput && target.value) {
        targetInput.value = target.value;
        setDirty(true);
        syncAllVisuals();
      }
      return;
    }
    setDirty(true);
    syncAllVisuals();
  });

  document.querySelectorAll<HTMLButtonElement>('[data-st-img-upload]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.stImgUpload || '';
      activeUploadTargetInput = document.getElementById(targetId) as HTMLInputElement | null;
      elImageUploadFile?.click();
    });
  });

  document.querySelectorAll<HTMLButtonElement>('[data-st-img-clear]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.stImgClear || '';
      const targetInput = document.getElementById(targetId) as HTMLInputElement | null;
      if (targetInput) {
        targetInput.value = '';
        setDirty(true);
        syncAllVisuals();
        populateAssetSelects();
      }
    });
  });

  elImageUploadFile?.addEventListener('change', async () => {
    if (!ctx.isDev || !elImageUploadFile.files?.length || !activeUploadTargetInput) return;
    const file = elImageUploadFile.files[0];
    elImageUploadFile.value = '';
    try {
      ctx.setStatus(`Uploading ${file.name}...`);
      const asset = await uploadBinaryAsset('/__admin-api/works-media', file, 'site');
      activeUploadTargetInput.value = asset.url;
      setDirty(true);
      syncAllVisuals();
      await Promise.all([loadAssets(), ctx.refreshGitStatus()]);
      ctx.setStatus(`Uploaded ${asset.url}`, 'ok');
    } catch (err) {
      ctx.setStatus(`Upload error: ${(err as Error).message}`, 'error');
    }
  });

  document.getElementById('st-add-feed-btn')?.addEventListener('click', () => {
    feeds.push({
      id: 'zenn',
      label: 'Zenn',
      shortTag: 'ZN',
      feedUrl: null,
      profileUrl: 'https://zenn.dev/',
    });
    setDirty(true);
    renderFeeds();
  });

  elSpFetchBtn?.addEventListener('click', fetchSpotifyMetadata);
  document.getElementById('st-save-btn')?.addEventListener('click', save);

  populate(site);
  loadAssets();
  refreshFromDisk();

  return {
    save,
    isDirty: () => formDirty,
  };
}
