import publicationsData from './publications.json';

export interface PublicationItem {
  id: string;
  year: string;
  publishedDate: string;
  publishedDateJa?: string;
  publisher: string;
  venue: string;
  venueFull: string;
  title: string;
  role: string;
  roleJa?: string;
  summary: string;
  summaryJa?: string;
  abstract: string[];
  abstractJa?: string[];
  highlights: string[];
  highlightsJa?: string[];
  tags: string[];
  doi?: string;
  url: string;
  urlLabel: string;
  urlLabelJa?: string;
}

export const publications: PublicationItem[] = publicationsData as PublicationItem[];
