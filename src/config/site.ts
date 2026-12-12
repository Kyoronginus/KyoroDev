export interface ExternalFeedSource {
  id: 'zenn' | 'note' | 'github' | 'qiita';
  label: string;
  shortTag: string;
  feedUrl: string | null;
  profileUrl: string;
}

export const siteConfig = {
  title: 'KYORODEV',
  handle: 'Kyoronginus',
  jpName: 'きょろ',
  domain: 'dev.kyoronginus.com',
  artistSiteUrl: 'https://www.kyoronginus.com',
  description: "Kyoronginus' dev website.",
  emailUser: 'kyoronginus',
  emailDomain: 'gmail.com',
  githubUsername: 'Kyoronginus',
  statusLabel: 'BUILDING',
  announcements: [
    'Welcome to dev.kyoronginus.com — dev room & technical log.',
    'Artist site & illustrations live at kyoronginus.com.',
  ],
  /**
   * Configure RSS 2.0 / Atom feeds here to pull external blog posts alongside
   * local Markdown files in src/content/blog/.
   */
  externalFeeds: [
    {
      id: 'zenn',
      label: 'Zenn',
      shortTag: 'ZN',
      feedUrl: null, // e.g. 'https://zenn.dev/<username>/feed'
      profileUrl: 'https://zenn.dev/',
    },
    {
      id: 'github',
      label: 'GitHub',
      shortTag: 'GH',
      feedUrl: null, // e.g. 'https://github.com/Kyoronginus/oekakusa/releases.atom'
      profileUrl: 'https://github.com/Kyoronginus',
    },
    {
      id: 'note',
      label: 'Note',
      shortTag: 'NT',
      feedUrl: null, // e.g. 'https://note.com/<username>/rss'
      profileUrl: 'https://note.com/',
    },
  ] as ExternalFeedSource[],
};
