import projectsData from './projects.json';

export type ProjectCategory = 'web' | 'app' | 'game';

export interface ProjectGalleryItem {
  src: string;
  alt: string;
}

export interface ProjectItem {
  id: string;
  title: string;
  titleJa?: string;
  year: string;
  category: ProjectCategory;
  categoryLabel: string;
  summary: string;
  summaryJa?: string;
  description: string[];
  descriptionJa?: string[];
  highlights: string[];
  highlightsJa?: string[];
  stack: string[];
  cover: string;
  coverAlt: string;
  coverFit?: 'cover' | 'contain';
  previewMode?: 'cover' | 'dual' | 'contain-light' | 'focus-mid';
  gallery?: ProjectGalleryItem[];
  accentColor: string;
  linkLabel?: string;
  liveUrl?: string;
  repoUrl?: string;
}

export const projectCategories: { id: 'all' | ProjectCategory; label: string }[] = [
  { id: 'all', label: 'ALL' },
  { id: 'web', label: 'WEB' },
  { id: 'app', label: 'APP' },
  { id: 'game', label: 'GAME' },
];

export const projects: ProjectItem[] = projectsData as ProjectItem[];
