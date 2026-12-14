import siteData from '../data/site.json';

export interface ExternalFeedSource {
  id: 'zenn' | 'note' | 'github' | 'qiita';
  label: string;
  shortTag: string;
  feedUrl: string | null;
  profileUrl: string;
}

export interface SpotifyConfig {
  enabled: boolean;
  lanyardUserId: string;
  apiUrl: string;
  trackTitle: string;
  artist: string;
  album: string;
  coverUrl: string;
  trackUrl: string;
  statusEn: string;
  statusJa: string;
}

export interface SiteConfig {
  title: string;
  handle: string;
  jpName: string;
  domain: string;
  artistSiteUrl: string;
  description: string;
  emailUser: string;
  emailDomain: string;
  githubUsername: string;
  xUrl: string;
  linkedinUrl: string;
  discordUserId?: string;
  statusLabel: string;
  statusActivity: string;
  heroBgWord: string;
  heroWord: string;
  heroSubtitle: string;
  heroNoteEn: string[];
  heroNoteJa: string[];
  heroWorksPreview: string;
  heroWorksHoverPreview: string;
  heroBlogPreview: string;
  heroBlogHoverPreview: string;
  worksMaxVisible: number;
  spotify: SpotifyConfig;
  profileMottoEn: string[];
  profileMottoJa: string[];
  aboutIntroEn: string[];
  aboutIntroJa: string[];
  aboutFactsEn: string[];
  aboutFactsJa: string[];
  aboutExperienceIntroEn?: string[];
  aboutExperienceIntroJa?: string[];
  aboutExperienceEn?: string[];
  aboutExperienceJa?: string[];
  contactIntroEn: string[];
  contactIntroJa: string[];
  externalFeeds: ExternalFeedSource[];
}

export const siteConfig: SiteConfig = siteData as SiteConfig;
