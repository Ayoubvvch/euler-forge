import type { AppLang } from '../core/storage/progressStore';

export interface I18nStrings {
  appName: string;
  tagline: string;
  dir: 'rtl' | 'ltr';
  techniques: Record<string, string>;
  difficulty: Record<number, string>;
  newRandom: string;
  customLimit: string;
  openSeed: string;
  mastery: string;
  xray: string;
  sound: string;
  shortcuts: string;
  modules: string;
  derivationTree: string;
  microscope: string;
  tableAndGraph: string;
  squeezeTab: string;
  vaultAndHints: string;
  undo: string;
  redo: string;
  reset: string;
  forkFromRoot: string;
  replay: string;
  copyLatex: string;
  copyMarkdown: string;
  evaluate: string;
  cancelCommon: string;
  dominantTerm: string;
  simplify: string;
  commonDenom: string;
  expand: string;
  factor: string;
  conj2: string;
  conjN: string;
  mulDiv: string;
  addSub: string;
  pullFactor: string;
  subst: string;
  replace: string;
  groupSelected: string;
  cancelPair: string;
  clearSelection: string;
  sculptTitle: string;
  selectedNodeTitle: string;
  hintDrag: string;
  dragTip: string;
  lowerBound: string;
  upperBound: string;
  verifySqueeze: string;
  squeezeTitle: string;
  squeezeSubtitle: string;
  hintsTitle: string;
  revealProof: string;
  hideProof: string;
  vaultTitle: string;
  customModalTitle: string;
  exprPlaceholder: string;
  variable: string;
  targetPoint: string;
  side: string;
  sideBoth: string;
  sideRight: string;
  sideLeft: string;
  saveToVault: string;
  loadLimit: string;
  preview: string;
  cancel: string;
  apply: string;
  copied: string;
  shatteredTitle: string;
  nextBoss: string;
  tryAnotherWay: string;
  casConnecting: string;
  casOfflineError: string;
  retry: string;
  domainGuards: string;
  branchLabel: string;
  stepsCount: string;
  emptyVault: string;
  customVault: string;
  masteryTitle: string;
  totalShattered: string;
  pureSolo: string;
  trapImmunity: string;
  streak: string;
  nodeActions: Record<string, string>;
  comingSoonTitle: string;
  backToLimits: string;
  seedPlaceholder: string;
  loadSeed: string;
  scopeWhole: string;
  scopeNum: string;
  scopeDen: string;
  presets: string;
  customExpr: string;
  strictModeOn: string;
  strictModeOff: string;
  freePeek: string;
  auditTitle: string;
  auditBlockedNote: string;
  signStudyTitle: string;
  signStudySubtitle: string;
  chooseDenSign: string;
  chooseFinalLimit: string;
  verifySignBtn: string;
  denZeroPlus: string;
  denZeroMinus: string;
  denSplit: string;
  limPosInf: string;
  limNegInf: string;
  limSplit: string;
  perfect20: string;
  peekBannerTitle: string;
  continueTraining: string;
  openSqueezeBtn: string;
  updateBtn: string;
  updateTitle: string;
  currentVersion: string;
  checkingUpdates: string;
  upToDate: string;
  updateAvailable: string;
  updateNowBtn: string;
  updatePortableBtn: string;
  openReleaseBtn: string;
  recheckUpdates: string;
  updateDownloading: string;
  updateInstalling: string;
  updateCheckFailed: string;
  updateManualHint: string;
  updatePortableHint: string;
  goalLabel: string;
  goalIndet: string;
  goalNeedSign: string;
  goalNeedSqueeze: string;
  goalReady: string;
  goalFreeSandbox: string;
  selectRangeBtn: string;
  selectRangeActive: string;
  expandSelBtn: string;
  shrinkSelBtn: string;
  editInlineBtn: string;
  applyStepBtn: string;
  freeStepPlaceholder: string;
  freeStepLabel: string;
  dragTrayTitle: string;
  dragMulDivLabel: string;
  dragAddSubLabel: string;
  clickAgainTip: string;
}

const AR: I18nStrings = {
  appName: 'Euler Forge',
  tagline: 'ورشة النهايات التفاعلية • Sandbox حر 100% أوفلاين',
  dir: 'rtl',
  techniques: {
    all: 'خلطة عشوائية (الكل)',
    poly_factor: 'التعميل و 0/0',
    sqrt_conjugate: 'المرافق من الرتبة 2',
    nth_root: 'الجذور من الرتبة n',
    trig: 'النهايات المثلثية',
    ln_limits: 'النهايات اللوغاريتمية (ln)',
    exp_limits: 'النهايات الأسية (exp)',
    add_sub_zero: 'الإضافة والطرح (±0)',
    hybrid: 'الوحوش الهجينة',
    seq_limits: 'نهايات المتتاليات',
  },
  difficulty: {
    1: 'أساسي L1',
    2: 'وطني L2',
    3: 'أسطوري L3',
  },
  newRandom: 'تحدٍ جديد',
  customLimit: 'نهاية مخصصة',
  openSeed: 'بذرة',
  mastery: 'الإتقان',
  xray: 'أشعة X',
  sound: 'الصوت',
  shortcuts: 'الاختصارات',
  modules: 'الوحدات',
  derivationTree: 'شجرة البرهان',
  microscope: 'المجهر البياني',
  tableAndGraph: 'المنحنى',
  squeezeTab: 'التأطير',
  vaultAndHints: 'الخزنة',
  undo: 'تراجع',
  redo: 'إعادة',
  reset: 'إعادة تعيين',
  forkFromRoot: 'طريقة أخرى (تفرّع)',
  replay: 'إعادة العرض',
  copyLatex: 'نسخ LaTeX',
  copyMarkdown: 'نسخ MD',
  evaluate: 'تقييم النهاية',
  cancelCommon: 'اختزال',
  dominantTerm: 'الحد الأعلى',
  simplify: 'تبسيط',
  commonDenom: 'توحيد المقام',
  expand: 'نشر',
  factor: 'تعميل',
  conj2: 'مرافق²',
  conjN: 'مرافقⁿ',
  mulDiv: '× / ÷ E',
  addSub: '+E − E',
  pullFactor: 'إخراج عامل',
  subst: 'تغيير المتغير',
  replace: 'استبدال',
  groupSelected: 'تجميع (…)',
  cancelPair: 'اختزال الزوج',
  clearSelection: 'إلغاء التحديد',
  sculptTitle: 'أدوات النحت الحر (افعل أي شيء!)',
  selectedNodeTitle: 'إجراءات الجزء المحدد',
  hintDrag: 'اسحب أي حد أو عامل لإسقاطه على هدف مضيء، أو Ctrl+نقر لتحديد أكثر من جزء، أو نقرة يمين لقائمة فورية.',
  dragTip: 'اسحب للإسقاط المباشر',
  lowerBound: 'الحد الأدنى g(x)',
  upperBound: 'الحد الأعلى h(x)',
  verifySqueeze: 'تحقّق من التأطير وحطّم الدرع',
  squeezeTitle: 'مبرهنة التأطير (الشرطيان)',
  squeezeSubtitle: 'أثبت أن g(x) ≤ f(x) ≤ h(x) بجوار النقطة وأن لهما نفس النهاية.',
  hintsTitle: 'تلميحات غير حارقة للحل',
  revealProof: 'كشف البرهان الكامل (اختياري)',
  hideProof: 'إخفاء البرهان',
  vaultTitle: 'خزنة التمارين الوطنية (20 وحشاً)',
  customModalTitle: 'استوديو النهاية المخصصة',
  exprPlaceholder: 'مثال: (sqrt(x^2+3)-2)/(x-1) أو sin(3*x)/x',
  variable: 'المتغير',
  targetPoint: 'يؤول إلى',
  side: 'الجهة',
  sideBoth: 'كلا الجهتين',
  sideRight: 'يمين (+)',
  sideLeft: 'يسار (−)',
  saveToVault: 'حفظ في خزنتي',
  loadLimit: 'تحميل للمختبر',
  preview: 'معاينة فورية',
  cancel: 'إلغاء',
  apply: 'تطبيق',
  copied: 'تم النسخ ✓',
  shatteredTitle: 'تم تحطيم الدرع بنجاح!',
  nextBoss: 'الوحش التالي',
  tryAnotherWay: 'حل بطريقة أخرى',
  casConnecting: 'جاري تشغيل محرك SymPy CAS...',
  casOfflineError: 'تعذّر الاتصال بمحرك الرياضيات SymPy.',
  retry: 'إعادة المحاولة',
  domainGuards: 'شروط التعريف',
  branchLabel: 'فرع',
  stepsCount: 'خطوات',
  emptyVault: 'لم تحفظ نهايات مخصصة بعد.',
  customVault: 'نهاياتي المحفوظة',
  masteryTitle: 'سجل الإتقان ومقاومة الفخاخ',
  totalShattered: 'دروع محطمة',
  pureSolo: 'حل حر صافي',
  trapImmunity: 'فخاخ مُكتشفة',
  streak: 'السلسلة',
  comingSoonTitle: 'وحدة مستقبلية في خارطة Euler Forge',
  backToLimits: 'العودة إلى مختبر النهايات',
  seedPlaceholder: 'مثال: 2BAC-TRIG-L2-ABCDE',
  loadSeed: 'فتح البذرة',
  scopeWhole: 'العبارة كاملة',
  scopeNum: 'البسط',
  scopeDen: 'المقام',
  presets: 'اقتراحات ذكية',
  customExpr: 'عبارة مخصصة',
  strictModeOn: 'تحدي صارم',
  strictModeOff: 'وضع حر',
  freePeek: 'معاينة حرة (دون احتساب)',
  auditTitle: 'تدقيق البرهان (معيار الوطني 20/20)',
  auditBlockedNote: 'في وضع التحدي الصارم لا يُحطّم الدرع إلا بعد رفع الشكل غير المحدد وسلامة كل الخطوات.',
  signStudyTitle: 'دراسة إشارة المقام (k / 0±)',
  signStudySubtitle: 'حدّد إشارة المقام بجوار نقطة النهاية ثم استنتج النهاية الموافقة.',
  chooseDenSign: 'إشارة المقام بجوار النقطة',
  chooseFinalLimit: 'النهاية الناتجة',
  verifySignBtn: 'تحقّق وحطّم الدرع',
  denZeroPlus: '0⁺ (موجب)',
  denZeroMinus: '0⁻ (سالب)',
  denSplit: 'يسار ≠ يمين (0⁻ / 0⁺)',
  limPosInf: '+∞',
  limNegInf: '−∞',
  limSplit: 'مختلفتان (L⁻ ≠ L⁺)',
  perfect20: 'علامة كاملة 20/20',
  peekBannerTitle: 'معاينة حرة (لم يُحتسب فوزاً)',
  continueTraining: 'أكمل الحل',
  openSqueezeBtn: 'افتح تبويب التأطير',
  updateBtn: 'تحديث',
  updateTitle: 'تحديث Euler Forge',
  currentVersion: 'الإصدار الحالي',
  checkingUpdates: 'جارٍ فحص التحديثات من GitHub...',
  upToDate: 'لديك أحدث إصدار بالفعل!',
  updateAvailable: 'يتوفر إصدار جديد',
  updateNowBtn: 'تحديث وإعادة التشغيل',
  updatePortableBtn: 'تحديث Portable تلقائياً',
  openReleaseBtn: 'فتح صفحة التحميل',
  recheckUpdates: 'إعادة الفحص',
  updateDownloading: 'جارٍ التنزيل...',
  updateInstalling: 'جارٍ التثبيت وإعادة التشغيل...',
  updateCheckFailed: 'تعذّر التحقق من التحديثات (تحقّق من الاتصال بالإنترنت).',
  updateManualHint: 'هذه النسخة مبنية بدون مفتاح توقيع التحديث التلقائي — يمكنك تحميل المثبّت الجديد من صفحة الإصدارات.',
  updatePortableHint: 'سيُغلق التطبيق مؤقتاً ويشغّل update-portable.ps1 لتحديث الملفات بأمان ثم إعادة فتحه.',
  goalLabel: 'الهدف',
  goalIndet: 'ارفع الشكل غير المحدد ({code}) بتحديد عبارة أو سحبها أو كتابة خطوتك، ثم قيّم النهاية.',
  goalNeedSign: 'الشكل غير المحدد زال! الآن ادرس إشارة المقام (0⁺ أو 0⁻) لإيجاد ±∞.',
  goalNeedSqueeze: 'يوجد تذبذب محدود — افتح تبويب «التأطير» وأثبت g(x) ≤ f(x) ≤ h(x).',
  goalReady: 'جاهز! يمكنك التعويض المباشر والضغط على «تقييم النهاية».',
  goalFreeSandbox: 'وضع الرمل الحر: اسحب، حدّد أي عبارة، عدّل أي جزء مباشرة، أو اكتب أي خطوة بالأسفل!',
  selectRangeBtn: 'تحديد عبارة',
  selectRangeActive: 'اختر الطرف الثاني للعبارة',
  expandSelBtn: 'توسيع ▲',
  shrinkSelBtn: 'تضييق ▼',
  editInlineBtn: 'تعديل مباشر',
  applyStepBtn: 'نفّذ الخطوة',
  freeStepPlaceholder: 'اكتب الخطوة التالية أو عدّل المعادلة بحرية… مثال: ((x-2)*(x+2))/(x-2)',
  freeStepLabel: 'مسودة حرة (=)',
  dragTrayTitle: 'أفلت العبارة هنا لتطبيق التحويل فوراً:',
  dragMulDivLabel: '× / ÷ بها',
  dragAddSubLabel: '+ / − بها',
  clickAgainTip: 'انقر للتحديد • انقر مجدداً لتوسيع العبارة • عجلة الماوس للتوسيع/التضييق • اسحب على هدف مضيء',
  nodeActions: {
    commute_left: '← تقديم',
    commute_right: 'تأخير →',
    ungroup: 'فك الأقواس',
    std_lim: 'نهاية اعتيادية → قيمة',
    tan_sin_cos: 'tan → sin/cos',
    double_angle_sin: 'sin(2u) → 2sin·cos',
    double_angle_cos: 'cos(2u) → 1−2sin²',
    expand_trig: 'نشر مثلثي',
    one_minus_cos: '1−cos → 2sin²',
    one_plus_cos: '1+cos → 2cos²',
    pythag_sin2: 'sin² → 1−cos²',
    pythag_cos2: 'cos² → 1−sin²',
    trig_simp: 'تبسيط مثلثي',
    abs_neg: '|u| → −u',
    abs_pos: '|u| → +u',
    ln_expand: 'تفكيك ln',
    ln_combine: 'تجميع ln',
    exp_expand: 'تفكيك exp',
    exp_combine: 'تجميع exp',
    exp_ln_rewrite: 'uᵛ → e^(v·ln u)',
    pow_simp: 'توحيد القوى',
    conj_2: 'مرافق²',
    conj_n: 'مرافقⁿ',
    cancel: 'اختزال',
    split_frac: 'فصل الكسر',
    invert_frac: 'قلب كسر مركب',
    factor: 'تعميل',
    factor_root_x0: 'قسمة على (x−x₀)',
    derivative_number: 'العدد المشتق f′(x₀)',
    croissance_comparee: 'التزايد المقارن',
    expand: 'نشر',
    common_denom: 'توحيد المقام',
    mul_one: '× / ÷ E',
    add_zero: '+E − E',
    custom_factor: 'إخراج عامل',
    replace: 'استبدال',
  },
};

const EN: I18nStrings = {
  appName: 'Euler Forge',
  tagline: 'Interactive Limits Sandbox • 100% Offline Desktop Engine',
  dir: 'ltr',
  techniques: {
    all: 'Random Mix (All)',
    poly_factor: 'Factoring & 0/0',
    sqrt_conjugate: 'Square-Root Conjugate',
    nth_root: 'n-th Roots',
    trig: 'Trig Limits',
    ln_limits: 'Logarithmic (ln)',
    exp_limits: 'Exponential (exp)',
    add_sub_zero: 'Add & Subtract ±0',
    hybrid: 'Hybrid Multi-Tool',
    seq_limits: 'Sequence Limits',
  },
  difficulty: {
    1: 'Basic L1',
    2: 'Exam L2',
    3: 'Hard L3',
  },
  newRandom: 'New Boss',
  customLimit: 'Custom Limit',
  openSeed: 'Seed',
  mastery: 'Mastery',
  xray: 'X-Ray',
  sound: 'Audio',
  shortcuts: 'Shortcuts',
  modules: 'Modules',
  derivationTree: 'Derivation Tree',
  microscope: 'Microscope',
  tableAndGraph: 'Table & Graph',
  squeezeTab: 'Squeeze',
  vaultAndHints: 'Vault & Hints',
  undo: 'Undo',
  redo: 'Redo',
  reset: 'Reset',
  forkFromRoot: 'Solve Another Way',
  replay: 'Replay',
  copyLatex: 'Copy LaTeX',
  copyMarkdown: 'Copy MD',
  evaluate: 'Evaluate Limit',
  cancelCommon: 'Cancel',
  dominantTerm: 'Dominant Term',
  simplify: 'Simplify',
  commonDenom: 'Common Denom',
  expand: 'Expand',
  factor: 'Factor',
  conj2: 'Conj²',
  conjN: 'Conjⁿ',
  mulDiv: '× / ÷ E',
  addSub: '+E − E',
  pullFactor: 'Pull Factor',
  subst: 'Substitute t',
  replace: 'Replace',
  groupSelected: 'Group (…)',
  cancelPair: 'Cancel Pair',
  clearSelection: 'Clear',
  sculptTitle: 'Free Sculptor Dock (Do Anything!)',
  selectedNodeTitle: 'Selected Node Actions',
  hintDrag: 'Drag any term/factor onto glowing targets, Ctrl+Click to multi-select, or right-click for instant surgical menu.',
  dragTip: 'Drag onto target',
  lowerBound: 'Lower bound g(x)',
  upperBound: 'Upper bound h(x)',
  verifySqueeze: 'Verify Squeeze & Shatter',
  squeezeTitle: 'Squeeze Theorem Sandbox',
  squeezeSubtitle: 'Prove g(x) ≤ f(x) ≤ h(x) near the target with identical limits.',
  hintsTitle: 'Non-Spoiler Hints',
  revealProof: 'Reveal Full Proof (Optional)',
  hideProof: 'Hide Proof',
  vaultTitle: 'National Exam Boss Vault (20 Classics)',
  customModalTitle: 'Custom Limit Studio',
  exprPlaceholder: 'e.g. (sqrt(x^2+3)-2)/(x-1) or sin(3*x)/x',
  variable: 'Variable',
  targetPoint: 'Approaches',
  side: 'Side',
  sideBoth: 'Both sides',
  sideRight: 'Right (+)',
  sideLeft: 'Left (−)',
  saveToVault: 'Save to Vault',
  loadLimit: 'Load into Lab',
  preview: 'Live Preview',
  cancel: 'Cancel',
  apply: 'Apply',
  copied: 'Copied ✓',
  shatteredTitle: 'Boss Shield Shattered!',
  nextBoss: 'Next Boss',
  tryAnotherWay: 'Solve Another Way',
  casConnecting: 'Starting SymPy CAS engine...',
  casOfflineError: 'Could not reach SymPy CAS engine.',
  retry: 'Retry',
  domainGuards: 'Domain Guards',
  branchLabel: 'Branch',
  stepsCount: 'steps',
  emptyVault: 'No saved custom limits yet.',
  customVault: 'My Saved Limits',
  masteryTitle: 'Mastery & Trap Immunity',
  totalShattered: 'Shields Shattered',
  pureSolo: 'Pure Solo',
  trapImmunity: 'Traps Caught',
  streak: 'Streak',
  comingSoonTitle: 'Upcoming Euler Forge Module',
  backToLimits: 'Back to Limits Lab',
  seedPlaceholder: 'e.g. 2BAC-TRIG-L2-ABCDE',
  loadSeed: 'Open Seed',
  scopeWhole: 'Whole',
  scopeNum: 'Numerator',
  scopeDen: 'Denominator',
  presets: 'Smart Presets',
  customExpr: 'Custom Expression',
  strictModeOn: 'Strict Exam',
  strictModeOff: 'Free Sandbox',
  freePeek: 'Free Peek (unranked)',
  auditTitle: 'Proof Audit (20/20 Rigor Rubric)',
  auditBlockedNote: 'In Strict Exam Mode, the Boss Shield only shatters after lifting the indeterminate form with valid steps.',
  signStudyTitle: 'Denominator Sign Study (k / 0±)',
  signStudySubtitle: 'Determine the denominator sign near the target point, then pick the resulting limit.',
  chooseDenSign: 'Denominator sign near target',
  chooseFinalLimit: 'Resulting limit',
  verifySignBtn: 'Verify & Shatter Shield',
  denZeroPlus: '0⁺ (positive)',
  denZeroMinus: '0⁻ (negative)',
  denSplit: 'Split (left ≠ right)',
  limPosInf: '+∞',
  limNegInf: '−∞',
  limSplit: 'Split (L⁻ ≠ L⁺)',
  perfect20: 'Perfect 20/20',
  peekBannerTitle: 'Free Peek (not ranked)',
  continueTraining: 'Continue Solving',
  openSqueezeBtn: 'Open Squeeze Tab',
  updateBtn: 'Update',
  updateTitle: 'Euler Forge Updates',
  currentVersion: 'Current version',
  checkingUpdates: 'Checking GitHub Releases...',
  upToDate: 'You are up to date!',
  updateAvailable: 'New version available',
  updateNowBtn: 'Update & Restart',
  updatePortableBtn: 'Update Portable Now',
  openReleaseBtn: 'Open Release Page',
  recheckUpdates: 'Check Again',
  updateDownloading: 'Downloading update...',
  updateInstalling: 'Installing & restarting...',
  updateCheckFailed: 'Could not check for updates (check your internet connection).',
  updateManualHint: 'This build has no signing key configured yet — download the latest installer directly from GitHub Releases.',
  updatePortableHint: 'The app will close briefly, run update-portable.ps1 to safely swap binaries, and relaunch automatically.',
  goalLabel: 'Goal',
  goalIndet: 'Lift the indeterminate form ({code}) by selecting/dragging an expression or writing your step, then Evaluate.',
  goalNeedSign: 'Form cleared! Study the denominator sign (0⁺ / 0⁻) to determine ±∞.',
  goalNeedSqueeze: 'Bounded oscillation — open the Squeeze tab and prove g(x) ≤ f(x) ≤ h(x).',
  goalReady: 'Ready! Direct substitution works — press Evaluate Limit.',
  goalFreeSandbox: 'Free Sandbox: drag, select any expression, edit inline, or write any next line below!',
  selectRangeBtn: 'Select Expr',
  selectRangeActive: 'Click end term of expression',
  expandSelBtn: 'Expand ▲',
  shrinkSelBtn: 'Narrow ▼',
  editInlineBtn: 'Edit Inline',
  applyStepBtn: 'Apply Step',
  freeStepPlaceholder: 'Write the next step freely… e.g. ((x-2)*(x+2))/(x-2)',
  freeStepLabel: 'Free Scratchpad (=)',
  dragTrayTitle: 'Drop the expression onto a move below:',
  dragMulDivLabel: '× / ÷ by it',
  dragAddSubLabel: '+ / − by it',
  clickAgainTip: 'Click to select • Click again to widen • Wheel to widen/narrow • Drag onto a lit target',
  nodeActions: {
    commute_left: '← Move',
    commute_right: 'Move →',
    ungroup: 'Ungroup',
    std_lim: 'Std Lim → val',
    tan_sin_cos: 'tan → sin/cos',
    double_angle_sin: 'sin(2u) → 2sin·cos',
    double_angle_cos: 'cos(2u) → 1−2sin²',
    expand_trig: 'Expand Trig',
    one_minus_cos: '1−cos → 2sin²',
    one_plus_cos: '1+cos → 2cos²',
    pythag_sin2: 'sin² → 1−cos²',
    pythag_cos2: 'cos² → 1−sin²',
    trig_simp: 'Trig Simp',
    abs_neg: '|u| → −u',
    abs_pos: '|u| → +u',
    ln_expand: 'Expand ln',
    ln_combine: 'Combine ln',
    exp_expand: 'Split exp',
    exp_combine: 'Combine exp',
    exp_ln_rewrite: 'uᵛ → e^(v·ln u)',
    pow_simp: 'Rewrite Powers',
    conj_2: 'Conj²',
    conj_n: 'Conjⁿ',
    cancel: 'Cancel',
    split_frac: 'Split Frac',
    invert_frac: 'Invert Frac',
    factor: 'Factor',
    factor_root_x0: 'Div by (x−x₀)',
    derivative_number: "Deriv. f′(x₀)",
    croissance_comparee: 'Growth Comp.',
    expand: 'Expand',
    common_denom: 'Com. Denom',
    mul_one: '× / ÷ E',
    add_zero: '+E − E',
    custom_factor: 'Pull Factor',
    replace: 'Replace',
  },
};

const FR: I18nStrings = {
  ...EN,
  dir: 'ltr',
  tagline: 'Bac à sable interactif de limites • 100% hors ligne',
  techniques: {
    all: 'Mélange (Tout)',
    poly_factor: 'Factorisation & 0/0',
    sqrt_conjugate: 'Conjugué (ordre 2)',
    nth_root: 'Racines n-ièmes',
    trig: 'Trigonométrie',
    ln_limits: 'Logarithme (ln)',
    exp_limits: 'Exponentielle (exp)',
    add_sub_zero: 'Ajout & retrait (±0)',
    hybrid: 'Hybrides Multi-Outils',
    seq_limits: 'Suites numériques',
  },
  difficulty: {
    1: 'Base L1',
    2: 'Examen L2',
    3: 'Expert L3',
  },
  newRandom: 'Nouveau Défi',
  customLimit: 'Limite perso.',
  openSeed: 'Graine',
  mastery: 'Maîtrise',
  xray: 'Rayons X',
  sound: 'Audio',
  shortcuts: 'Raccourcis',
  modules: 'Modules',
  derivationTree: 'Arbre de preuve',
  microscope: 'Microscope',
  tableAndGraph: 'Table & Courbe',
  squeezeTab: 'Gendarmes',
  vaultAndHints: 'Coffre & Indices',
  undo: 'Annuler',
  redo: 'Rétablir',
  reset: 'Réinitialiser',
  forkFromRoot: 'Autre méthode',
  replay: 'Rejouer',
  copyLatex: 'Copier LaTeX',
  copyMarkdown: 'Copier MD',
  evaluate: 'Évaluer',
  cancelCommon: 'Simplifier',
  dominantTerm: 'Terme dominant',
  simplify: 'Réduire',
  commonDenom: 'Dén. commun',
  expand: 'Développer',
  factor: 'Factoriser',
  conj2: 'Conj²',
  conjN: 'Conjⁿ',
  pullFactor: 'Factoriser',
  subst: 'Substituer t',
  replace: 'Remplacer',
  groupSelected: 'Grouper (…)',
  cancelPair: 'Simplifier paire',
  clearSelection: 'Effacer',
  sculptTitle: 'Atelier libre',
  selectedNodeTitle: 'Actions sur la sélection',
  hintDrag: 'Glissez un terme sur une cible lumineuse, Ctrl+Clic pour sélection multiple, ou clic droit pour le menu rapide.',
  dragTip: 'Glisser vers une cible',
  lowerBound: 'Minorant g(x)',
  upperBound: 'Majorant h(x)',
  verifySqueeze: 'Vérifier les gendarmes',
  squeezeTitle: 'Théorème des gendarmes',
  squeezeSubtitle: 'Prouvez g(x) ≤ f(x) ≤ h(x) au voisinage du point avec la même limite.',
  hintsTitle: 'Indices non-spoilers',
  revealProof: 'Afficher la preuve complète',
  hideProof: 'Masquer la preuve',
  vaultTitle: 'Coffre Examen National (20 classiques)',
  customModalTitle: 'Studio Limite Personnalisée',
  exprPlaceholder: 'ex : (sqrt(x^2+3)-2)/(x-1) ou sin(3*x)/x',
  variable: 'Variable',
  targetPoint: 'Tend vers',
  side: 'Côté',
  sideBoth: 'Deux côtés',
  sideRight: 'Droite (+)',
  sideLeft: 'Gauche (−)',
  saveToVault: 'Enregistrer',
  loadLimit: 'Charger',
  preview: 'Aperçu en direct',
  cancel: 'Annuler',
  apply: 'Appliquer',
  copied: 'Copié ✓',
  shatteredTitle: 'Bouclier brisé !',
  nextBoss: 'Défi suivant',
  tryAnotherWay: 'Autre méthode',
  casConnecting: 'Démarrage du moteur SymPy CAS...',
  casOfflineError: 'Impossible de joindre le moteur SymPy CAS.',
  retry: 'Réessayer',
  domainGuards: 'Conditions de domaine',
  branchLabel: 'Branche',
  stepsCount: 'étapes',
  emptyVault: 'Aucune limite enregistrée.',
  customVault: 'Mes limites enregistrées',
  masteryTitle: 'Maîtrise & Immunité aux pièges',
  totalShattered: 'Boucliers brisés',
  pureSolo: 'Solo pur',
  trapImmunity: 'Pièges détectés',
  streak: 'Série',
  comingSoonTitle: 'Module Euler Forge à venir',
  backToLimits: 'Retour au Labo Limites',
  loadSeed: 'Ouvrir graine',
  scopeWhole: 'Expression',
  scopeNum: 'Numérateur',
  scopeDen: 'Dénominateur',
  presets: 'Astuces rapides',
  customExpr: 'Expression personnalisée',
  strictModeOn: 'Mode Examen',
  strictModeOff: 'Mode Libre',
  freePeek: 'Aperçu libre (hors classement)',
  auditTitle: 'Audit de preuve (Barème 20/20)',
  auditBlockedNote: 'En Mode Examen, le bouclier ne se brise qu’après levée réelle de la F.I. avec des étapes valides.',
  signStudyTitle: 'Étude du signe du dénominateur (k / 0±)',
  signStudySubtitle: 'Déterminez le signe du dénominateur près du point, puis choisissez la limite.',
  chooseDenSign: 'Signe du dénominateur',
  chooseFinalLimit: 'Limite résultante',
  verifySignBtn: 'Vérifier et briser le bouclier',
  denZeroPlus: '0⁺ (positif)',
  denZeroMinus: '0⁻ (négatif)',
  denSplit: 'Gauche ≠ Droite',
  limSplit: 'Distinctes (L⁻ ≠ L⁺)',
  perfect20: 'Parfait 20/20',
  peekBannerTitle: 'Aperçu libre (non classé)',
  continueTraining: 'Continuer',
  openSqueezeBtn: 'Ouvrir les Gendarmes',
  updateBtn: 'Mise à jour',
  updateTitle: 'Mises à jour Euler Forge',
  currentVersion: 'Version actuelle',
  checkingUpdates: 'Vérification sur GitHub Releases...',
  upToDate: 'Vous avez la dernière version !',
  updateAvailable: 'Nouvelle version disponible',
  updateNowBtn: 'Mettre à jour & Redémarrer',
  updatePortableBtn: 'Mettre à jour Portable',
  openReleaseBtn: 'Ouvrir la page',
  recheckUpdates: 'Revérifier',
  updateDownloading: 'Téléchargement...',
  updateInstalling: 'Installation et redémarrage...',
  updateCheckFailed: 'Impossible de vérifier les mises à jour (vérifiez la connexion).',
  updateManualHint: 'Cette version n’a pas encore de clé de signature — téléchargez l’installeur depuis GitHub Releases.',
  updatePortableHint: 'L’application va se fermer, exécuter update-portable.ps1 puis se relancer automatiquement.',
  goalLabel: 'Objectif',
  goalIndet: 'Levez la forme indéterminée ({code}) en sélectionnant/glissant une expression ou en écrivant l’étape.',
  goalNeedSign: 'Forme levée ! Étudiez le signe du dénominateur (0⁺ / 0⁻) pour trouver ±∞.',
  goalNeedSqueeze: 'Oscillation bornée — ouvrez l’onglet Gendarmes et prouvez g(x) ≤ f(x) ≤ h(x).',
  goalReady: 'Prêt ! La substitution directe fonctionne — cliquez sur Évaluer.',
  goalFreeSandbox: 'Bac à sable libre : glissez, sélectionnez une expression, modifiez ou écrivez librement !',
  selectRangeBtn: 'Sélect. expr.',
  selectRangeActive: 'Cliquez le terme final',
  expandSelBtn: 'Élargir ▲',
  shrinkSelBtn: 'Réduire ▼',
  editInlineBtn: 'Éditer ici',
  applyStepBtn: 'Appliquer',
  freeStepPlaceholder: 'Écrivez librement l’étape suivante… ex : ((x-2)*(x+2))/(x-2)',
  freeStepLabel: 'Brouillon libre (=)',
  dragTrayTitle: 'Déposez l’expression sur une action :',
  dragMulDivLabel: '× / ÷ par elle',
  dragAddSubLabel: '+ / − par elle',
  clickAgainTip: 'Clic: choisir • Reclic: élargir • Molette: élargir/réduire • Glisser vers une cible',
  nodeActions: {
    ...EN.nodeActions,
    commute_left: '← Déplacer',
    commute_right: 'Déplacer →',
    ungroup: 'Dégrouper',
    tan_sin_cos: 'tan → sin/cos',
    expand_trig: 'Dév. trigo',
    trig_simp: 'Simp. trigo',
    ln_expand: 'Dév. ln',
    ln_combine: 'Regrouper ln',
    exp_expand: 'Séparer exp',
    exp_combine: 'Regrouper exp',
    pow_simp: 'Puissances',
    cancel: 'Simplifier',
    split_frac: 'Séparer frac.',
    invert_frac: 'Inverser frac.',
    factor: 'Factoriser',
    factor_root_x0: 'Div. par (x−x₀)',
    derivative_number: "Nombre dérivé f′(x₀)",
    croissance_comparee: 'Croissance comp.',
    expand: 'Développer',
    common_denom: 'Dén. commun',
    custom_factor: 'Facteur perso.',
    replace: 'Remplacer',
  },
};

export function getStrings(lang: AppLang): I18nStrings {
  if (lang === 'en') return EN;
  if (lang === 'fr') return FR;
  return AR;
}

export function localizeShieldSummary(code: string | undefined, fallback: string, lang: AppLang): string {
  if (!code || lang === 'en') return fallback;
  if (lang === 'ar') {
    switch (code) {
      case '0/0':
        return 'درع مفعّل: شكل غير محدد 0/0 — عمّل أو اضرب في المرافق أو اختزل لتحطيمه!';
      case 'oo/oo':
        return 'درع مفعّل: شكل غير محدد ∞/∞ — أخرج الحد الأعلى واختزل!';
      case 'oo-oo':
        return 'درع مفعّل: شكل غير محدد ∞ − ∞ — جرّب المرافق أو الحد الأعلى أو ±Pivot!';
      case '0*oo':
        return 'درع مفعّل: شكل غير محدد 0 · ∞ — حوّلها لكسر أو غيّر المتغير t!';
      case 'NEED_SIGN':
        return 'انكشف الدرع! تحقّق من إشارة المقام (0⁺ أو 0⁻) عبر التقييم.';
      case 'NEED_SQUEEZE':
        return 'رُصد تذبذب محدود! أثبت النهاية بمبرهنة التأطير g(x) ≤ f(x) ≤ h(x).';
      case 'READY':
        return 'تم تحطيم الدرع! العبارة جاهزة للتعويض المباشر — اضغط تقييم النهاية.';
      default:
        return fallback;
    }
  }
  switch (code) {
    case '0/0':
      return 'Bouclier actif : F.I. 0/0 — factorisez, conjuguez ou simplifiez !';
    case 'oo/oo':
      return 'Bouclier actif : F.I. ∞/∞ — factorisez le terme dominant et simplifiez !';
    case 'oo-oo':
      return 'Bouclier actif : F.I. ∞ − ∞ — essayez le conjugué ou le terme dominant !';
    case '0*oo':
      return 'Bouclier actif : F.I. 0 · ∞ — réécrivez en fraction ou changez de variable !';
    case 'NEED_SIGN':
      return 'Vérifiez le signe du dénominateur (0⁺ ou 0⁻) avec Évaluer.';
    case 'NEED_SQUEEZE':
      return 'Oscillation bornée détectée ! Prouvez la limite via les gendarmes g(x) ≤ f(x) ≤ h(x).';
    case 'READY':
      return 'Bouclier brisé ! Substitution directe prête — cliquez sur Évaluer.';
    default:
      return fallback;
  }
}
