export interface PublicationItem {
  id: string;
  year: string;
  publisher: string;
  venue: string;
  venueFull: string;
  title: string;
  role: string;
  summary: string;
  tags: string[];
  /**
   * Intentionally omitted by default so visitors are not redirected to IEEE Xplore
   * pages that list legal author names. Populate if you want outbound links.
   */
  url?: string;
}

export const publications: PublicationItem[] = [
  {
    id: 'icoris-2025-synthetic-image-detection',
    year: '2025',
    publisher: 'IEEE',
    venue: 'ICORIS 2025',
    venueFull: '7th International Conference on Cybernetics and Intelligent Systems',
    title:
      'Artificial Intelligence Synthetic Image Detection Using Ensemble Convolutional Neural Network Model',
    role: 'Author & Presenter',
    summary:
      'Investigates synthetic and AI-generated image detection using an ensemble Convolutional Neural Network architecture to improve generalization over single-backbone classifiers.',
    tags: ['Ensemble CNN', 'Deep Learning', 'Synthetic Media Detection'],
  },
  {
    id: 'icca-2025-mangrove-agb',
    year: '2025',
    publisher: 'IEEE',
    venue: 'ICCA 2025',
    venueFull: 'International Conference on Computer and Applications',
    title:
      'Mangrove Above-Ground Biomass Prediction Using Multisource Remote Sensing-Based Ensemble Learning Approach',
    role: 'Co-Author',
    summary:
      'Combines multisource remote sensing observations with ensemble machine learning to estimate mangrove above-ground biomass and overcome single-sensor saturation limits.',
    tags: ['Ensemble Learning', 'Remote Sensing', 'Biomass Estimation'],
  },
];
