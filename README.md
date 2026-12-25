# Euler Forge — ورشة النهايات التفاعلية (Windows 11)

**Euler Forge** تطبيق سطح مكتب أصلي لـ **Windows 11** (مبني بـ **Tauri v2 + React/TypeScript + KaTeX + Python/SymPy CAS Sidecar**) يعمل **100% أوفلاين بدون إنترنت وبدون الحاجة لـ GPU أو AVX2** (خفيف جداً ومناسب حتى لمعالجات i5-3470 وبطاقة مدمجة).

حوّلت الفكرة من مختبر **Lab** في `2BAC-Limits-APK` إلى **لعبة Sandbox رياضية مفتوحة للحاسوب** يمكنك فيها فعل **أي تحويل جبري بنفسك** حتى تحترف أي نهاية (وطنية أو مخصصة) مع قابلية توسع معمارية لإضافة وحدات رياضية مستقبلية!

## أبرز المميزات (Module 01: Limits Lab)
- **التلاعب المباشر بالسحب والإفلات (Drag & Drop AST)**: اسحب أي حد أو عامل داخل المعادلة لاختزاله، تعميله (أو التعميل القسري)، توزيعه، فصل/توحيد الكسور، أو إخراجه من الجذر مع فرض القيمة المطلقة `|x|` تلقائياً!
- **أشعة X الحية عند التمرير (Hover X-Ray)**: مرر الفأرة فوق أي جزء لترى سلوكه فوراً (`→ 0⁺`, `→ +∞`, `→ 1`, `osc`).
- **درع الوحش (Boss Shield) وراصد الفخاخ (3-Tier Oracle)**: يكتشف فوراً `0/0` و`∞/∞` و`∞−∞`، ويصطاد فخاخ الإشارة مثل `√(x²) = x` عند `−∞`، ويمنحك مثالاً مضاداً فورياً (`Counterexample`).
- **شجرة البرهان المتشعّبة (Branching Derivation DAG)**: جرّب أكثر من طريقة لنفس النهاية من الجذر، أعد العرض، أو انسخ البرهان بصيغة **LaTeX** أو **Markdown**.
- **المجهر البياني + مبرهنة التأطير (Squeeze Theorem)**: جدول تقارب حي، رسم بياني Canvas 2D متزامن، ومختبر تأطير `g(x) ≤ f(x) ≤ h(x)`.
- **أدوات النحت الحر (God-Mode)**: `×/÷ E`، `+E − E`، `Pull Factor`، `t = g(x)`، `العدد المشتق f'(x₀)`، `التزايد المقارن`، `القسمة على (x−x₀)`، المثلثات، اللوغاريتم والأسية.
- **خزنة 20 وحشاً وطنياً (2BAC PC Wataniyat Vault)** + **استوديو النهايات المخصصة** مع حفظ محلي.
- **ثلاث لغات (`AR` / `EN` / `FR`)** مع عزل تام لاتجاه المعادلات (`LTR`) واختصارات لوحة مفاتيح كاملة (`Ctrl+Z`, `Ctrl+Y`, `Enter`, `C`, `F`, `K`, `M`, `P`, `T`, `R`, `?`).

## البناء والتشغيل المحلي (Dev)
```bash
# 1. تشغيل خادم SymPy CAS المحلي
python3 python-cas/cas_worker.py --http --port 18421

# 2. تشغيل الواجهة
npm install --include=dev
npm run dev
```

## الاختبارات
```bash
PYTHONPATH=python-cas python3 -m unittest discover -s python-cas/tests -v
npm test
npm run build
```

## خارطة التطور المستقبلية (`src/core/registry/moduleRegistry.ts`)
- `01` **Limits Lab** ✅ (مفعّل بالكامل)
- `02` Derivatives & Variation Tables
- `03` Integrals & Areas Forge
- `04` Recursive Sequences & Cobwebs
- `05` Complex Numbers & Argand Lab
- `06` Differential Equations (ODEs)
