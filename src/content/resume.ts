// Single source of truth for every piece of CV-derived text on the site.
// Everything here comes from the CV (public/Ewen_Low_CV.pdf) except PROFILE.linkedin, which Ewen
// supplied; do not add claims that are not on the CV.

export interface Bullet {
  lead?: string;
  text: string;
}

export interface Role {
  id: string;
  title: string;
  org: string;
  location: string;
  dates: string;
  summary?: string;
  headline: string;
  bullets: Bullet[];
}

export interface Project {
  id: string;
  name: string;
  subtitle: string;
  headline: string;
  bullets: Bullet[];
}

export interface SkillGroup {
  id: string;
  label: string;
  items: string[];
}

export interface Achievement {
  id: string;
  name: string;
  metric: string;
}

export const PROFILE = {
  name: 'Ewen Low',
  tagline: 'Embodied AI · Robot Learning',
  email: 'ewen.low@u.nus.edu',
  github: 'https://github.com/oolongwater',
  githubHandle: 'oolongwater',
  linkedin: 'https://www.linkedin.com/in/ewen-low',
  linkedinHandle: 'ewen-low',
  cvPdf: '/Ewen_Low_CV.pdf',
  citizenship: 'Singaporean citizen • H1B1 eligible (no lottery)',
  intro:
    'NUS Computer Science (B.Comp. Hons., expected May 2027) and Embodied AI Research Assistant at the Stanford Vision & Learning Lab.',
};

export const RESEARCH_INTERESTS =
  'Embodied foundation models and robot learning; vision-language grounding of free-form instructions into executable plans; hierarchical policies coupling low-frequency semantic reasoning with high-frequency closed-loop control; sim-to-real transfer, failure attribution, and efficient inference on resource-constrained hardware.';

export const EXPERIENCE: Role[] = [
  {
    id: 'svl',
    title: 'Embodied AI Research Assistant',
    org: 'Stanford Vision & Learning Lab',
    location: 'Stanford, CA',
    dates: 'Feb 2026 – Present',
    summary:
      'Scene-graph-based navigation for HADR search and rescue: language-instructed indoor navigation in unmapped, hazard-affected buildings under partial observability.',
    headline: '180 s continuous autonomous multi-room navigation',
    bullets: [
      {
        lead: 'Structured representation for language grounding',
        text: "Designed the project's scene-graph schema (v0) — a four-level typed hierarchy (building/floor → room/region → connector → object/target) as a NetworkX MultiDiGraph with a dual ground-truth/observed state overlay, specified in Pydantic v2. Attributes encode traversability, connector clearance and open/constrained/blocked state, visibility, and hazard severity, so a free-form instruction grounds to a symbolic goal and is planned over incrementally rather than against a pre-built complete map.",
      },
      {
        lead: 'Hierarchical control — semantic planner over reactive controller',
        text: 'Built the low-level stack on a TurtleBot in OmniGibson / NVIDIA Isaac Sim: A* global planning over an object-aware traversability grid, pure-pursuit following with 0.75 m lookahead and alignment-scaled velocity, and 2D LiDAR reactive avoidance — 180 s continuous autonomous multi-room navigation, replanning on >1.2 m deviation. Separates low-frequency route selection from high-frequency closed-loop control so the planner transfers across embodiments (wheeled → legged).',
      },
      {
        lead: 'Hazard benchmark, experimental design, failure attribution',
        text: 'Co-designing an AI2-THOR/Unity benchmark with parameterised hazards (smoke-driven visibility loss, falling debris, progressive obstruction) that perturb latent physical properties mid-episode and propagate to visibility, connectivity, and traversability, forcing online graph revision. Adopted an oracle-first protocol to isolate planner from perception failures; developing connectivity-change-aware metrics beyond SR/SPL (step/trajectory accuracy, soft-SPL, nDTW); caught a connector-extraction defect in the multi-floor parser before it reached reported results.',
      },
    ],
  },
  {
    id: 'fusion',
    title: 'AI Systems Engineer',
    org: 'Fusion Fund',
    location: 'Palo Alto, CA',
    dates: 'Aug 2025 – Present',
    headline: '~40% fewer failed queries',
    bullets: [
      {
        lead: 'Multi-agent orchestration',
        text: 'Designed and evaluated a multi-agent RAG pipeline (query classification, structured parsing, multi-source semantic retrieval, confidence-scored quality checking) with fallback policies triggered below a 0.7 confidence threshold, reducing failed queries by ~40%.',
      },
      {
        lead: 'Representation and retrieval evaluation',
        text: 'Benchmarked embedding strategies (Gemini vs. sentence-transformers) across 300+ heterogeneous documents; implemented metadata-filtered retrieval in ChromaDB and quantified precision/recall trade-offs per query type. Built a PubMed/arXiv monitoring pipeline now reused for systematic literature review in the robotics work above.',
      },
    ],
  },
  {
    id: 'dso',
    title: 'Computer Vision Research Intern',
    org: 'DSO National Laboratories',
    location: 'Singapore',
    dates: 'Feb 2023 – May 2023',
    headline: 'YOLOv5 on an NVIDIA Jetson TX2 for drone video',
    bullets: [
      {
        lead: 'Real-time perception on embedded hardware',
        text: 'Trained and deployed a YOLOv5 detector on an NVIDIA Jetson TX2 for military-vehicle detection in drone video; characterised the accuracy–latency frontier under embedded memory and compute constraints in PyTorch.',
      },
      {
        lead: 'Multi-robot synchronisation and low-latency transport',
        text: 'Implemented Precision Time Protocol to synchronise multi-robot video streams; engineered a GStreamer/DeepStream pipeline for hardware-accelerated compression and RTSP transport. Deployment procedures documented and adopted by the lab for subsequent installations.',
      },
    ],
  },
  {
    id: 'comms',
    title: 'NLP Engineer',
    org: 'Stealth Startup',
    location: 'Singapore',
    dates: 'May 2024 – Aug 2024',
    headline: 'Viber appointment-booking agent',
    bullets: [
      {
        text: 'Built a Viber appointment-booking agent with natural-language understanding; iteratively refined the NLU model by mining interaction logs for failure modes, improving task completion rate over the deployment period.',
      },
    ],
  },
];

export const PROJECTS: Project[] = [
  {
    id: 'videograph',
    name: 'VideoGraph',
    subtitle: 'Multi-Model Orchestration for Educational Video Generation',
    headline: 'Full animated video generation in under 3 minutes',
    bullets: [
      {
        text: 'Orchestrated content planning (Gemini), code generation (Claude, Cerebras), mathematical animation (Manim), and speech synthesis (ElevenLabs) with automatic code repair via LLM feedback loops; full animated video generation in under 3 minutes on a serverless Modal.com backend, with sub-50 ms concept retrieval over sentence-transformer embeddings.',
      },
    ],
  },
  {
    id: 'sculptsync',
    name: 'SculptSync',
    subtitle: 'Real-Time Biomechanical Analysis',
    headline: 'Real-time pose estimation at 30+ FPS',
    bullets: [
      {
        text: 'Real-time pose estimation at 30+ FPS (MediaPipe, 33 landmarks; OpenCV.js optical flow) with exercise-specific state machines for repetition segmentation, and a Dynamic Time Warping pipeline using cosine similarity for temporal alignment of pose sequences against reference trajectories.',
      },
    ],
  },
];

export const EDUCATION = {
  school: 'National University of Singapore',
  degree: 'B.Comp. Computer Science (Hons.)',
  location: 'Singapore',
  dates: 'Expected May 2027',
  coursework: [
    'Machine Learning',
    'Deep Learning',
    'Artificial Intelligence',
    'Computer Vision',
    'NLP',
    'Distributed Systems',
    'Linear Algebra',
    'Probability & Statistics',
  ],
};

export const SKILLS: SkillGroup[] = [
  {
    id: 'ml',
    label: 'Languages & ML',
    items: [
      'Python',
      'C++',
      'Go',
      'TypeScript',
      'SQL',
      'PyTorch',
      'Transformer architectures',
      'VLM/LLM orchestration and evaluation',
      'sentence-transformers',
      'YOLOv5',
      'OpenCV',
      'MediaPipe',
      'ChromaDB',
    ],
  },
  {
    id: 'robotics',
    label: 'Robotics & Simulation',
    items: [
      'NVIDIA Isaac Sim',
      'OmniGibson / BEHAVIOR-1K',
      'AI2-THOR / ProcTHOR',
      'Unity',
      '2D LiDAR',
      'differential-drive control',
      'A* planning',
      'pure-pursuit control',
      'TurtleBot',
      'NetworkX',
      'Pydantic v2',
    ],
  },
  {
    id: 'deploy',
    label: 'Deployment',
    items: [
      'NVIDIA Jetson TX2',
      'GStreamer/DeepStream',
      'FFmpeg',
      'Docker',
      'Linux',
      'AWS',
      'GCP',
      'Modal',
      'FastAPI',
      'React',
      'PostgreSQL',
    ],
  },
];

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'navigator', name: 'Autonomous Navigator', metric: '180 s continuous autonomous multi-room navigation' },
  { id: 'architect', name: 'Graph Architect', metric: "Designed the project's scene-graph schema (v0)" },
  { id: 'whisperer', name: 'Query Whisperer', metric: '~40% fewer failed queries with a multi-agent RAG pipeline' },
  { id: 'edge', name: 'Edge Deployer', metric: 'YOLOv5 on an NVIDIA Jetson TX2 for drone video' },
  { id: 'conversationalist', name: 'Conversationalist', metric: 'Built a Viber appointment-booking agent' },
  { id: 'director', name: 'Director', metric: 'Full animated video generation in under 3 minutes (VideoGraph)' },
  { id: 'mocap', name: 'Motion Capture', metric: 'Real-time pose estimation at 30+ FPS (SculptSync)' },
  { id: 'polyglot', name: 'Polyglot', metric: 'Python, C++, Go, TypeScript and SQL' },
];

export const SITE_HELP =
  'Type an instruction or tap a room. The robot grounds your words to a symbolic goal, plans a global path with A* on the occupancy grid, then follows it with pure pursuit while its 2D LiDAR sweeps: a miniature of the TurtleBot navigation stack Ewen built at the Stanford Vision & Learning Lab.';
