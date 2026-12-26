"""Arabic / French / English localization layer for Euler Forge CAS outputs.

Keeps core SymPy engines untouched while giving Moroccan 2BAC PC students
crisp, mathematically rigorous Arabic (and French) hints, options, oracle
verdicts, and action notes with exact algebraic expressions preserved.
"""

from __future__ import annotations

import re
from typing import Any


_AR_EXACT: dict[str, str] = {
    # Strategy hints
    "One tool is enough to solve this limit.": "أداة واحدة كافية لحسم هذه النهاية.",
    # Shield summaries
    "Boss Shield active: 0/0! Factor, Conjugate, or Cancel to shatter it.": "درع مفعّل: شكل غير محدد 0/0 — عمّل أو اضرب في المرافق أو اختزل لتحطيمه.",
    "Boss Shield active: ∞/∞! Pull out dominant terms and cancel.": "درع مفعّل: شكل غير محدد ∞/∞ — أخرج الحد الأعلى واختزل.",
    "Boss Shield active: ∞ − ∞! Try Conjugate, Dominant Term, or ±Pivot.": "درع مفعّل: شكل غير محدد ∞ − ∞ — جرّب المرافق أو الحد الأعلى أو الإضافة والطرح (±Pivot).",
    "Boss Shield active: 0 · ∞! Rewrite as a fraction or substitute t.": "درع مفعّل: شكل غير محدد 0 · ∞ — حوّل العبارة إلى كسر أو غيّر المتغير t.",
    "Shield cleared! Check denominator sign (0+ or 0−) with Evaluate.": "رُفع الشكل غير المحدد! ادرس إشارة المقام (0⁺ أو 0⁻) لإتمام النهاية.",
    "Shield shattered! Numerator → 0, denominator nonzero → limit is 0.": "رُفع الشكل غير المحدد! البسط يؤول إلى 0 والمقام غير منعدم، إذن النهاية 0.",
    "Direct evaluation ready (limit → 0).": "جاهزة للتعويض المباشر (النهاية تؤول إلى 0).",
    "Keep sculpting the expression — drag, tap, or evaluate anytime.": "واصل تبسيط العبارة بالسحب أو الأدوات حتى يختفي الشكل غير المحدد.",
    # Option scopes & identity labels
    "Numerator (top)": "البسط (أعلى)",
    "Denominator (bottom)": "المقام (أسفل)",
    "Whole Expression": "العبارة كاملة",
    "Full SymPy Factor (auto)": "تعميل جبري كامل (تلقائي)",
    "t = −x  ⇒  t → +∞ (clears −∞ sign traps!)": "t = −x  ⇒  t → +∞ (يزيل فخاخ إشارة −∞)",
    "t = 1/x  ⇒  t → 0⁻": "t = 1/x  ⇒  t → 0⁻",
    "t = 1/x  ⇒  t → 0⁺": "t = 1/x  ⇒  t → 0⁺",
    "t = ln(x)  ⇒  x = eᵗ, t → +∞": "t = ln(x)  ⇒  x = eᵗ، وt → +∞",
    "t = eˣ  ⇒  x = ln(t), t → +∞": "t = eˣ  ⇒  x = ln(t)، وt → +∞",
    "t = √x  ⇒  x = t², t → +∞": "t = √x  ⇒  x = t²، وt → +∞",
    "Replace √(x²) / |x| → −x (for x < 0)": "تعويض √(x²) / |x| بـ −x (من أجل x < 0)",
    "Replace √(x²) / |x| → +x (test trap!)": "تعويض √(x²) / |x| بـ +x (اختبار فخ الإشارة)",
    "tan(u) → sin(u) / cos(u)": "تحويل tan(u) إلى sin(u)/cos(u)",
    "Expand angle addition / double angle (expand_trig)": "نشر المجموع / ضعف الزاوية المثلثية",
    "1 − cos(u) → 2sin²(u/2)": "تحويل 1 − cos(u) إلى 2sin²(u/2)",
    "cos²(u) → 1 − sin²(u)": "تحويل cos²(u) إلى 1 − sin²(u)",
    "sin²(u) → 1 − cos²(u)": "تحويل sin²(u) إلى 1 − cos²(u)",
    "Apply trig simplification (trigsimp)": "تبسيط مثلثي",
    "Expand log: ln(A·B) / ln(A/B) / ln(uᵏ)": "تفكيك اللوغاريتم: ln(A·B) / ln(A/B) / ln(uᵏ)",
    "Combine logs: ln(A) − ln(B) → ln(A/B)": "تجميع اللوغاريتم: ln(A) − ln(B) → ln(A/B)",
    "Split exponents: eᵃ⁺ᵇ → eᵃ·eᵇ": "تفكيك الأسية: eᵃ⁺ᵇ → eᵃ·eᵇ",
    "Combine exponents: eᵃ·eᵇ → eᵃ⁺ᵇ": "تجميع الأسية: eᵃ·eᵇ → eᵃ⁺ᵇ",
    "Split fraction: (A + B)/C → A/C + B/C": "فصل الكسر: (A + B)/C → A/C + B/C",
    "Combine powers (powsimp / hidden bases 2²ⁿ = 4ⁿ)": "توحيد القوى والأساسات (مثل 2²ⁿ = 4ⁿ)",
    # Common notes
    "Identical algebraic expression.": "عبارة جبرية مطابقة تماماً.",
    "Verified symbolically.": "تم التحقق رمزياً.",
    "Verified numerically across domain.": "تم التحقق عددياً عبر المجال.",
    "Different function, same limit as x → target.": "دالة مختلفة لكنها تملك نفس النهاية عند النقطة المستهدفة.",
    "Changed variable and updated limit target.": "تم تغيير المتغير وتحديث نقطة النهاية.",
    "Could not sample real domain points.": "تعذّر أخذ نقاط حقيقية كافية من مجموعة التعريف.",
    "Matches near target; verify domain manually.": "متطابقة بجوار النقطة؛ تحقّق من المجال يدوياً.",
    "Factored cleanly.": "تم التعميل بنجاح.",
    "Already factored.": "العبارة معمّلة مسبقاً.",
    "Expanded expression.": "تم نشر العبارة.",
    "Simplified algebraically.": "تم التبسيط جبرياً.",
    "Combined over a common denominator.": "تم توحيد المقامات.",
    "Cancelled common factors.": "تم اختزال العوامل المشتركة.",
    "No common factor found.": "لم يُعثر على عامل مشترك للاختزال.",
    "Applied quadratic conjugate (a−b)(a+b) = a²−b².": "تم تطبيق المرافق التربيعي (a−b)(a+b) = a² − b².",
    "Rewrote tan(u) as sin(u)/cos(u).": "تم تحويل tan(u) إلى sin(u)/cos(u).",
    "Expanded trig angle formula.": "تم نشر الصيغة المثلثية.",
    "Applied 1 − cos(u) = 2sin²(u/2).": "تم تطبيق 1 − cos(u) = 2sin²(u/2).",
    "Applied 1 + cos(u) = 2cos²(u/2).": "تم تطبيق 1 + cos(u) = 2cos²(u/2).",
    "Applied sin²(u) = 1 − cos²(u).": "تم تطبيق sin²(u) = 1 − cos²(u).",
    "Applied cos²(u) = 1 − sin²(u).": "تم تطبيق cos²(u) = 1 − sin²(u).",
    "Applied trigsimp.": "تم تطبيق التبسيط المثلثي.",
    "Applied ln product/quotient/power rules.": "تم تطبيق خواص اللوغاريتم (الجداء/الخارج/الأس).",
    "Combined ln terms.": "تم تجميع حدود اللوغاريتم.",
    "Split e^(a+b) into products.": "تم تفكيك e^(a+b) إلى جداء.",
    "Combined exponents.": "تم تجميع الأسس.",
    "Unified powers/bases.": "تم توحيد القوى والأساسات.",
    "Replaced |u| / √(u²) with −u.": "تم تعويض |u| أو √(u²) بـ −u.",
    "Replaced |u| / √(u²) with +u.": "تم تعويض |u| أو √(u²) بـ +u.",
    "Applied full algebraic factoring.": "تم تطبيق التعميل الجبري الكامل.",
    "Already factored — nothing changed here. Try another scope or tool.": "العبارة معمّلة مسبقاً — جرّب نطاقاً أو أداة أخرى.",
    "Already cancelled — no common factor left! Tap Evaluate Limit Now.": "تم الاختزال بالكامل — لا يوجد عامل مشترك متبقٍ.",
    "Cancelled common polynomial factors between top and bottom!": "تم اختزال العوامل الحدودية المشتركة بين البسط والمقام.",
    "No common factor found to cancel yet — try Factor or Dominant Term first.": "لا يوجد عامل مشترك للاختزال بعد — جرّب التعميل أو الحد الأعلى أولاً.",
    "No square-root sum/difference found in this expression. Try another tool!": "لا يوجد مجموع أو فرق جذر تربيعي في هذه العبارة.",
    "No order-3/4 radical difference found here.": "لا يوجد فرق جذر من الرتبة 3 أو 4 هنا.",
    "Already expanded.": "العبارة منشورة مسبقاً.",
    "Combined terms over a common denominator.": "تم توحيد الحدود على مقام مشترك.",
    "Already a single fraction.": "العبارة كسر واحد مسبقاً.",
    "Simplified the expression algebraically.": "تم تبسيط العبارة جبرياً.",
    "Applied angle-addition / double-angle formula.": "تم تطبيق صيغة المجموع / ضعف الزاوية.",
    "Replaced sin²(u) with 1 − cos²(u).": "تم تعويض sin²(u) بـ 1 − cos²(u).",
    "Replaced cos²(u) with 1 − sin²(u).": "تم تعويض cos²(u) بـ 1 − sin²(u).",
    "Applied half-angle cosine identity.": "تم تطبيق متطابقة نصف الزاوية لجيب التمام.",
    "Applied trigonometric simplification.": "تم تطبيق تبسيط مثلثي.",
    "Applied log product/quotient/power rules.": "تم تطبيق خواص اللوغاريتم.",
    "Combined logarithmic terms.": "تم تجميع حدود اللوغاريتم.",
    "Split exponential sums into products.": "تم تفكيك الأسية إلى جداء.",
    "Combined exponents into single powers.": "تم تجميع الأسس في قوى موحدة.",
    "Split sum in numerator over denominator.": "تم فصل مجموع البسط على المقام.",
    "Rewrote powers / unified bases (e.g. 2²ⁿ = 4ⁿ).": "تم توحيد الأساسات والقوى (مثل 2²ⁿ = 4ⁿ).",
    "No polynomial/exponential sum found to factor by dominant term.": "لا يوجد مجموع حدودي أو أسي لإخراج الحد الأعلى.",
    "Already pulled out (or no polynomial/exponential sum found) — try Cancel or Evaluate.": "الحد الأعلى مخرج مسبقاً — جرّب الاختزال أو التقييم.",
    "No substitution option available for this variable.": "لا يوجد تغيير متغير مقترح لهذا المتغير.",
    "Try another option or tool.": "جرّب خياراً أو أداة أخرى.",
    "Tap any tool below to try a move — even wrong moves execute live so you can see why.": "اضغط أو اسحب أي جزء داخل العبارة لتجربة التحويل — حتى المحاولات الخاطئة تكشف سبب الخطأ مباشرة.",
    "Open Sandbox ready! Tap ANY term inside the limit to transform it, or use the atomic deck below.": "المختبر الحر جاهز! انقر أو اسحب أي حد لتحويله، أو استعمل الأدوات الجبرية بالأسفل.",
    "Growth comparison verified: exponential dominates power (→ +∞)!": "تم التحقق بالتزايد المقارن: الأسية تتغلب على القوة (→ +∞).",
    "Growth comparison verified (→ −∞)!": "تم التحقق بالتزايد المقارن (→ −∞).",
    "Growth comparison verified: logarithmic / damped exponential → 0!": "تم التحقق بالتزايد المقارن: اللوغاريتم أو الأسية المتضائلة → 0.",
    "Simplified compound fraction a/(b/c) = ac/b.": "تم تبسيط الكسر المركب a/(b/c) = ac/b.",
    "Applied sin(u) = 2 sin(u/2) cos(u/2).": "تم تطبيق sin(u) = 2sin(u/2)cos(u/2).",
    "Applied cos(u) = 1 − 2 sin²(u/2).": "تم تطبيق cos(u) = 1 − 2sin²(u/2).",
    "Rewrote power u^v using exp(v · ln(u)) (valid for u > 0).": "تم تحويل القوة u^v إلى exp(v·ln(u)) (بشرط u > 0).",
    "Enter both lower bound g(x) and upper bound h(x).": "أدخل كلاً من الحد الأدنى g(x) والحد الأعلى h(x).",
    "Oscillating bounds detected! Use the Squeeze Theorem sandbox g(x) ≤ f(x) ≤ h(x) to resolve it.": "رُصد تذبذب! استعمل تبويب التأطير g(x) ≤ f(x) ≤ h(x) لحسم النهاية.",
    "Bounded oscillation detected! Prove the limit using the Squeeze Theorem: g(x) ≤ f(x) ≤ h(x).": "رُصد تذبذب محدود! أثبت النهاية باستعمال مبرهنة التأطير: g(x) ≤ f(x) ≤ h(x).",
}

_AR_LABELS: dict[str, str] = {
    "Factor": "تعميل",
    "Expand": "نشر",
    "Simplify": "تبسيط",
    "Common Denom": "توحيد المقام",
    "Cancel": "اختزال",
    "Cancel Common Factor": "اختزال عامل مشترك",
    "Dominant Term": "الحد الأعلى",
    "Conjugate²": "مرافق²",
    "Expand Trig": "نشر مثلثي",
    "Trig Simplify": "تبسيط مثلثي",
    "Expand ln": "تفكيك ln",
    "Combine ln": "تجميع ln",
    "Split exp": "تفكيك exp",
    "Combine exp": "تجميع exp",
    "Rewrite Powers": "توحيد القوى",
    "Split Fraction": "فصل الكسر",
    "Evaluate": "تقييم",
    "Evaluate Limit": "تقييم النهاية",
    "Evaluate (One-Sided)": "تقييم جانبي (يمين/يسار)",
    "No Change": "دون تغيير",
    "Invert Compound Frac": "قلب كسر مركب",
    "Custom Factor": "عامل مخصص",
    "Custom t": "تغيير متغير مخصص",
    "Custom Limit": "نهاية مخصصة",
    "Initial Limit": "النهاية الأولية",
    "Croissance Comp. ✓": "التزايد المقارن ✓",
    # Oracle badges
    "≈ Exact ✓": "مطابق ✓",
    "lim ≈ ✓": "نفس النهاية ✓",
    "lim ≈ ?": "نفس النهاية ؟",
    "t-sub ✓": "تغيير متغير ✓",
    "± Sign Trap": "فخ إشارة ±",
    "⚠ Partial Lim": "تعويض جزئي خاطئ",
    "≠ Wrong": "غير مكافئ ≠",
}

_AR_PATTERNS: list[tuple[re.Pattern[str], Any]] = [
    (
        re.compile(r"^First check: form (.+?)\.(\s*Watch out for sign traps or tools that are not needed\.)?$"),
        lambda m: (
            "الفحص الأول: شكل غير محدد " if "Not an indeterminate" not in m.group(1) else "الفحص الأول: "
        ) + (
            "ليست شكلاً غير محدد (تعويض مباشر)." if "Not an indeterminate" in m.group(1) else f"{m.group(1)}."
        ) + (" انتبه لفخاخ الإشارة والأدوات غير الضرورية." if m.group(2) else ""),
    ),
    (
        re.compile(r"^Requires (\d+) tools in strict order \(each step unlocks the next\)\.$"),
        lambda m: "تتطلب أداتين بترتيب صارم (كل خطوة تفتح التالية)." if m.group(1) == "2" else f"تتطلب {m.group(1)} أدوات بترتيب صارم (كل خطوة تفتح التالية).",
    ),
    (
        re.compile(r"^Requires (\d+) independent tools \(numerator/denominator order is free\)\.$"),
        lambda m: "تتطلب أداتين مستقلتين (ترتيب البسط/المقام حر)." if m.group(1) == "2" else f"تتطلب {m.group(1)} أدوات مستقلة (ترتيب البسط/المقام حر).",
    ),
    (
        re.compile(r"^Multiply by (.+) \(correct sign\)$"),
        lambda m: f"الضرب في {m.group(1)} (إشارة صحيحة)",
    ),
    (
        re.compile(r"^Multiply by (.+) \(same sign — test trap!\)$"),
        lambda m: f"الضرب في {m.group(1)} (نفس الإشارة — اختبار فخ)",
    ),
    (
        re.compile(r"^Multiply by (.+) \(grouped\)$"),
        lambda m: f"الضرب في {m.group(1)} (مجمّع)",
    ),
    (
        re.compile(r"^Order-(\d+) conjugate for (.+)$"),
        lambda m: f"مرافق من الرتبة {m.group(1)} للعبارة {m.group(2)}",
    ),
    (
        re.compile(r"^Pull out (.+) \(dominant!\)$"),
        lambda m: f"إخراج {m.group(1)} (الحد الأعلى)",
    ),
    (
        re.compile(r"^Pull out (.+) \[test wrong factor\]$"),
        lambda m: f"إخراج {m.group(1)} [اختبار عامل خاطئ]",
    ),
    (
        re.compile(r"^Pull out (.+)$"),
        lambda m: f"إخراج {m.group(1)}",
    ),
    (
        re.compile(r"^(.+) • limit of a term$"),
        lambda m: f"{m.group(1)} • نهاية أحد الحدود",
    ),
    (
        re.compile(r"^(.+) • limit of numerator term$"),
        lambda m: f"{m.group(1)} • نهاية حد في البسط",
    ),
    (
        re.compile(r"^(.+) • linear pivot x$"),
        lambda m: f"{m.group(1)} • ارتكاز خطي x",
    ),
    (
        re.compile(r"^(.+) • linear pivot 2x$"),
        lambda m: f"{m.group(1)} • ارتكاز خطي 2x",
    ),
    (
        re.compile(r"^(.+) • constant pivot (\d+)$"),
        lambda m: f"{m.group(1)} • ارتكاز ثابت {m.group(2)}",
    ),
    (
        re.compile(r"^t = (.+)  ⇒  t → (.+)$"),
        lambda m: f"t = {m.group(1)}  ⇐  t → {m.group(2)}",
    ),
    (
        re.compile(r"^t = (.+)  ⇒  (.+)$"),
        lambda m: f"t = {m.group(1)}  ⇐  {m.group(2)}",
    ),
    (
        re.compile(r"^Resolved! Value is (.+)\.$"),
        lambda m: f"رُفع الشكل غير المحدد! القيمة هي {m.group(1)}.",
    ),
    (
        re.compile(r"^Shield shattered! Direct substitution works \(≈ (.+)\)\. Tap Evaluate!$"),
        lambda m: f"تم تحطيم الدرع! التعويض المباشر متاح (≈ {m.group(1)}). اضغط تقييم النهاية.",
    ),
    (
        re.compile(r"^Direct evaluation ready \(≈ (.+)\)\. Tap Evaluate to confirm!$"),
        lambda m: f"جاهزة للتقييم المباشر (≈ {m.group(1)}). اضغط تقييم للتأكيد.",
    ),
    (
        re.compile(r"^Direct evaluation ready \((.+)\)\.$"),
        lambda m: f"جاهزة للتقييم المباشر ({m.group(1)}).",
    ),
    (
        re.compile(r"^Opposite sign near target \(e\.g\. √\(x²\) = \|x\| = −x for x < 0\)\. At ([xnt])=([^:]+): ([^ ]+) vs ([^.]+)\.$"),
        lambda m: f"فخ إشارة بجوار النقطة (تذكّر: √(x²) = |x| = −x عندما x < 0). عند {m.group(1)}={m.group(2)}: {m.group(3)} مقابل {m.group(4)}.",
    ),
    (
        re.compile(r"^Opposite sign near target \(e\.g\. √\(x²\) = \|x\| = −x for x < 0\)\. (.+)\.$"),
        lambda m: f"فخ إشارة بجوار النقطة (تذكّر: √(x²) = |x| = −x عندما x < 0). {m.group(1)}.",
    ),
    (
        re.compile(r"^Local part shares the same limit, but substituting it inside an indeterminate form breaks the global limit! At ([xnt])=([^:]+): ([^ ]+) vs ([^.]+)\.$"),
        lambda m: f"تعويض جزئي غير مشروع! الجزء المحلي يملك نفس النهاية، لكن استبداله داخل شكل غير محدد يُفسد النهاية الكلية. عند {m.group(1)}={m.group(2)}: {m.group(3)} مقابل {m.group(4)}.",
    ),
    (
        re.compile(r"^Local part shares the same limit, but substituting it inside an indeterminate form breaks the global limit! (.+)\.$"),
        lambda m: f"تعويض جزئي غير مشروع! الجزء المحلي يملك نفس النهاية، لكن استبداله داخل شكل غير محدد يُفسد النهاية الكلية. {m.group(1)}.",
    ),
    (
        re.compile(r"^Not equivalent! Check sign at −∞ \(√\(x²\) = \|x\| = −x for x < 0\)\. Counterexample — At ([xnt])=([^:]+): ([^ ]+) vs ([^.]+)\.$"),
        lambda m: f"التحويل غير مكافئ! تحقّق من الإشارة عند −∞ (√(x²) = |x| = −x لأن x < 0). مثال مضاد — عند {m.group(1)}={m.group(2)}: {m.group(3)} مقابل {m.group(4)}.",
    ),
    (
        re.compile(r"^Not equivalent! Counterexample — At ([xnt])=([^:]+): ([^ ]+) vs ([^.]+)\.$"),
        lambda m: f"التحويل غير مكافئ! مثال مضاد — عند {m.group(1)}={m.group(2)}: {m.group(3)} مقابل {m.group(4)}.",
    ),
    (
        re.compile(r"^Not equivalent! Counterexample — (.+)\.$"),
        lambda m: f"التحويل غير مكافئ! مثال مضاد — {m.group(1)}.",
    ),
    (
        re.compile(r"^Could not evaluate directly \((.+)\)\. Try the Squeeze Theorem sandbox g\(x\) ≤ f\(x\) ≤ h\(x\)\.$"),
        lambda m: f"تعذّر التقييم المباشر ({m.group(1)}). جرّب تبويب التأطير g(x) ≤ f(x) ≤ h(x).",
    ),
    (
        re.compile(r"^At ([xnt])=([^:]+): ([^ ]+) vs (.+)$"),
        lambda m: f"عند {m.group(1)}={m.group(2)}: {m.group(3)} مقابل {m.group(4)}",
    ),
    (
        re.compile(r"^Cancelled (.+) from numerator and denominator!$"),
        lambda m: f"تم اختزال {m.group(1)} بين البسط والمقام.",
    ),
    (
        re.compile(r"^Clean factorization by (.+)! Check if it cancels with the other side\.$"),
        lambda m: f"تعميل سليم بـ {m.group(1)}! تحقّق من الاختزال مع الطرف الآخر.",
    ),
    (
        re.compile(r"^Correct Dominant Term move! Pulled out (.+) — repeat on the other side or tap Cancel\.$"),
        lambda m: f"خطوة حد أعلى سليمة! أُخرج {m.group(1)} — كررها أو اضغط اختزال.",
    ),
    (
        re.compile(r"^Valid algebra \(forced pull-out of (.+)\)\. Notice it leaves fractions inside — try another factor or Undo\.$"),
        lambda m: f"جبر صحيح (تعميل قسري بـ {m.group(1)}). لاحظ بقاء الكسور بالداخل.",
    ),
    (
        re.compile(r"^Pulled out dominant terms \((.+)\)! Now tap Cancel to simplify\.$"),
        lambda m: f"أُخرجت الحدود العليا ({m.group(1)})! اضغط اختزال الآن للتبسيط.",
    ),
    (
        re.compile(r"^Pulled out dominant term (.+)! Now tap Evaluate\.$"),
        lambda m: f"أُخرج الحد الأعلى {m.group(1)}! يمكنك التقييم الآن.",
    ),
    (
        re.compile(r"^Multiplied top & bottom by (.+) — square root cleared by \(a−b\)\(a\+b\) = a²−b²!$"),
        lambda m: f"ضُرب البسط والمقام في {m.group(1)} فأُزيل الجذر عبر (a−b)(a+b) = a² − b².",
    ),
    (
        re.compile(r"^TRAP TESTED! Multiplying by the SAME sign (.+) squares the root instead of clearing it\. Tap Undo and try the opposite sign!$"),
        lambda m: f"اختبار فخ! الضرب في نفس الإشارة {m.group(1)} يربّع الجذر ولا يزيله. تراجع وجرّب الإشارة المعاكسة.",
    ),
    (
        re.compile(r"^Applied order-(\d+) conjugate using u\^(\d+) − v\^(\d+)\.$"),
        lambda m: f"تم تطبيق مرافق الرتبة {m.group(1)} باستخدام u^{m.group(2)} − v^{m.group(3)}.",
    ),
    (
        re.compile(r"^Added and subtracted (.+) without changing value — now you can split or group!$"),
        lambda m: f"تمت إضافة وطرح {m.group(1)} دون تغيير القيمة — يمكنك الآن الفصل أو التجميع.",
    ),
    (
        re.compile(r"^Substituted (.+) and updated limit target to t → (.+)\.$"),
        lambda m: f"تم التعويض بـ {m.group(1)} وتحديث نقطة النهاية إلى t → {m.group(2)}.",
    ),
    (
        re.compile(r"^TRAP! u = (.+) tends to (.+), NOT 0 — use Squeeze instead!$"),
        lambda m: f"فخ منهجي! المتغير u = {m.group(1)} يؤول إلى {m.group(2)} وليس 0 — لا تطبق النهاية الاعتيادية هنا.",
    ),
    (
        re.compile(r"^Verified u → 0! Replaced with (.+)\.$"),
        lambda m: f"تم التحقق من u → 0! استُبدلت بالنهاية الاعتيادية {m.group(1)}.",
    ),
    (
        re.compile(r"^Exact Euclidean division by \((.+)\) succeeded \(remainder 0\)!$"),
        lambda m: f"نجحت القسمة الإقليدية على ({m.group(1)}) (الباقي 0).",
    ),
    (
        re.compile(r"^Remainder r = (.+) ≠ 0 — so (.+) is not a root of this expression!$"),
        lambda m: f"الباقي r = {m.group(1)} ≠ 0 — إذن {m.group(2)} ليس جذراً للعبارة.",
    ),
    (
        re.compile(r"^Recognized derivative number! f'\((.)\) = (.+) ⇒ f'\((.+)\) = (.+)\.$"),
        lambda m: f"تم التعرّف على العدد المشتق! f'({m.group(1)}) = {m.group(2)} ومنه f'({m.group(3)}) = {m.group(4)}.",
    ),
    (
        re.compile(r"^Squeeze Theorem verified! g ≤ f ≤ h and lim g = lim h = (.+) ⇒ lim f = (.+)\.$"),
        lambda m: f"تحققت مبرهنة التأطير! g ≤ f ≤ h وlim g = lim h = {m.group(1)}، إذن lim f = {m.group(2)}.",
    ),
    (
        re.compile(r"^Inequality g ≤ f ≤ h violated! (.+)$"),
        lambda m: f"اختلّت المتفاوتة g ≤ f ≤ h! {m.group(1)}",
    ),
    (
        re.compile(r"^Bounds valid near target, but lim g = (.+) ≠ lim h = (.+)\. Tighten the bounds!$"),
        lambda m: f"التأطير سليم لكن lim g = {m.group(1)} ≠ lim h = {m.group(2)}. ضيّق الحدين.",
    ),
    (
        re.compile(r"^Limit evaluated cleanly: (.+)!$"),
        lambda m: f"تم حساب النهاية: {m.group(1)}.",
    ),
    (
        re.compile(r"^Left limit = (.+) \| Right limit = (.+) \(limits differ!\)\.$"),
        lambda m: f"النهاية على اليسار = {m.group(1)} | على اليمين = {m.group(2)} (مختلفتان).",
    ),
    (
        re.compile(r"^One-sided limits differ: left = (.+), right = (.+)\.$"),
        lambda m: f"النهايتان الجانبيتان مختلفتان: يسار = {m.group(1)}، يمين = {m.group(2)}.",
    ),
    (
        re.compile(r"^Factored out (.+) cleanly!$"),
        lambda m: f"تم التعميل بـ {m.group(1)} بنجاح.",
    ),
    (
        re.compile(r"^Forced pull-out of (.+)\.$"),
        lambda m: f"تعميل قسري بـ {m.group(1)}.",
    ),
    (
        re.compile(r"^Replaced with (.+)\.$"),
        lambda m: f"تم الاستبدال بـ {m.group(1)}.",
    ),
    (
        re.compile(r"^Factor \(numerator\)$"),
        lambda _: "تعميل (البسط)",
    ),
    (
        re.compile(r"^Factor \(denominator\)$"),
        lambda _: "تعميل (المقام)",
    ),
    (
        re.compile(r"^Factor \(expression\)$"),
        lambda _: "تعميل (العبارة)",
    ),
    (
        re.compile(r"^Expand \((numerator|denominator|expression)\)$"),
        lambda m: f"نشر ({'البسط' if m.group(1)=='numerator' else ('المقام' if m.group(1)=='denominator' else 'العبارة')})",
    ),
    (
        re.compile(r"^Common Denom \((numerator|denominator|expression)\)$"),
        lambda m: f"توحيد المقام ({'البسط' if m.group(1)=='numerator' else ('المقام' if m.group(1)=='denominator' else 'العبارة')})",
    ),
    (
        re.compile(r"^Pull out (.+) \((numerator|denominator|expression)\)$"),
        lambda m: f"إخراج {m.group(1)} ({'البسط' if m.group(2)=='numerator' else ('المقام' if m.group(2)=='denominator' else 'العبارة')})",
    ),
    (
        re.compile(r"^Pivot (.+)$"),
        lambda m: f"ارتكاز {m.group(1)}",
    ),
    (
        re.compile(r"^Pull (.+)$"),
        lambda m: f"إخراج {m.group(1)}",
    ),
    (
        re.compile(r"^Verified limit = (.+) by growth comparison / standard forms\.$"),
        lambda m: f"تم التحقق من النهاية = {m.group(1)} بالتزايد المقارن / النهايات الاعتيادية.",
    ),
    (
        re.compile(r"^Applied order-(\d+) conjugate\.$"),
        lambda m: f"تم تطبيق مرافق الرتبة {m.group(1)}.",
    ),
]


def localize_text(text: str, lang: str = "ar") -> str:
    """Translate an engine text string into Arabic/French/English cleanly."""
    raw = str(text or "").strip()
    if not raw or lang == "en":
        return raw
    if lang == "fr":
        fr_map = {
            "One tool is enough to solve this limit.": "Un seul outil suffit pour résoudre cette limite.",
            "Whole Expression": "Expression entière",
            "Numerator (top)": "Numérateur",
            "Denominator (bottom)": "Dénominateur",
            "Full SymPy Factor (auto)": "Factorisation complète (auto)",
            "≈ Exact ✓": "Exact ✓",
            "lim ≈ ✓": "Même lim ✓",
            "t-sub ✓": "Subst. t ✓",
            "± Sign Trap": "Piège signe ±",
            "⚠ Partial Lim": "Lim. partielle",
            "≠ Wrong": "Non éq. ≠",
            "Boss Shield active: 0/0! Factor, Conjugate, or Cancel to shatter it.": "Bouclier actif : F.I. 0/0 ! Factorisez, conjuguez ou simplifiez.",
            "Boss Shield active: ∞/∞! Pull out dominant terms and cancel.": "Bouclier actif : F.I. ∞/∞ ! Factorisez le terme dominant et simplifiez.",
            "Boss Shield active: ∞ − ∞! Try Conjugate, Dominant Term, or ±Pivot.": "Bouclier actif : F.I. ∞ − ∞ ! Essayez le conjugué ou le terme dominant.",
            "Boss Shield active: 0 · ∞! Rewrite as a fraction or substitute t.": "Bouclier actif : F.I. 0 · ∞ ! Réécrivez en fraction ou substituez t.",
            "Shield cleared! Check denominator sign (0+ or 0−) with Evaluate.": "Forme levée ! Vérifiez le signe du dénominateur (0⁺ / 0⁻).",
            "Oscillating bounds detected! Use the Squeeze Theorem sandbox g(x) ≤ f(x) ≤ h(x) to resolve it.": "Oscillation détectée ! Utilisez le théorème des gendarmes g(x) ≤ f(x) ≤ h(x).",
            "Bounded oscillation detected! Prove the limit using the Squeeze Theorem: g(x) ≤ f(x) ≤ h(x).": "Oscillation bornée détectée ! Prouvez la limite par le théorème des gendarmes : g(x) ≤ f(x) ≤ h(x).",
        }
        if raw in fr_map:
            return fr_map[raw]
        fr_m = re.match(r"^First check: form (.+?)\.(\s*Watch out for sign traps or tools that are not needed\.)?$", raw)
        if fr_m:
            form_txt = "Pas une F.I. (substitution directe)" if "Not an indeterminate" in fr_m.group(1) else fr_m.group(1)
            warn = " Attention aux pièges de signe." if fr_m.group(2) else ""
            return f"Premier contrôle : {form_txt}.{warn}"
        fr_req = re.match(r"^Requires (\d+) (tools in strict order|independent tools)", raw)
        if fr_req:
            return f"Nécessite {fr_req.group(1)} outils ({'ordre strict' if 'strict' in fr_req.group(2) else 'ordre libre'})."
        return raw
    # Arabic
    if raw in _AR_EXACT:
        return _AR_EXACT[raw]
    if raw in _AR_LABELS:
        return _AR_LABELS[raw]
    for pat, repl in _AR_PATTERNS:
        m = pat.match(raw)
        if m:
            try:
                return str(repl(m))
            except Exception:
                return raw
    return raw


def localize_options(opts: dict[str, Any], lang: str = "ar") -> dict[str, Any]:
    if not opts or lang == "en":
        return opts
    out = dict(opts)
    for key in ("scopes", "factor_options", "conj2_options", "conjn_options", "pivot_options", "subst_options", "identity_options"):
        items = opts.get(key)
        if not isinstance(items, list):
            continue
        new_items = []
        for item in items:
            if isinstance(item, dict) and "label" in item:
                copy_it = dict(item)
                copy_it["label"] = localize_text(str(item["label"]), lang)
                new_items.append(copy_it)
            else:
                new_items.append(item)
        out[key] = new_items
    return out


def localize_shield(shield: dict[str, Any], lang: str = "ar") -> dict[str, Any]:
    if not shield or lang == "en":
        return shield
    out = dict(shield)
    if "form_summary" in out:
        out["form_summary"] = localize_text(str(out["form_summary"]), lang)
    lbl = str(out.get("label") or "")
    if lang == "ar":
        if lbl == "Active":
            out["label"] = "نشط"
        elif lbl == "Ready ✓":
            out["label"] = "جاهز ✓"
        elif lbl == "Squeeze":
            out["label"] = "تأطير"
        elif lbl.startswith("Ready ✓ (") and lbl.endswith(")"):
            out["label"] = f"جاهز ✓ {lbl[len('Ready ✓ '):]}"
    elif lang == "fr":
        if lbl == "Active":
            out["label"] = "Actif"
        elif lbl == "Ready ✓":
            out["label"] = "Prêt ✓"
        elif lbl == "Squeeze":
            out["label"] = "Gendarmes"
        elif lbl.startswith("Ready ✓ (") and lbl.endswith(")"):
            out["label"] = f"Prêt ✓ {lbl[len('Ready ✓ '):]}"
    return out


def localize_oracle(oracle: dict[str, Any], lang: str = "ar") -> dict[str, Any]:
    if not oracle or lang == "en":
        return oracle
    out = dict(oracle)
    if "badge" in out:
        out["badge"] = localize_text(str(out["badge"]), lang)
    if "note" in out:
        out["note"] = localize_text(str(out["note"]), lang)
    if "counterexample" in out and out["counterexample"]:
        out["counterexample"] = localize_text(str(out["counterexample"]), lang)
    return out
