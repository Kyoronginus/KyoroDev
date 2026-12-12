import type { ExternalFeedSource, SiteConfig } from '../../config/site';
import {
  apiJson,
  escapeHtml,
  splitLines,
  splitParagraphs,
  type AdminContext,
} from './shared';

export interface SiteTabOptions {
  onWorksMaxVisibleChange?: (limit: number) => void;
}

export function initSiteTab(
  ctx: AdminContext,
  initialSite: SiteConfig,
  options: SiteTabOptions = {}
): { save: () => Promise<void> } {
  let site: SiteConfig = structuredClone(initialSite);
  let feeds: ExternalFeedSource[] = [...(site.externalFeeds || [])];

  const elTitle = document.getElementById('st-title') as HTMLInputElement;
  const elHandle = document.getElementById('st-handle') as HTMLInputElement;
  const elJpName = document.getElementById('st-jp-name') as HTMLInputElement;
  const elDomain = document.getElementById('st-domain') as HTMLInputElement;
  const elDesc = document.getElementById('st-description') as HTMLInputElement;
  const elStatusLabel = document.getElementById('st-status-label') as HTMLInputElement;
  const elStatusActivity = document.getElementById('st-status-activity') as HTMLInputElement;

  const elHeroBgWord = document.getElementById('st-hero-bg-word') as HTMLInputElement;
  const elHeroWord = document.getElementById('st-hero-word') as HTMLInputElement;
  const elHeroSubtitle = document.getElementById('st-hero-subtitle') as HTMLInputElement;
  const elWorksMaxVisible = document.getElementById('st-works-max-visible') as HTMLInputElement;
  const elHeroWorksPreview = document.getElementById('st-hero-works-preview') as HTMLInputElement;
  const elHeroWorksHover = document.getElementById('st-hero-works-hover') as HTMLInputElement;
  const elHeroBlogPreview = document.getElementById('st-hero-blog-preview') as HTMLInputElement;
  const elHeroBlogHover = document.getElementById('st-hero-blog-hover') as HTMLInputElement;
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
  const elSpStatusEn = document.getElementById('st-sp-status-en') as HTMLInputElement;
  const elSpStatusJa = document.getElementById('st-sp-status-ja') as HTMLInputElement;

  const elMottoEn = document.getElementById('st-motto-en') as HTMLTextAreaElement;
  const elMottoJa = document.getElementById('st-motto-ja') as HTMLTextAreaElement;
  const elIntroEn = document.getElementById('st-intro-en') as HTMLTextAreaElement;
  const elIntroJa = document.getElementById('st-intro-ja') as HTMLTextAreaElement;
  const elFactsEn = document.getElementById('st-facts-en') as HTMLTextAreaElement;
  const elFactsJa = document.getElementById('st-facts-ja') as HTMLTextAreaElement;

  const elEmailUser = document.getElementById('st-email-user') as HTMLInputElement;
  const elEmailDomain = document.getElementById('st-email-domain') as HTMLInputElement;
  const elGithubUser = document.getElementById('st-github-user') as HTMLInputElement;
  const elXUrl = document.getElementById('st-x-url') as HTMLInputElement;
  const elZennUrl = document.getElementById('st-zenn-url') as HTMLInputElement;
  const elArtistUrl = document.getElementById('st-artist-url') as HTMLInputElement;
  const elFeedsList = document.getElementById('st-feeds-list');

  const renderFeeds = () => {
    if (!elFeedsList) return;
    elFeedsList.innerHTML = '';

    feeds.forEach((feed, idx) => {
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
        <input type="text" data-feed-field="feedUrl" placeholder="RSS / Atom URL (empty = sample fallback)" value="${escapeHtml(feed.feedUrl || '')}" />
        <input type="text" data-feed-field="profileUrl" placeholder="Profile URL" value="${escapeHtml(feed.profileUrl)}" />
      `;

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
        });
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'tb-btn btn-danger';
      delBtn.textContent = '×';
      delBtn.title = 'Remove feed source';
      delBtn.addEventListener('click', () => {
        feeds.splice(idx, 1);
        renderFeeds();
      });

      row.appendChild(delBtn);
      elFeedsList.appendChild(row);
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
    elEmailUser.value = cfg.emailUser;
    elEmailDomain.value = cfg.emailDomain;
    elGithubUser.value = cfg.githubUsername;
    elXUrl.value = cfg.xUrl;
    elZennUrl.value = cfg.zennProfileUrl;
    elArtistUrl.value = cfg.artistSiteUrl;
    renderFeeds();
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
      statusLabel: elStatusLabel.value.trim(),
      statusActivity: elStatusActivity.value.trim(),
      heroBgWord: elHeroBgWord.value.trim(),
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
      emailUser: elEmailUser.value.trim(),
      emailDomain: elEmailDomain.value.trim(),
      githubUsername: elGithubUser.value.trim(),
      xUrl: elXUrl.value.trim(),
      zennProfileUrl: elZennUrl.value.trim(),
      artistSiteUrl: elArtistUrl.value.trim(),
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

  document.getElementById('st-add-feed-btn')?.addEventListener('click', () => {
    feeds.push({
      id: 'zenn',
      label: 'Zenn',
      shortTag: 'ZN',
      feedUrl: null,
      profileUrl: 'https://zenn.dev/',
    });
    renderFeeds();
  });

  elSpFetchBtn?.addEventListener('click', fetchSpotifyMetadata);
  document.getElementById('st-save-btn')?.addEventListener('click', save);
  populate(site);

  return { save };
}
