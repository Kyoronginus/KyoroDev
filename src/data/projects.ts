export type ProjectCategory = 'tools' | 'ios' | 'webgl' | 'web';

export interface ProjectGalleryItem {
  src: string;
  alt: string;
}

export interface ProjectItem {
  id: string;
  title: string;
  year: string;
  category: ProjectCategory;
  categoryLabel: string;
  summary: string;
  description: string[];
  highlights: string[];
  stack: string[];
  cover: string;
  coverAlt: string;
  coverFit?: 'cover' | 'contain';
  gallery?: ProjectGalleryItem[];
  accentColor: string;
  liveUrl?: string;
  repoUrl?: string;
}

export const projectCategories: { id: 'all' | ProjectCategory; label: string }[] = [
  { id: 'all', label: 'ALL' },
  { id: 'tools', label: 'TOOLS' },
  { id: 'ios', label: 'IOS' },
  { id: 'webgl', label: 'WEBGL' },
  { id: 'web', label: 'WEB' },
];

export const projects: ProjectItem[] = [
  {
    id: 'oekakusa',
    title: 'Oekakusa',
    year: '2025',
    category: 'tools',
    categoryLabel: 'tools',
    summary: 'CLIP STUDIO PAINT (.clip) save tracker with GitHub-style contribution graph.',
    description: [
      'Oekakusa (お絵描草) is a desktop application that watches CLIP STUDIO PAINT (.clip) files and turns every save into a commit on a GitHub-style contribution graph.',
      'Built with Tauri v2 (Rust) using a debounced notify file watcher. It extracts preview thumbnails directly from the embedded SQLite database inside .clip files, syncs commits to Firebase Firestore and Storage, exports timelapse GIFs, and runs composition/color analysis.',
    ],
    highlights: [
      'Reverse-engineered embedded SQLite CanvasPreview extraction from binary .clip containers without launching Clip Studio Paint',
      'Debounced Rust notify file watcher preventing duplicate saves during atomic write cycles',
      'Cloud sync across desktop and web dashboards via Firebase Auth, Firestore, and Storage',
      'Timelapse GIF export, streak heatmap, and built-in Fibonacci/color analysis tools',
    ],
    stack: ['Rust', 'Tauri v2', 'React', 'TypeScript', 'Firebase', 'SQLite'],
    cover: '/assets/projects/oekakusa-dashboard.png',
    coverAlt: 'Oekakusa dashboard screenshot showing activity heatmap and tracked .clip commits',
    accentColor: '#37c13e',
    liveUrl: 'https://oekakusa.web.app/',
    repoUrl: 'https://github.com/Kyoronginus/oekakusa',
  },
  {
    id: 'jastip',
    title: 'JASTIP!',
    year: '2025',
    category: 'ios',
    categoryLabel: 'ios',
    summary: 'Hybrid tabletop board game & real-time iOS companion with QR scanning and suitcase packing.',
    description: [
      'JASTIP! is a competitive hybrid board game for up to five players combining physical tabletop store tiles with an iOS companion app. Players scan item tiles to uncover session-randomized weights, fit polyomino pieces into weight-limited suitcases, and race to complete shared and personal orders across unpredictable round events.',
      'Built with SwiftUI, UIKit gesture handling, CoreHaptics, and Firebase (Auth & Firestore) for real-time multiplayer state sync across turns, hidden weights, events, and scoring.',
    ],
    highlights: [
      'Vision QR scanner combining CoreMotion device orientation and CoreVideo rear-camera pixel analysis to detect whether the phone is resting flat on a table or lifted in hand and automatically switch front/back cameras',
      'Real-time multiplayer sync via Firebase Auth and Firestore for hidden item weights, turn events, and final standings',
      'Tactile polyomino suitcase packing interface powered by SwiftUI, UIKit gestures, and CoreHaptics',
    ],
    stack: ['SwiftUI', 'Vision', 'CoreMotion', 'CoreVideo', 'CoreHaptics', 'Firebase'],
    cover: '/assets/projects/jastip.png',
    coverAlt: 'JASTIP! board stores, event cards, and polyomino suitcase packing pieces',
    coverFit: 'contain',
    gallery: [
      {
        src: '/assets/projects/jastip-packing.png',
        alt: 'JASTIP! suitcase packing preview screen',
      },
    ],
    accentColor: '#f59e0b',
    liveUrl: 'https://jastip-dice.netlify.app/',
  },
  {
    id: 'bangunin',
    title: 'Bangunin',
    year: '2025',
    category: 'ios',
    categoryLabel: 'ios',
    summary: 'Geofenced iOS & watchOS commuter alarm that activates at departure and wakes you near your stop.',
    description: [
      'Bangunin is a location-based alarm for daily train commuters that rings only when approaching the destination station so riders never sleep past their stop.',
      'The app automatically arms when arriving at a saved departure station, displays live progress via iOS Live Activities, and pairs with an Apple Watch companion for sound and haptic alerts directly on the wrist.',
    ],
    highlights: [
      'Implemented CoreLocation region monitoring and geofencing logic for automatic station arming and destination wake alerts',
      'Integrated AlarmKit, SwiftData persistence, Live Activities, and watchOS companion dismissal flow',
      'Owned Git branch workflow, pull-request code reviews, and merge conflict resolution across the engineering team',
    ],
    stack: ['SwiftUI', 'CoreLocation', 'AlarmKit', 'SwiftData', 'watchOS'],
    cover: '/assets/projects/bangunin.png',
    coverAlt: 'Bangunin iOS Live Activity showing active train route alarm progress',
    coverFit: 'contain',
    gallery: [
      {
        src: '/assets/projects/bangunin-card.png',
        alt: 'Bangunin active commuter alarm card UI',
      },
    ],
    accentColor: '#3b82f6',
    repoUrl: 'https://github.com/Kyoronginus/Bangunin',
  },
  {
    id: 'bude',
    title: 'BuDe',
    year: '2025',
    category: 'ios',
    categoryLabel: 'ios',
    summary: 'On-device CoreML & Vision iOS app inspecting food ingredient freshness in real time.',
    description: [
      'BuDe is an iOS application that analyzes food ingredient condition in real time using the device camera and on-device machine learning, classifying freshness status and surfacing practical handling and storage tips.',
      'Built on SwiftUI following MVVM architecture with CoreML and Apple Vision for low-latency offline inference.',
    ],
    highlights: [
      'Curated and annotated 300+ potato images with localization masks to train the freshness classification model',
      'Built the SwiftUI MVVM camera scanning interface and real-time bounding-box status overlay',
      'Zero remote inference latency—all CoreML + Vision classification runs fully on device',
    ],
    stack: ['SwiftUI', 'CoreML', 'Vision', 'Python', 'MVVM'],
    cover: '/assets/projects/bude.png',
    coverAlt: 'BuDe real-time camera bounding box detecting healthy potato condition',
    coverFit: 'contain',
    accentColor: '#22c55e',
    repoUrl: 'https://github.com/Kyoronginus/BuDe',
  },
  {
    id: 'uchinoko-kawaii',
    title: 'UCHINOKO KAWAII',
    year: '2025',
    category: 'webgl',
    categoryLabel: 'webgl',
    summary: 'Interactive Three.js & Cannon.es 3D scene pairing 2D pixel art with physics.',
    description: [
      'An interactive WebGL site built to showcase my OC Venna by combining 2D pixel art sprites with lit 3D geometry and rigid-body physics.',
      'Powered by Three.js and Cannon.es with custom Blender models compressed via Draco and WebP textures to keep browser load times lightweight.',
    ],
    highlights: [
      'Custom Three.js lighting, shadows, materials, and Cannon.es rigid-body physics integration',
      'All 2D sprites and 3D Blender models authored end-to-end',
      'Draco mesh compression and WebP texture pipeline for fast initial web loads',
    ],
    stack: ['Three.js', 'Cannon.es', 'Draco', 'Blender', 'WebGL'],
    cover: '/assets/banners/uchinoko.webp',
    coverAlt: 'UCHINOKO KAWAII animated preview',
    accentColor: '#4cc38a',
    liveUrl: 'https://uchinokokawaii.netlify.app/',
  },
  {
    id: 'fibonacci-spiral-detection',
    title: 'Fibonacci Spiral Detection',
    year: '2025',
    category: 'tools',
    categoryLabel: 'tools',
    summary: 'Composition analyzer fitting golden-ratio spirals via Rust Axum & Monte Carlo.',
    description: [
      'A web tool that analyzes artwork compositions by extracting image contours, clustering focal points, and fitting a logarithmic spiral approximating the golden ratio.',
      'Runs a Rust Axum backend containerized with Docker on GCP, using Monte Carlo sampling to locate stable spiral fits across complex lineart.',
    ],
    highlights: [
      'Contour keypoint extraction and clustering pipeline written in Rust with an Axum HTTP service',
      'Monte Carlo optimization model to avoid local minima on noisy lineart compositions',
      'Containerized Docker deployment running on Google Cloud Platform',
    ],
    stack: ['Rust', 'Axum', 'Monte Carlo', 'Docker', 'GCP'],
    cover: '/assets/projects/fibonacci-detection.png',
    coverAlt: 'Fibonacci spiral detection overlay on an illustration',
    accentColor: '#e07a3f',
    liveUrl: 'https://fibonacci-spiral-detecti-bf743.web.app/',
  },
  {
    id: 'kyororoom',
    title: 'Kyororoom',
    year: '2026',
    category: 'web',
    categoryLabel: 'web',
    summary: 'Artist personal room in Astro with WebGL contour shader and physics carousel.',
    description: [
      'My personal illustration site (kyoronginus.com) built with Astro, featuring a full-viewport WebGL simplex-noise topographic contour shader (MorphingTopo), a custom physics-driven hero carousel, and live Spotify/Discord/GitHub/Oekakusa widgets.',
    ],
    highlights: [
      'Custom WebGL fragment shader rendering constant-width fwidth() simplex-noise topographic lines',
      '60fps physics-interpolated strip/focus hero artwork carousel with touch and keyboard controls',
      'Live Vercel KV visitor counter, Patreon feed integration, and local dev artwork manager',
    ],
    stack: ['Astro', 'WebGL', 'TypeScript', 'React', 'Vercel KV'],
    cover: '/assets/projects/kyororoom.png',
    coverAlt: 'Kyororoom artist website preview',
    accentColor: '#9b8ce8',
    liveUrl: 'https://www.kyoronginus.com/',
    repoUrl: 'https://github.com/Kyoronginus/Kyororoom',
  },
];
