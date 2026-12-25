export interface MathModuleDefinition {
  id: string;
  order: string;
  status: 'active' | 'coming_soon';
  titleAr: string;
  titleEn: string;
  titleFr: string;
  shortSymbol: string;
  accent: string;
  descAr: string;
  descEn: string;
  descFr: string;
}

export const MODULE_REGISTRY: MathModuleDefinition[] = [
  {
    id: 'limits',
    order: '01',
    status: 'active',
    titleAr: 'مختبر النهايات',
    titleEn: 'Limits Lab',
    titleFr: 'Labo Limites',
    shortSymbol: 'lim',
    accent: '#2dd4bf',
    descAr: 'بيئة رملية مفتوحة لإزالة جميع الأشكال غير المحددة، التأطير، المجهر البياني، والبرهان المتشعّب.',
    descEn: 'Open sandbox for shattering indeterminate forms, squeeze theorem, curve microscope & branching proofs.',
    descFr: 'Bac à sable interactif pour lever toute forme indéterminée, gendarmes, microscope et arbre de preuve.',
  },
  {
    id: 'derivatives',
    order: '02',
    status: 'coming_soon',
    titleAr: 'الاشتقاق والتقعّر',
    titleEn: 'Derivatives',
    titleFr: 'Dérivabilité',
    shortSymbol: "f′",
    accent: '#60a5fa',
    descAr: 'قريباً: سلسلة الاشتقاق البصرية، جدول التغيرات التفاعلي، وتقريب المماس.',
    descEn: 'Coming soon: Visual chain rule sculpting, variation tables & tangent approximations.',
    descFr: 'Bientôt: Dérivation visuelle, tableaux de variations et tangentes.',
  },
  {
    id: 'integrals',
    order: '03',
    status: 'coming_soon',
    titleAr: 'التكامل والمساحات',
    titleEn: 'Integrals',
    titleFr: 'Intégrales',
    shortSymbol: '∫',
    accent: '#a78bfa',
    descAr: 'قريباً: المكاملة بالأجزاء بالسحب والإفلات، تغيير المتغير، وحساب المساحات والحجوم.',
    descEn: 'Coming soon: Drag-and-drop integration by parts, substitution & area/volume Forge.',
    descFr: 'Bientôt: Intégration par parties interactive, changement de variable et aires.',
  },
  {
    id: 'sequences-adv',
    order: '04',
    status: 'coming_soon',
    titleAr: 'المتتاليات الترجعية',
    titleEn: 'Sequences',
    titleFr: 'Suites',
    shortSymbol: 'uₙ',
    accent: '#fbbf24',
    descAr: 'قريباً: الترجع البصري، الدرج البياني للنقطة الثابتة، والهندسية/الحسابية المساعدة.',
    descEn: 'Coming soon: Cobweb fixed-point visualizer, induction builder & auxiliary sequences.',
    descFr: 'Bientôt: Escaliers de récurrence, suites auxiliaires et convergence.',
  },
  {
    id: 'complex',
    order: '05',
    status: 'coming_soon',
    titleAr: 'الأعداد العقدية',
    titleEn: 'Complex Numbers',
    titleFr: 'Complexes',
    shortSymbol: 'ℂ',
    accent: '#f472b6',
    descAr: 'قريباً: تحويلات المستوى العقدي، الصيغة الأسية، ودوران أويلر المباشر.',
    descEn: 'Coming soon: Argand plane transformations, Euler rotations & geometric loci.',
    descFr: 'Bientôt: Transformations du plan complexe, écriture exponentielle et lieux.',
  },
  {
    id: 'ode',
    order: '06',
    status: 'coming_soon',
    titleAr: 'المعادلات التفاضلية',
    titleEn: 'Diff. Equations',
    titleFr: 'Éq. Différentielles',
    shortSymbol: 'y″',
    accent: '#4ade80',
    descAr: 'قريباً: حقول الاتجاهات التفاعلية وحل المعادلات من الدرجة 1 و2.',
    descEn: 'Coming soon: Interactive slope fields & 1st/2nd order ODE solver sandbox.',
    descFr: 'Bientôt: Champs de directions interactifs et résolution EDO.',
  },
];
