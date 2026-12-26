#!/usr/bin/env python3
"""Euler Forge persistent SymPy CAS sidecar worker.

Modes:
  --stdio                Persistent NDJSON stdio RPC (Tauri v2 production sidecar)
  --http --port 18421    Local HTTP JSON RPC server (Vite dev & Playwright E2E)
"""

from __future__ import annotations

import argparse
import json
import random
import sys
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

# Ensure bundled engine package is importable whether frozen (PyInstaller) or run from source
_BASE_DIR = Path(__file__).resolve().parent
if str(_BASE_DIR) not in sys.path:
    sys.path.insert(0, str(_BASE_DIR))

import sympy as sp  # noqa: E402

from engine.ast_cas import (  # noqa: E402
    ast_to_sympy,
    classify_indeterminate_form,
    compute_microscope_data,
    probe_node_values,
    sympy_to_ast,
    transform_ast_local,
    verify_squeeze_bounds,
    verify_step_oracle,
)
from engine.i18n_cas import (  # noqa: E402
    localize_options,
    localize_oracle,
    localize_shield,
    localize_text,
)
from engine.models import Difficulty, Technique  # noqa: E402
from engine.sandbox import (  # noqa: E402
    _eval_clean,
    _real_limit,
    _safe_eval_srepr,
    _sympy_point,
    _sympy_to_latex,
    apply_sandbox_action,
    create_custom_sandbox_session,
    create_sandbox_session,
    get_sandbox_options,
    make_state_dict,
    parse_user_expr,
)
from engine.selector import generate_exercise  # noqa: E402
from engine.strategy import build_strategy_plan  # noqa: E402

SANDBOX_TECHNIQUES = [
    "poly_factor",
    "sqrt_conjugate",
    "trig",
    "nth_root",
    "ln_limits",
    "exp_limits",
    "add_sub_zero",
    "hybrid",
    "seq_limits",
]


def _dir_to_side(direction: str) -> str:
    d = (direction or "BOTH").upper()
    if d == "PLUS":
        return "right"
    if d == "MINUS":
        return "left"
    return "both"


def _side_to_dir(side: str) -> str:
    s = (side or "both").lower()
    if s in ("right", "plus", "+"):
        return "PLUS"
    if s in ("left", "minus", "-"):
        return "MINUS"
    return "BOTH"


def _target_ast_from_state(pt_kind: str, pt_sym: str) -> dict[str, Any]:
    if pt_kind == "+oo":
        return {"type": "Sym", "id": "lim_t", "name": "+oo", "originIds": []}
    if pt_kind == "-oo":
        return {"type": "Sym", "id": "lim_t", "name": "-oo", "originIds": []}
    try:
        ev = sp.sympify(str(pt_sym).replace("π", "pi"))
        ast_node = sympy_to_ast(ev, id_prefix="lt")
        ast_node["id"] = "lim_t"
        return ast_node
    except Exception:
        return {"type": "Num", "id": "lim_t", "value": str(pt_sym), "originIds": []}


def _target_str_from_state(pt_kind: str, pt_sym: str) -> str:
    if pt_kind == "+oo":
        return "+oo"
    if pt_kind == "-oo":
        return "-oo"
    return str(pt_sym)


def _limit_ast_state_from_sandbox(state: dict[str, Any]) -> dict[str, Any]:
    var_name = str(state.get("var_name") or "x")
    pt_kind = str(state.get("point_kind") or "finite")
    pt_sym = str(state.get("point_sympy") or "0")
    side = str(state.get("side") or "both")
    expr = _safe_eval_srepr(str(state.get("expr_srepr") or ""))
    body_ast = sympy_to_ast(expr, id_prefix="k")
    return {
        "variable": var_name,
        "target": _target_ast_from_state(pt_kind, pt_sym),
        "dir": _side_to_dir(side),
        "body": body_ast,
        "domainGuards": [],
    }


def _sandbox_state_from_ast(ast_node: dict[str, Any], var_name: str, target_str: str, direction: str) -> dict[str, Any]:
    expr = ast_to_sympy(ast_node, use_real_root=False)
    t_clean = (target_str or "0").replace("−", "-").replace("π", "pi").replace("∞", "oo").strip()
    t_low = t_clean.lower()
    if t_low in ("+oo", "oo", "inf", "+inf"):
        pt_kind, pt_sym, side = "+oo", "+oo", "+oo"
    elif t_low in ("-oo", "-inf"):
        pt_kind, pt_sym, side = "-oo", "-oo", "-oo"
    else:
        pt_kind, pt_sym = "finite", t_clean
        side = _dir_to_side(direction)
    return make_state_dict(expr, var_name=var_name, point_kind=pt_kind, point_sympy=pt_sym, side=side)


def _format_limit_tex(val: sp.Expr) -> str:
    if val == sp.oo:
        return r"+\infty"
    if val == -sp.oo:
        return r"-\infty"
    if val == sp.zoo:
        return r"\infty"
    return _sympy_to_latex(val)


def _format_limit_plain(val: sp.Expr) -> str:
    if val == sp.oo:
        return "+∞"
    if val == -sp.oo:
        return "−∞"
    if val == sp.zoo:
        return "∞"
    return str(val).replace("oo", "∞")


def _extract_meta_for_seed(seed: str, fallback_tech: str, fallback_diff: int, lang: str = "ar") -> dict[str, Any]:
    meta: dict[str, Any] = {
        "seed": seed,
        "technique": fallback_tech,
        "difficulty": fallback_diff,
        "sub_pattern": "",
        "expected_tools": [],
        "strategy_hints": [],
        "trap_alert": "",
    }
    if seed and seed != "CUSTOM":
        try:
            ex = generate_exercise(seed=seed)
            strat = ex.strategy or build_strategy_plan(ex)
            meta["sub_pattern"] = str(ex.sub_pattern or "")
            meta["expected_tools"] = list(strat.get("canonical_order") or [])
            raw_hints = strat.get("strategy_hints") or []
            clean_hints: list[str] = []
            for h in raw_hints:
                if isinstance(h, dict):
                    txt = str(h.get(lang) or h.get("ar") or h.get("en") or h.get("fr") or "")
                else:
                    txt = str(h)
                if txt:
                    clean_hints.append(localize_text(txt, lang))
            meta["strategy_hints"] = clean_hints
            raw_trap = strat.get("trap_alert") or strat.get("trap_note") or ""
            if isinstance(raw_trap, dict):
                trap_txt = str(raw_trap.get(lang) or raw_trap.get("ar") or raw_trap.get("en") or raw_trap.get("fr") or "")
            else:
                trap_txt = str(raw_trap)
            meta["trap_alert"] = localize_text(trap_txt, lang) if trap_txt else ""
        except Exception:
            pass
    return meta


def _sign_of_limit_val(val: sp.Expr) -> str:
    if val == sp.oo:
        return "+"
    if val == -sp.oo:
        return "-"
    try:
        fv = float(sp.N(val))
        if abs(fv) < 1e-10:
            return "0"
        return "+" if fv > 0 else "-"
    except Exception:
        return "?"


def _eval_den_side_sign(den_expr: sp.Expr, var: sp.Symbol, pt: sp.Expr, side_dir: str) -> str:
    """Determine whether denominator approaches 0+, 0-, nonzero, or undef from side_dir ('+' or '-')."""
    try:
        lv = _real_limit(den_expr, var, pt, side_dir)
        if isinstance(lv, sp.AccumBounds):
            return "osc"
        if lv != 0 and not (hasattr(lv, "equals") and lv.equals(0)):
            return "nonzero"
        sign_dir = 1.0 if side_dir == "+" else -1.0
        pt_f = float(sp.N(pt))
        signs: list[int] = []
        saw_complex = False
        for eps in (1e-2, 1e-4, 1e-6, 1e-8):
            xv = pt_f + sign_dir * eps
            try:
                val = complex(sp.N(den_expr.subs(var, xv)))
                if abs(val.imag) > 1e-7:
                    saw_complex = True
                    continue
                if val.real > 0:
                    signs.append(1)
                elif val.real < 0:
                    signs.append(-1)
                else:
                    signs.append(0)
            except Exception:
                continue
        if not signs:
            return "undef" if saw_complex else "?"
        # Prefer closest shrinking samples to avoid crossing a nearby root (e.g. 1/(x - 1e-5))
        tail = signs[-2:] if len(signs) >= 2 else signs
        if all(s > 0 for s in tail):
            return "0+"
        if all(s < 0 for s in tail):
            return "0-"
        if all(s == 0 for s in tail):
            return "0"
        return "osc" if (1 in tail and -1 in tail) else ("0+" if tail[-1] > 0 else "0-")
    except Exception:
        return "?"


def _compute_sign_study(ast_node: dict[str, Any], var_name: str, target_str: str, direction: str) -> dict[str, Any]:
    """Extract numerator sign, denominator one-sided signs (0+/0-), and SymPy ground truth for k/0±."""
    var = sp.Symbol("n", integer=True, positive=True) if var_name == "n" else (
        sp.Symbol("t", real=True) if var_name == "t" else sp.Symbol("x", real=True)
    )
    t_clean = (target_str or "0").replace("−", "-").replace("π", "pi").replace("∞", "oo").strip()
    t_low = t_clean.lower()
    if t_low in ("+oo", "oo", "inf", "+inf"):
        pt_kind, pt_sym, side = "+oo", "+oo", "+oo"
    elif t_low in ("-oo", "-inf"):
        pt_kind, pt_sym, side = "-oo", "-oo", "-oo"
    else:
        pt_kind, pt_sym = "finite", t_clean
        side = _dir_to_side(direction)
    pt, d = _sympy_point(pt_kind, pt_sym, side)

    # Unwrap outer Neg / Group while preserving sign on numerator
    neg_count = 0
    core_ast = ast_node
    while core_ast.get("type") in ("Group", "Neg"):
        if core_ast.get("type") == "Neg":
            neg_count += 1
        core_ast = core_ast["inner"] if core_ast.get("type") == "Group" else core_ast["child"]

    expr = _eval_clean(ast_to_sympy(ast_node, use_real_root=False))
    if core_ast.get("type") == "Frac":
        num_e = _eval_clean(ast_to_sympy(core_ast["num"], use_real_root=False))
        if neg_count % 2 == 1:
            num_e = -num_e
        den_e = _eval_clean(ast_to_sympy(core_ast["den"], use_real_root=False))
    else:
        num_e, den_e = sp.fraction(sp.together(expr))

    d_eff = "-" if d == "-" else "+"
    lim_num = _real_limit(num_e, var, pt, d_eff)
    num_sign = _sign_of_limit_val(lim_num)
    den_sign_left = _eval_den_side_sign(den_e, var, pt, "-") if pt.is_finite else "nonzero"
    den_sign_right = _eval_den_side_sign(den_e, var, pt, "+") if pt.is_finite else "nonzero"

    lim_left = _real_limit(expr, var, pt, "-") if pt.is_finite and den_sign_left != "undef" else (sp.nan if pt.is_finite else _real_limit(expr, var, pt, d_eff))
    lim_right = _real_limit(expr, var, pt, "+") if pt.is_finite and den_sign_right != "undef" else (sp.nan if pt.is_finite else lim_left)

    def _lim_key(v: sp.Expr) -> str:
        if v == sp.oo:
            return "+oo"
        if v == -sp.oo:
            return "-oo"
        if v == sp.nan:
            return "undef"
        return _format_limit_plain(v)

    if direction == "MINUS":
        expected_final = _lim_key(lim_left)
        expected_den = den_sign_left
    elif direction == "PLUS":
        expected_final = _lim_key(lim_right)
        expected_den = den_sign_right
    else:
        if den_sign_left == "undef" and den_sign_right in ("0+", "0-"):
            expected_final = _lim_key(lim_right)
            expected_den = den_sign_right
        elif den_sign_right == "undef" and den_sign_left in ("0+", "0-"):
            expected_final = _lim_key(lim_left)
            expected_den = den_sign_left
        elif lim_left == lim_right:
            expected_final = _lim_key(lim_right)
            expected_den = den_sign_right
        else:
            expected_final = "split"
            expected_den = "split"

    return {
        "var_name": var_name,
        "target_str": t_clean,
        "direction": direction,
        "num_latex": _sympy_to_latex(num_e),
        "den_latex": _sympy_to_latex(den_e),
        "lim_num_plain": _format_limit_plain(lim_num),
        "num_sign": num_sign,
        "den_sign_left": den_sign_left,
        "den_sign_right": den_sign_right,
        "lim_left_plain": "غير معرّف" if lim_left == sp.nan else _format_limit_plain(lim_left),
        "lim_right_plain": "غير معرّف" if lim_right == sp.nan else _format_limit_plain(lim_right),
        "lim_left_latex": r"\text{undef}" if lim_left == sp.nan else _format_limit_tex(lim_left),
        "lim_right_latex": r"\text{undef}" if lim_right == sp.nan else _format_limit_tex(lim_right),
        "expected_den": expected_den,
        "expected_final": expected_final,
    }


def _audit_proof_rigor(
    steps: list[dict[str, Any]],
    curr_ast: dict[str, Any],
    var_name: str,
    target_str: str,
    direction: str,
    initial_indet_code: str,
    sign_study_passed: bool,
    squeeze_passed: bool,
    lang: str = "ar",
) -> dict[str, Any]:
    """Audit active derivation path against Moroccan 2BAC National Exam zero-deduction rigor."""
    shield = classify_indeterminate_form(curr_ast, var_name, target_str, direction)
    shield_code = shield.get("code", "")
    is_indet = bool(shield.get("is_indeterminate", False))

    all_guards: list[str] = []
    trap_steps = 0
    used_cancel = False
    used_abs_neg_ok = True
    justifications_ar: list[str] = []
    t_low = (target_str or "0").replace("−", "-").strip().lower()

    for s in steps:
        for g in (s.get("guards") or []):
            if str(g) not in all_guards:
                all_guards.append(str(g))
        lbl = str(s.get("label") or "").lower()
        if "cancel" in lbl or "اختزال" in lbl or "pair cancel" in lbl:
            used_cancel = True
        or_st = (s.get("oracle") or {}).get("status", "")
        if or_st in ("SIGN_TRAP", "WRONG_MOVE", "ILLEGAL_PARTIAL_LIMIT"):
            trap_steps += 1
        raw_lbl = str(s.get("label") or "")
        if t_low in ("-oo", "-∞") and ("|u| → +u" in raw_lbl or "→ +x" in raw_lbl or "SIGN_TRAP" == or_st):
            used_abs_neg_ok = False

    # Check 1: Indeterminate form actually lifted (or resolved via Squeeze Theorem)
    indet_lifted = (not is_indet) or squeeze_passed
    # Check 2: Zero unresolved trap steps on the active path
    oracle_clean = trap_steps == 0
    # Check 3: Denominator sign study completed when k/0±
    needs_sign = (shield_code == "NEED_SIGN") and (not squeeze_passed)
    sign_ok = (not needs_sign) or sign_study_passed
    # Check 3b: Squeeze Theorem required when bounded oscillation is present (e.g. sin(x)/x at +oo, x*sin(1/x) at 0)
    needs_squeeze = (shield_code == "NEED_SQUEEZE") and (not squeeze_passed)
    squeeze_ok = not needs_squeeze
    # Check 4: Domain guard justification recorded when cancellation happened
    guard_ok = (not used_cancel) or (len(all_guards) > 0)
    # Check 5: No false |x|=+x at -oo
    root_sign_ok = used_abs_neg_ok

    def _msg(ar: str, en: str, fr: str) -> str:
        return ar if lang == "ar" else (fr if lang == "fr" else en)

    checks = [
        {
            "id": "indet_lifted",
            "passed": indet_lifted,
            "required": True,
            "title": _msg("رفع الشكل غير المحدد", "Indeterminate Form Lifted", "Forme indéterminée levée"),
            "detail": _msg(
                "تم رفع الشكل غير المحدد." if indet_lifted else f"لا يزال الشكل غير المحدد ({shield.get('label', '')}) قائماً! عمّل أو اضرب في المرافق أو اختزل أولاً.",
                "Form resolved." if indet_lifted else f"Still indeterminate ({shield.get('label', '')})! Transform the expression before evaluating.",
                "Forme levée." if indet_lifted else f"Encore indéterminée ({shield.get('label', '')}).",
            ),
        },
        {
            "id": "oracle_clean",
            "passed": oracle_clean,
            "required": True,
            "title": _msg("سلامة كل خطوات المسار", "All Path Steps Valid", "Étapes valides"),
            "detail": _msg(
                "جميع الخطوات سليمة ومكافئة." if oracle_clean else f"يوجد {trap_steps} تحوّل خاطئ/فخ على المسار الحالي — تراجع عنه أو صحّحه.",
                "Zero invalid moves on active path." if oracle_clean else f"{trap_steps} invalid/trap move(s) remain on the active path.",
                "Aucune erreur sur le chemin." if oracle_clean else f"{trap_steps} étape(s) erronée(s).",
            ),
        },
        {
            "id": "sign_study",
            "passed": sign_ok,
            "required": needs_sign,
            "title": _msg("دراسة إشارة المقام (0⁺ / 0⁻)", "Denominator Sign Study", "Étude du signe 0±"),
            "detail": _msg(
                "تمت دراسة الإشارة." if sign_ok else "الحالة k/0± تتطلب دراسة إشارة المقام (يمين/يسار) قبل إعطاء ∞.",
                "Sign study verified." if sign_ok else "Case k/0± requires verifying denominator sign (0+/0−).",
                "Signe vérifié." if sign_ok else "Étude de signe requise pour k/0±.",
            ),
        },
        {
            "id": "squeeze_proof",
            "passed": squeeze_ok,
            "required": needs_squeeze,
            "title": _msg("مبرهنة التأطير (g ≤ f ≤ h)", "Squeeze Theorem Proof", "Théorème des gendarmes"),
            "detail": _msg(
                "تم التحقق بالتأطير." if squeeze_ok else "وجود تذبذب محدود (مثل sin(x)/x عند ∞ أو x·sin(1/x) عند 0) يتطلب إثبات النهاية بمبرهنة التأطير!",
                "Squeeze proof satisfied." if squeeze_ok else "Bounded oscillation requires proving the limit in the Squeeze tab: g(x) ≤ f(x) ≤ h(x).",
                "Preuve par encadrement validée." if squeeze_ok else "Oscillation bornée : utilisez le théorème des gendarmes g(x) ≤ f(x) ≤ h(x).",
            ),
        },
        {
            "id": "domain_guard",
            "passed": guard_ok,
            "required": False,
            "title": _msg("شرط التعريف عند الاختزال", "Cancellation Guard (x ≠ x₀)", "Condition de simplification"),
            "detail": _msg(
                f"شروط مسجّلة: {', '.join(all_guards)}" if all_guards else ("لا يوجد اختزال يتطلب شرطاً." if not used_cancel else "ملاحظة منهجية: اذكر شرط عدم انعدام العامل المختزل."),
                f"Recorded guards: {', '.join(all_guards)}" if all_guards else "State non-zero factor condition when cancelling.",
                f"Conditions : {', '.join(all_guards)}" if all_guards else "Précisez la condition non nulle.",
            ),
        },
    ]
    if t_low in ("-oo", "-∞"):
        checks.append({
            "id": "minus_inf_root",
            "passed": root_sign_ok,
            "required": False,
            "title": _msg("إشارة الجذر عند −∞", "Root Sign at −∞", "Signe en −∞"),
            "detail": _msg(
                "سليم: مراعاة √(x²) = |x| = −x." if root_sign_ok else "خطأ: عند −∞ يجب كتابة |x| = −x لأن x < 0.",
                "Valid sign handling at −∞." if root_sign_ok else "Trap: use |x| = −x for x < 0.",
                "Signe correct en −∞." if root_sign_ok else "Piège : |x| = −x en −∞.",
            ),
        })

    justifications_ar: list[str] = []
    justifications: list[str] = []
    if all_guards:
        justifications_ar.append(f"شرط التعريف عند الاختزال: {', '.join(all_guards)}")
        justifications.append(_msg(
            f"شرط التعريف عند الاختزال: {', '.join(all_guards)}",
            f"Domain guard for cancellation: {', '.join(all_guards)}",
            f"Condition de simplification : {', '.join(all_guards)}",
        ))
    if initial_indet_code and initial_indet_code not in ("READY", "ACTIVE", "NEED_SIGN"):
        justifications_ar.append(f"شكل غير محدد أولي ({initial_indet_code}) تم رفعه جبرياً")
        justifications.append(_msg(
            f"شكل غير محدد أولي ({initial_indet_code}) تم رفعه جبرياً",
            f"Initial indeterminate form ({initial_indet_code}) lifted algebraically",
            f"Forme indéterminée initiale ({initial_indet_code}) levée algébriquement",
        ))
    if t_low in ("-oo", "-∞") and root_sign_ok:
        justifications_ar.append("بجوار −∞ لدينا x < 0 ومنه √(x²) = |x| = −x")
        justifications.append(_msg(
            "بجوار −∞ لدينا x < 0 ومنه √(x²) = |x| = −x",
            "Near −∞, x < 0 so √(x²) = |x| = −x",
            "Au voisinage de −∞, x < 0 donc √(x²) = |x| = −x",
        ))
    if sign_study_passed:
        justifications_ar.append("تمت دراسة إشارة المقام (0⁺ / 0⁻) للوصول إلى النهاية ∞")
        justifications.append(_msg(
            "تمت دراسة إشارة المقام (0⁺ / 0⁻) للوصول إلى النهاية ∞",
            "Denominator sign study (0⁺ / 0⁻) completed for ∞",
            "Étude du signe du dénominateur (0⁺ / 0⁻) effectuée pour ∞",
        ))
    if squeeze_passed:
        justifications_ar.append("تم إثبات النهاية بمبرهنة التأطير g(x) ≤ f(x) ≤ h(x)")
        justifications.append(_msg(
            "تم إثبات النهاية بمبرهنة التأطير g(x) ≤ f(x) ≤ h(x)",
            "Limit proved via Squeeze Theorem g(x) ≤ f(x) ≤ h(x)",
            "Limite établie par le théorème des gendarmes g(x) ≤ f(x) ≤ h(x)",
        ))

    score_20 = 20
    if not indet_lifted:
        score_20 -= 10
    if not oracle_clean:
        score_20 -= min(8, 4 * trap_steps)
    if not sign_ok:
        score_20 -= 4
    if not squeeze_ok:
        score_20 -= 6
    if not guard_ok:
        score_20 -= 2
    if not root_sign_ok:
        score_20 -= 4
    score_20 = max(0, score_20)

    can_shatter_strict = all(c["passed"] for c in checks if c["required"])
    return {
        "can_shatter_strict": can_shatter_strict,
        "needs_sign_study": needs_sign and (not sign_study_passed),
        "needs_squeeze": needs_squeeze,
        "score_20": score_20,
        "checks": checks,
        "guards": all_guards,
        "justifications": justifications,
        "justifications_ar": justifications_ar,
        "shield": localize_shield(shield, lang),
    }


def dispatch_rpc(method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    p = params or {}
    lang = str(p.get("lang") or "ar").lower()
    if lang not in ("ar", "en", "fr"):
        lang = "ar"

    if method == "ping":
        return {"ok": True, "engine": "euler-cas", "sympy": sp.__version__}

    if method == "create_session":
        tech = str(p.get("technique") or "poly_factor")
        diff = int(p.get("difficulty") or 1)
        explicit_seed = p.get("seed")
        if tech == "all" and not explicit_seed:
            tech = random.choice(SANDBOX_TECHNIQUES)
        sess = create_sandbox_session(technique=tech, difficulty=diff, explicit_seed=explicit_seed)
        st = sess["state"]
        ast_state = _limit_ast_state_from_sandbox(st)
        t_str = _target_str_from_state(st["point_kind"], st["point_sympy"])
        shield = localize_shield(classify_indeterminate_form(ast_state["body"], ast_state["variable"], t_str, ast_state["dir"]), lang)
        options = localize_options(get_sandbox_options(st), lang)
        meta = _extract_meta_for_seed(sess["seed"], sess["technique"], int(sess["difficulty"]), lang=lang)
        return {"ok": True, "astState": ast_state, "shield": shield, "options": options, "meta": meta}

    if method == "create_custom_session":
        expr_raw = str(p.get("expr_raw") or "")
        var_name = str(p.get("var_name") or "x")
        point_raw = str(p.get("point_raw") or "0")
        side = str(p.get("side") or "both")
        sess = create_custom_sandbox_session(expr_raw=expr_raw, point_raw=point_raw, side_raw=side, var_name=var_name)
        st = sess["state"]
        ast_state = _limit_ast_state_from_sandbox(st)
        t_str = _target_str_from_state(st["point_kind"], st["point_sympy"])
        shield = localize_shield(classify_indeterminate_form(ast_state["body"], ast_state["variable"], t_str, ast_state["dir"]), lang)
        options = localize_options(get_sandbox_options(st), lang)
        return {
            "ok": True,
            "astState": ast_state,
            "shield": shield,
            "options": options,
            "meta": {
                "seed": "CUSTOM",
                "technique": "custom",
                "difficulty": 0,
                "sub_pattern": "custom",
                "expected_tools": [],
                "strategy_hints": [],
                "trap_alert": "",
            },
        }

    if method == "get_options":
        st = _sandbox_state_from_ast(
            p["ast"],
            str(p.get("var_name") or "x"),
            str(p.get("target_str") or "0"),
            str(p.get("direction") or "BOTH"),
        )
        return {"ok": True, "options": localize_options(get_sandbox_options(st), lang)}

    if method == "verify_oracle":
        res = verify_step_oracle(
            p["ast_a"],
            p["ast_b"],
            str(p.get("var_name") or "x"),
            str(p.get("target_str") or "0"),
            str(p.get("direction") or "BOTH"),
            sub_a_ast=p.get("sub_a"),
            sub_b_ast=p.get("sub_b"),
            is_coord_sub=bool(p.get("is_coord_sub", False)),
        )
        return {"ok": True, "oracle": localize_oracle(res, lang)}

    if method == "classify_shield":
        res = classify_indeterminate_form(
            p["ast"],
            str(p.get("var_name") or "x"),
            str(p.get("target_str") or "0"),
            str(p.get("direction") or "BOTH"),
        )
        return {"ok": True, "shield": localize_shield(res, lang)}

    if method == "transform_local":
        res = transform_ast_local(
            full_ast=p["full_ast"],
            sub_ast=p["sub_ast"],
            rule=str(p["rule"]),
            var_name=str(p.get("var_name") or "x"),
            target_str=str(p.get("target_str") or "0"),
            direction=str(p.get("direction") or "BOTH"),
            arg_raw=str(p.get("arg_raw") or ""),
        )
        res["label"] = localize_text(str(res.get("label") or ""), lang)
        res["note"] = localize_text(str(res.get("note") or ""), lang)
        return {"ok": True, "result": res}

    if method == "apply_global_action":
        orig_ast = p["ast"]
        var_name = str(p.get("var_name") or "x")
        target_str = str(p.get("target_str") or "0")
        direction = str(p.get("direction") or "BOTH")
        action = str(p.get("action") or "")
        scope = str(p.get("scope") or "whole")
        option_id = str(p.get("option_id") or "")
        payload = p.get("payload") or {}

        st = _sandbox_state_from_ast(orig_ast, var_name, target_str, direction)
        new_st = apply_sandbox_action(st, action=action, scope=scope, option_id=option_id, option_payload=payload)
        new_ast_state = _limit_ast_state_from_sandbox(new_st)
        new_t_str = _target_str_from_state(new_st["point_kind"], new_st["point_sympy"])
        is_coord_sub = action in ("subst", "custom_subst") and new_ast_state["variable"] != var_name
        shield = localize_shield(
            classify_indeterminate_form(new_ast_state["body"], new_ast_state["variable"], new_t_str, new_ast_state["dir"]),
            lang,
        )
        oracle = localize_oracle(
            verify_step_oracle(
                orig_ast,
                new_ast_state["body"],
                new_ast_state["variable"],
                new_t_str,
                new_ast_state["dir"],
                is_coord_sub=is_coord_sub,
            ),
            lang,
        )
        options = localize_options(get_sandbox_options(new_st), lang)
        return {
            "ok": True,
            "astState": new_ast_state,
            "shield": shield,
            "oracle": oracle,
            "options": options,
            "label": localize_text(str(new_st.get("action_label") or action), lang),
            "note": localize_text(str(new_st.get("note") or ""), lang),
            "note_kind": str(new_st.get("note_kind") or "info"),
            "is_coord_sub": is_coord_sub,
        }

    if method == "sign_study_info":
        info = _compute_sign_study(
            p["ast"],
            str(p.get("var_name") or "x"),
            str(p.get("target_str") or "0"),
            str(p.get("direction") or "BOTH"),
        )
        return {"ok": True, "signStudy": info}

    if method == "verify_sign_study":
        info = _compute_sign_study(
            p["ast"],
            str(p.get("var_name") or "x"),
            str(p.get("target_str") or "0"),
            str(p.get("direction") or "BOTH"),
        )
        chosen_den = str(p.get("chosen_den") or "")
        chosen_final = str(p.get("chosen_final") or "")
        den_ok = chosen_den == info["expected_den"]
        final_ok = chosen_final == info["expected_final"]
        passed = bool(den_ok and final_ok)
        if passed:
            if lang == "ar":
                note = f"إشارة المقام صحيحة والنتيجة مؤكدة: يسار {info['lim_left_plain']}، يمين {info['lim_right_plain']}."
            elif lang == "fr":
                note = f"Signe du dénominateur vérifié ! Gauche = {info['lim_left_plain']}, Droite = {info['lim_right_plain']}."
            else:
                note = f"Sign study verified! Left = {info['lim_left_plain']}, Right = {info['lim_right_plain']}."
            guard = f"sign({info['den_latex']}): L={info['den_sign_left']}, R={info['den_sign_right']}"
        elif not den_ok:
            if lang == "ar":
                note = f"خطأ في إشارة المقام! عند الاقتراب من {info['target_str']} إشارة المقام الفعلية هي: يسار {info['den_sign_left']} ويمين {info['den_sign_right']}."
            elif lang == "fr":
                note = f"Signe incorrect ! Près de {info['target_str']} : gauche = {info['den_sign_left']}, droite = {info['den_sign_right']}."
            else:
                note = f"Wrong denominator sign! Actual signs near {info['target_str']}: left={info['den_sign_left']}, right={info['den_sign_right']}."
            guard = ""
        else:
            if lang == "ar":
                note = f"إشارة المقام صحيحة لكن النهاية غير مطابقة! تحقّق من قسمة إشارة البسط ({info['num_sign']}) على إشارة المقام."
            elif lang == "fr":
                note = f"Signe du dénominateur correct, vérifiez le rapport avec le signe du numérateur ({info['num_sign']})."
            else:
                note = f"Denominator sign is right, check numerator sign ({info['num_sign']}) divided by denominator sign!"
            guard = ""
        return {
            "ok": True,
            "passed": passed,
            "den_ok": den_ok,
            "final_ok": final_ok,
            "signStudy": info,
            "note": note,
            "guard": guard,
        }

    if method == "audit_proof":
        audit = _audit_proof_rigor(
            steps=list(p.get("steps") or []),
            curr_ast=p["curr_ast"],
            var_name=str(p.get("var_name") or "x"),
            target_str=str(p.get("target_str") or "0"),
            direction=str(p.get("direction") or "BOTH"),
            initial_indet_code=str(p.get("initial_indet_code") or ""),
            sign_study_passed=bool(p.get("sign_study_passed", False)),
            squeeze_passed=bool(p.get("squeeze_passed", False)),
            lang=lang,
        )
        return {"ok": True, "audit": audit}

    if method == "evaluate_limit":
        ast_node = p["ast"]
        var_name = str(p.get("var_name") or "x")
        target_str = str(p.get("target_str") or "0")
        direction = str(p.get("direction") or "BOTH")
        var = sp.Symbol("n", integer=True, positive=True) if var_name == "n" else (
            sp.Symbol("t", real=True) if var_name == "t" else sp.Symbol("x", real=True)
        )
        expr = _eval_clean(ast_to_sympy(ast_node, use_real_root=False))
        t_clean = target_str.replace("−", "-").replace("π", "pi").replace("∞", "oo").strip()
        t_low = t_clean.lower()
        if t_low in ("+oo", "oo", "inf", "+inf"):
            pt_kind, pt_sym, side = "+oo", "+oo", "+oo"
        elif t_low in ("-oo", "-inf"):
            pt_kind, pt_sym, side = "-oo", "-oo", "-oo"
        else:
            pt_kind, pt_sym = "finite", t_clean
            side = _dir_to_side(direction)
        pt, d = _sympy_point(pt_kind, pt_sym, side)
        if d == "+-" and pt_kind == "finite":
            lr = _real_limit(expr, var, pt, "+")
            ll = _real_limit(expr, var, pt, "-")
            if lr == ll or (not isinstance(lr, (sp.Limit, sp.AccumBounds)) and not isinstance(ll, (sp.Limit, sp.AccumBounds)) and sp.simplify(lr - ll) == 0):
                val_plain = _format_limit_plain(lr)
                val_tex = _format_limit_tex(lr)
                return {"ok": True, "value": val_plain, "latex": val_tex, "shattered": True, "one_sided": False, "note": f"lim = {val_plain}"}
            return {
                "ok": True,
                "value": f"L−={_format_limit_plain(ll)}, L+={_format_limit_plain(lr)}",
                "latex": rf"\ell^- = {_format_limit_tex(ll)}, \; \ell^+ = {_format_limit_tex(lr)}",
                "shattered": True,
                "one_sided": True,
                "note": localize_text(f"One-sided limits differ: left = {_format_limit_plain(ll)}, right = {_format_limit_plain(lr)}.", lang),
            }
        try:
            val = _real_limit(expr, var, pt, d if d in ("+", "-") else "+")
        except Exception as exc:
            return {
                "ok": True,
                "value": "undef",
                "latex": r"\text{undef}",
                "shattered": False,
                "one_sided": False,
                "note": localize_text(f"Could not evaluate directly ({exc}). Try the Squeeze Theorem sandbox g(x) ≤ f(x) ≤ h(x).", lang),
            }
        if isinstance(val, sp.AccumBounds):
            return {
                "ok": True,
                "value": "oscillates",
                "latex": rf"\left[{_format_limit_tex(val.min)},\; {_format_limit_tex(val.max)}\right]",
                "shattered": False,
                "one_sided": False,
                "note": localize_text("Oscillating bounds detected! Use the Squeeze Theorem sandbox g(x) ≤ f(x) ≤ h(x) to resolve it.", lang),
            }
        val_plain = _format_limit_plain(val)
        val_tex = _format_limit_tex(val)
        return {"ok": True, "value": val_plain, "latex": val_tex, "shattered": True, "one_sided": False, "note": f"lim = {val_plain}"}

    if method == "probe_nodes":
        probes = probe_node_values(
            p["ast"],
            str(p.get("var_name") or "x"),
            str(p.get("target_str") or "0"),
            str(p.get("direction") or "BOTH"),
        )
        return {"ok": True, "probes": probes}

    if method == "microscope":
        data = compute_microscope_data(
            p["orig_ast"],
            p["curr_ast"],
            str(p.get("var_name") or "x"),
            str(p.get("target_str") or "0"),
            str(p.get("direction") or "BOTH"),
            str(p.get("lower_raw") or ""),
            str(p.get("upper_raw") or ""),
        )
        return {"ok": True, **data}

    if method == "verify_squeeze":
        res = verify_squeeze_bounds(
            p["curr_ast"],
            str(p.get("lower_raw") or ""),
            str(p.get("upper_raw") or ""),
            str(p.get("var_name") or "x"),
            str(p.get("target_str") or "0"),
            str(p.get("direction") or "BOTH"),
        )
        res["note"] = localize_text(str(res.get("note") or ""), lang)
        return {"ok": True, **res}

    if method == "parse_expr":
        raw = str(p.get("raw") or "").strip()
        var_name = str(p.get("var_name") or "x")
        if not raw:
            return {"ok": False, "error": "Empty expression"}
        parsed = parse_user_expr(raw, var_name=var_name)
        ast_node = sympy_to_ast(parsed, id_prefix="p")
        tex = _sympy_to_latex(parsed)
        return {"ok": True, "ast": ast_node, "latex": tex}

    if method == "reveal_solution":
        seed = str(p.get("seed") or "").strip().upper()
        if seed and seed != "CUSTOM":
            try:
                ex = generate_exercise(seed=seed)
                def _pick_bi(obj: Any) -> str:
                    if isinstance(obj, str):
                        return obj
                    if obj is None:
                        return ""
                    ar_v = str(getattr(obj, "ar", "") or "")
                    fr_v = str(getattr(obj, "fr", "") or "")
                    if lang == "ar":
                        return ar_v or fr_v
                    return fr_v or ar_v

                steps = [
                    {
                        "title": _pick_bi(getattr(s, "title", None)) or str(getattr(s, "title_ar", "") or ""),
                        "explanation": _pick_bi(getattr(s, "explanation", None)) or str(getattr(s, "explanation_ar", "") or ""),
                        "latex": str(getattr(s, "latex", "") or getattr(s, "math_latex", "") or ""),
                    }
                    for s in (ex.steps or [])
                ]
                raw_trap = (ex.strategy or {}).get("trap_alert", "")
                trap_txt = (
                    str(raw_trap.get(lang) or raw_trap.get("ar") or raw_trap.get("en") or raw_trap.get("fr") or "")
                    if isinstance(raw_trap, dict)
                    else str(raw_trap or "")
                )
                return {
                    "ok": True,
                    "answer_latex": ex.answer_latex,
                    "trap_alert": localize_text(trap_txt, lang) if trap_txt else "",
                    "expected_tools": (ex.strategy or {}).get("canonical_order", []),
                    "steps": steps,
                }
            except Exception:
                pass
        # Fallback for custom limits: direct exact SymPy evaluation
        ev = dispatch_rpc(
            "evaluate_limit",
            {
                "ast": p["ast"],
                "var_name": p.get("var_name", "x"),
                "target_str": p.get("target_str", "0"),
                "direction": p.get("direction", "BOTH"),
            },
        )
        return {
            "ok": True,
            "answer_latex": ev.get("latex", ""),
            "trap_alert": "",
            "expected_tools": [],
            "steps": [{"title": "SymPy Evaluation", "explanation": ev.get("note", ""), "latex": ev.get("latex", "")}],
        }

    return {"ok": False, "error": f"Unknown RPC method: {method}"}


def run_stdio() -> None:
    # Ensure UTF-8 streams on Windows 11 regardless of system locale
    try:
        sys.stdin.reconfigure(encoding="utf-8")
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    sys.stdout.write(json.dumps({"event": "ready", "sympy": sp.__version__}, ensure_ascii=False) + "\n")
    sys.stdout.flush()

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req_id: Any = None
        try:
            req = json.loads(line)
            req_id = req.get("id")
            method = str(req.get("method") or "")
            params = req.get("params") or {}
            res = dispatch_rpc(method, params)
            resp = {"id": req_id, "result": res}
        except Exception as exc:
            resp = {
                "id": req_id,
                "result": {"ok": False, "error": str(exc), "trace": traceback.format_exc(limit=4)},
            }
        sys.stdout.write(json.dumps(resp, ensure_ascii=False) + "\n")
        sys.stdout.flush()


def run_http(host: str, port: int) -> None:
    class Handler(BaseHTTPRequestHandler):
        def _send(self, code: int, payload: dict[str, Any]) -> None:
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_OPTIONS(self) -> None:  # noqa: N802
            self._send(200, {"ok": True})

        def do_GET(self) -> None:  # noqa: N802
            if self.path.startswith("/ping"):
                self._send(200, dispatch_rpc("ping"))
                return
            self._send(404, {"ok": False, "error": "Not found"})

        def do_POST(self) -> None:  # noqa: N802
            try:
                length = int(self.headers.get("Content-Length", "0"))
            except ValueError:
                self._send(400, {"ok": False, "error": "Invalid Content-Length header"})
                return
            if length < 0 or length > 2_000_000:
                self._send(413, {"ok": False, "error": "Payload size out of bounds"})
                return
            raw = self.rfile.read(length).decode("utf-8", errors="replace") if length > 0 else "{}"
            try:
                req = json.loads(raw)
                if not isinstance(req, dict):
                    self._send(400, {"ok": False, "error": "JSON body must be an object"})
                    return
                method = str(req.get("method") or "")
                params = req.get("params") if isinstance(req.get("params"), dict) else {}
                res = dispatch_rpc(method, params)
                self._send(200, res)
            except Exception as exc:
                self._send(200, {"ok": False, "error": str(exc)})

        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

    server = ThreadingHTTPServer((host, port), Handler)
    print(f"Euler Forge CAS HTTP server listening on http://{host}:{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Euler Forge SymPy CAS Worker")
    parser.add_argument("--stdio", action="store_true", help="Run NDJSON stdio RPC loop")
    parser.add_argument("--http", action="store_true", help="Run local HTTP dev server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=18421)
    args = parser.parse_args()
    if args.http:
        run_http(args.host, args.port)
    else:
        run_stdio()


if __name__ == "__main__":
    main()
