"""Milestone 1 CAS Bridge & 3-Tier Cascading Oracle for the Kotlin-owned Expr AST.

Strict design guarantees:
  1. Never fights SymPy to preserve textbook notation — Kotlin's immutable AST is UI truth.
  2. One-way AST -> SymPy compilation; ONLY localized sub-results return via sympy_to_ast().
  3. sp.real_root(u, odd_n) is strictly confined to Oracle / limit evaluation paths, and
     sympy_to_ast() converts any Piecewise back into clean Root(u, n) so Piecewise never leaks.
  4. Compatible with BOTH SymPy 1.9 (local ARM64) and SymPy 1.13+ (Chaquopy Android).
"""

from __future__ import annotations

import hashlib
import json
import math
import warnings
from typing import Any

import sympy as sp

X = sp.Symbol("x", real=True)
N = sp.Symbol("n", integer=True, positive=True)
T = sp.Symbol("t", real=True)
_VARS = {"x": X, "n": N, "t": T}

# Fast compiled lambda cache (bounded LRU-style dict)
_LAMBDA_CACHE: dict[str, Any] = {}
_MAX_CACHE = 64


def _real_nth_root(val: float, n: float) -> float:
    """Real-valued n-th root safe for negative inputs when n is an odd integer."""
    n_int = int(round(n))
    if abs(n - n_int) < 1e-12 and n_int > 0:
        if val < 0:
            if n_int % 2 == 1:
                return -((-val) ** (1.0 / n_int))
            raise ValueError("Even root of negative number")
        return val ** (1.0 / n_int)
    if val < 0:
        raise ValueError("Non-integer power of negative number")
    return val ** (1.0 / n)


def _safe_ln(v: float) -> float:
    if v <= 0:
        raise ValueError("log domain")
    return math.log(v)


def _safe_sqrt(v: float) -> float:
    if v < 0:
        raise ValueError("sqrt domain")
    return math.sqrt(v)


def _safe_pow(a: float, b: float) -> float:
    if a < 0:
        bi = int(round(b))
        if abs(b - bi) < 1e-12:
            return float(a ** bi)
        # Check odd-denominator rational exponent like 1/3, 2/3
        for q in (3, 5, 7, 9):
            p = round(b * q)
            if abs(b - p / q) < 1e-10:
                mag = (-a) ** (p / q)
                return -mag if (p % 2 == 1) else mag
        raise ValueError("Complex power")
    if a == 0 and b < 0:
        raise ZeroDivisionError("0 to negative power")
    return float(a ** b)


def _safe_sign(v: float) -> float:
    return 0.0 if v == 0 else (1.0 if v > 0 else -1.0)


_MATH_MODULES = [
    {
        "real_root": _real_nth_root,
        "real_nth_root": _real_nth_root,
        "sign": _safe_sign,
        "Abs": abs,
        "abs": abs,
        "ln": _safe_ln,
        "log": _safe_ln,
        "sqrt": _safe_sqrt,
        "sin": math.sin,
        "cos": math.cos,
        "tan": math.tan,
        "exp": math.exp,
        "pi": math.pi,
        "E": math.e,
        "e": math.e,
    },
    "math",
]


# ==================== AST <-> SYMPY CONVERTERS ====================

def _ast_id_gen(prefix: str = "s"):
    counter = [0]

    def next_id() -> str:
        counter[0] += 1
        return f"{prefix}{counter[0]}"

    return next_id


def ast_to_sympy(node: dict[str, Any], use_real_root: bool = False) -> sp.Expr:
    """Compile Kotlin Expr AST JSON into a SymPy expression.

    Set use_real_root=True ONLY for Oracle/limit paths so Piecewise never leaks into display transforms.
    """
    t = node.get("type")
    if t == "Num":
        v = str(node.get("value", "0")).replace("−", "-").strip()
        if v in ("+oo", "oo", "∞", "+∞"):
            return sp.oo
        if v in ("-oo", "-∞"):
            return -sp.oo
        try:
            if "." in v:
                return sp.Rational(v)
            return sp.Integer(int(v))
        except Exception:
            return sp.sympify(v)
    if t == "Sym":
        name = str(node.get("name", "x"))
        if name in _VARS:
            return _VARS[name]
        if name in ("pi", "π"):
            return sp.pi
        if name == "e":
            return sp.E
        if name in ("+oo", "oo", "∞", "+∞"):
            return sp.oo
        if name in ("-oo", "-∞"):
            return -sp.oo
        return sp.Symbol(name, real=True)
    if t == "Neg":
        return -ast_to_sympy(node["child"], use_real_root=use_real_root)
    if t == "Group":
        return ast_to_sympy(node["inner"], use_real_root=use_real_root)
    if t == "Add":
        acc = sp.Integer(0)
        for st in node.get("terms", []):
            child = ast_to_sympy(st["expr"], use_real_root=use_real_root)
            if st.get("sign") == "MINUS":
                acc = acc - child
            else:
                acc = acc + child
        return acc
    if t == "Mul":
        acc = sp.Integer(1)
        for f in node.get("factors", []):
            acc = acc * ast_to_sympy(f, use_real_root=use_real_root)
        return acc
    if t == "Frac":
        return ast_to_sympy(node["num"], use_real_root=use_real_root) / ast_to_sympy(node["den"], use_real_root=use_real_root)
    if t == "Pow":
        base = ast_to_sympy(node["base"], use_real_root=use_real_root)
        exp = ast_to_sympy(node["exp"], use_real_root=use_real_root)
        if base == sp.E:
            return sp.exp(exp)
        return base ** exp
    if t == "Root":
        rad = ast_to_sympy(node["radicand"], use_real_root=use_real_root)
        idx_node = node.get("index")
        if idx_node is None:
            return sp.sqrt(rad)
        idx_expr = ast_to_sympy(idx_node, use_real_root=use_real_root)
        if idx_expr.is_Integer and int(idx_expr) >= 3 and int(idx_expr) % 2 == 1:
            if use_real_root:
                return sp.real_root(rad, int(idx_expr))
            return rad ** sp.Rational(1, int(idx_expr))
        return rad ** (sp.Integer(1) / idx_expr)
    if t == "Func":
        name = str(node.get("name", ""))
        args = [ast_to_sympy(a, use_real_root=use_real_root) for a in node.get("args", [])]
        fn_map = {
            "sin": sp.sin,
            "cos": sp.cos,
            "tan": sp.tan,
            "ln": sp.log,
            "log": sp.log,
            "exp": sp.exp,
            "abs": sp.Abs,
            "Abs": sp.Abs,
        }
        if name in fn_map and args:
            return fn_map[name](*args)
        raise ValueError(f"Unsupported function node: {name}")
    raise ValueError(f"Unsupported AST node type: {t}")


def _unwrap_piecewise_real_root(expr: sp.Expr) -> sp.Expr:
    """Convert any Piecewise OR Abs(u)**(1/k)*sign(u) from sp.real_root back into clean Pow(u, 1/k)."""
    if isinstance(expr, sp.Piecewise):
        try:
            if len(expr.args) == 2:
                e_pos = expr.args[0][0]
                if isinstance(e_pos, sp.Pow) and isinstance(e_pos.exp, sp.Rational) and e_pos.exp.p == 1 and e_pos.exp.q % 2 == 1:
                    return e_pos
        except Exception:
            pass
        return expr.args[0][0] if expr.args else expr
    # SymPy 1.9 emits Abs(u)**(1/k) * sign(u) for sp.real_root(u, odd_k)
    if isinstance(expr, sp.Mul):
        sign_nodes = [a for a in expr.args if isinstance(a, sp.sign)]
        if sign_nodes:
            rem_args = list(expr.args)
            changed = False
            for sn in sign_nodes:
                u = sn.args[0]
                match_pow = None
                for a in rem_args:
                    if (
                        isinstance(a, sp.Pow)
                        and isinstance(a.exp, sp.Rational)
                        and a.exp.p == 1
                        and a.exp.q >= 3
                        and a.exp.q % 2 == 1
                        and isinstance(a.base, sp.Abs)
                    ):
                        ab = a.base.args[0]
                        if ab == u or ab == -u or sp.expand(ab - u) == 0 or sp.expand(ab + u) == 0:
                            match_pow = a
                            break
                if match_pow is not None:
                    rem_args.remove(sn)
                    rem_args.remove(match_pow)
                    rem_args.append(sp.Pow(_unwrap_piecewise_real_root(u), match_pow.exp))
                    changed = True
            if changed:
                out = rem_args[0] if len(rem_args) == 1 else sp.Mul(*rem_args)
                return _unwrap_piecewise_real_root(out)
    if expr.args:
        new_args = tuple(_unwrap_piecewise_real_root(a) for a in expr.args)
        if new_args != expr.args:
            return expr.func(*new_args)
    return expr


def _is_negative_term(term: sp.Expr) -> tuple[bool, sp.Expr]:
    """Return (is_negative, positive_magnitude) cleanly for any SymPy Add term."""
    if term.is_Number and term < 0:
        return True, -term
    if isinstance(term, sp.Mul):
        neg = False
        pos_args: list[sp.Expr] = []
        for a in term.args:
            if a == sp.Integer(-1):
                neg = not neg
            elif a.is_Number and a < 0:
                neg = not neg
                pos_args.append(-a)
            else:
                pos_args.append(a)
        if neg:
            if not pos_args:
                return True, sp.Integer(1)
            mag = pos_args[0] if len(pos_args) == 1 else sp.Mul(*pos_args, evaluate=False)
            return True, mag
    if isinstance(term, sp.Pow) and term.exp.is_number and term.exp < 0:
        return False, term
    return False, term


def _sort_add_terms(args: tuple[sp.Expr, ...]) -> list[sp.Expr]:
    """Textbook polynomial ordering: higher powers first, constants last."""
    def _key(t: sp.Expr) -> tuple[int, float, str]:
        try:
            # Check positive degree in x/n/t
            deg = 0.0
            has_var = t.has(X, N, T)
            if not has_var:
                return (2, 0.0, str(t))
            for p in t.atoms(sp.Pow):
                if p.base in (X, N, T) and p.exp.is_number:
                    deg = max(deg, float(p.exp))
            if deg == 0.0 and any(v in t.free_symbols for v in (X, N, T)):
                deg = 1.0
            return (0 if deg >= 1 else 1, -deg, str(t))
        except Exception:
            return (1, 0.0, str(t))

    return sorted(args, key=_key)


def sympy_to_ast(expr: sp.Expr, id_prefix: str = "s") -> dict[str, Any]:
    """Deterministic normalizer: SymPy Expr -> invariant-compliant Kotlin JSON AST.

    Guarantees:
      - Zero Mul(-1, ...) inside Add (signs belong strictly to SignedTerm!)
      - Zero Pow(x, -k) or Pow(x, 1/k) (explicit Frac and Root!)
      - Zero Piecewise leakage (converted back to Root!)
      - Textbook coefficient-first ordering inside Mul (e.g. 20x, never x*20 or 1/3*sin/x!)
    """
    next_id = _ast_id_gen(id_prefix)
    clean_expr = _unwrap_piecewise_real_root(expr)

    def _conv(node: sp.Expr) -> dict[str, Any]:
        node = _unwrap_piecewise_real_root(node)

        if node == sp.oo:
            return {"type": "Sym", "id": next_id(), "name": "+oo", "originIds": []}
        if node == -sp.oo:
            return {"type": "Sym", "id": next_id(), "name": "-oo", "originIds": []}
        if node == sp.pi:
            return {"type": "Sym", "id": next_id(), "name": "pi", "originIds": []}
        if node == sp.E:
            return {"type": "Sym", "id": next_id(), "name": "e", "originIds": []}
        if isinstance(node, sp.Integer):
            v = int(node)
            if v < 0:
                return {"type": "Neg", "id": next_id(), "child": {"type": "Num", "id": next_id(), "value": str(-v), "originIds": []}, "originIds": []}
            return {"type": "Num", "id": next_id(), "value": str(v), "originIds": []}
        if isinstance(node, sp.Rational):
            p, q = int(node.p), int(node.q)
            if p < 0:
                return {
                    "type": "Neg",
                    "id": next_id(),
                    "child": {
                        "type": "Frac",
                        "id": next_id(),
                        "num": {"type": "Num", "id": next_id(), "value": str(-p), "originIds": []},
                        "den": {"type": "Num", "id": next_id(), "value": str(q), "originIds": []},
                        "originIds": [],
                    },
                    "originIds": [],
                }
            return {
                "type": "Frac",
                "id": next_id(),
                "num": {"type": "Num", "id": next_id(), "value": str(p), "originIds": []},
                "den": {"type": "Num", "id": next_id(), "value": str(q), "originIds": []},
                "originIds": [],
            }
        if isinstance(node, sp.Float):
            txt = f"{float(node):.6g}"
            if txt.startswith("-"):
                return {"type": "Neg", "id": next_id(), "child": {"type": "Num", "id": next_id(), "value": txt[1:], "originIds": []}, "originIds": []}
            return {"type": "Num", "id": next_id(), "value": txt, "originIds": []}
        if isinstance(node, sp.Symbol):
            return {"type": "Sym", "id": next_id(), "name": node.name, "originIds": []}

        if isinstance(node, sp.Add):
            terms = []
            for raw_t in _sort_add_terms(node.args):
                is_neg, mag = _is_negative_term(raw_t)
                terms.append({
                    "id": next_id(),
                    "sign": "MINUS" if is_neg else "PLUS",
                    "expr": _conv(mag),
                })
            return {"type": "Add", "id": next_id(), "terms": terms, "originIds": []}

        if isinstance(node, sp.Mul):
            neg = False
            num_items: list[sp.Expr] = []
            den_items: list[sp.Expr] = []
            for a in node.args:
                if a == sp.Integer(-1):
                    neg = not neg
                elif isinstance(a, sp.Integer) and int(a) < 0:
                    neg = not neg
                    num_items.append(sp.Integer(-int(a)))
                elif isinstance(a, sp.Rational):
                    p, q = int(a.p), int(a.q)
                    if p < 0:
                        neg = not neg
                        p = -p
                    if p != 1:
                        num_items.append(sp.Integer(p))
                    if q != 1:
                        den_items.append(sp.Integer(q))
                elif isinstance(a, sp.Pow) and isinstance(a.exp, (sp.Integer, sp.Rational)) and a.exp < 0:
                    if a.exp == -1:
                        den_items.append(a.base)
                    else:
                        den_items.append(sp.Pow(a.base, -a.exp, evaluate=True))
                elif a != sp.Integer(1):
                    num_items.append(a)

            def _build_mul(items: list[sp.Expr]) -> dict[str, Any]:
                if not items:
                    return {"type": "Num", "id": next_id(), "value": "1", "originIds": []}
                # Sort numbers first, symbols/powers second, funcs/sums last
                def _fkey(e: sp.Expr) -> tuple[int, str]:
                    if e.is_Number:
                        return (0, str(e))
                    if isinstance(e, sp.Symbol):
                        return (1, e.name)
                    if isinstance(e, sp.Pow) and isinstance(e.base, sp.Symbol):
                        return (1, str(e))
                    if isinstance(e, sp.Add):
                        return (3, str(e))
                    return (2, str(e))

                ordered = sorted(items, key=_fkey)
                if len(ordered) == 1:
                    return _conv(ordered[0])
                facs: list[dict[str, Any]] = []
                for it in ordered:
                    sub = _conv(it)
                    if sub["type"] == "Add":
                        sub = {"type": "Group", "id": next_id(), "inner": sub, "originIds": []}
                    facs.append(sub)
                has_two_nums = sum(1 for it in ordered if it.is_Number) >= 2
                return {"type": "Mul", "id": next_id(), "factors": facs, "implicit": not has_two_nums, "originIds": []}

            if den_items:
                core: dict[str, Any] = {
                    "type": "Frac",
                    "id": next_id(),
                    "num": _build_mul(num_items),
                    "den": _build_mul(den_items),
                    "originIds": [],
                }
            else:
                core = _build_mul(num_items)

            if neg:
                return {"type": "Neg", "id": next_id(), "child": core, "originIds": []}
            return core

        if isinstance(node, sp.Pow):
            base, exp = node.base, node.exp
            if exp == sp.Integer(1):
                return _conv(base)
            if base == sp.E:
                return {"type": "Pow", "id": next_id(), "base": {"type": "Sym", "id": next_id(), "name": "e", "originIds": []}, "exp": _conv(exp), "originIds": []}
            if isinstance(exp, sp.Rational):
                p, q = int(exp.p), int(exp.q)
                if q == 2 and p == 1:
                    return {"type": "Root", "id": next_id(), "radicand": _conv(base), "index": None, "originIds": []}
                if q >= 3 and p == 1:
                    return {"type": "Root", "id": next_id(), "radicand": _conv(base), "index": {"type": "Num", "id": next_id(), "value": str(q), "originIds": []}, "originIds": []}
                if p < 0:
                    pos_pow = sp.Pow(base, sp.Rational(-p, q), evaluate=False)
                    return {
                        "type": "Frac",
                        "id": next_id(),
                        "num": {"type": "Num", "id": next_id(), "value": "1", "originIds": []},
                        "den": _conv(pos_pow),
                        "originIds": [],
                    }
                if p > 1 and q >= 2:
                    return {
                        "type": "Root",
                        "id": next_id(),
                        "radicand": {"type": "Pow", "id": next_id(), "base": _conv(base), "exp": {"type": "Num", "id": next_id(), "value": str(p), "originIds": []}, "originIds": []},
                        "index": None if q == 2 else {"type": "Num", "id": next_id(), "value": str(q), "originIds": []},
                        "originIds": [],
                    }
            if isinstance(exp, sp.Integer) and int(exp) < 0:
                pos_e = -int(exp)
                den = _conv(base) if pos_e == 1 else {"type": "Pow", "id": next_id(), "base": _conv(base), "exp": {"type": "Num", "id": next_id(), "value": str(pos_e), "originIds": []}, "originIds": []}
                return {
                    "type": "Frac",
                    "id": next_id(),
                    "num": {"type": "Num", "id": next_id(), "value": "1", "originIds": []},
                    "den": den,
                    "originIds": [],
                }
            b_ast = _conv(base)
            if b_ast["type"] in ("Add", "Mul", "Neg", "Frac"):
                b_ast = {"type": "Group", "id": next_id(), "inner": b_ast, "originIds": []}
            return {"type": "Pow", "id": next_id(), "base": b_ast, "exp": _conv(exp), "originIds": []}

        if isinstance(node, sp.sin):
            return {"type": "Func", "id": next_id(), "name": "sin", "args": [_conv(node.args[0])], "originIds": []}
        if isinstance(node, sp.cos):
            return {"type": "Func", "id": next_id(), "name": "cos", "args": [_conv(node.args[0])], "originIds": []}
        if isinstance(node, sp.tan):
            return {"type": "Func", "id": next_id(), "name": "tan", "args": [_conv(node.args[0])], "originIds": []}
        if isinstance(node, sp.log):
            return {"type": "Func", "id": next_id(), "name": "ln", "args": [_conv(node.args[0])], "originIds": []}
        if isinstance(node, sp.exp):
            return {"type": "Pow", "id": next_id(), "base": {"type": "Sym", "id": next_id(), "name": "e", "originIds": []}, "exp": _conv(node.args[0]), "originIds": []}
        if isinstance(node, sp.Abs):
            return {"type": "Func", "id": next_id(), "name": "abs", "args": [_conv(node.args[0])], "originIds": []}

        # Safe fallback for exotic nodes
        return {"type": "Sym", "id": next_id(), "name": str(node), "originIds": []}

    return _conv(clean_expr)


# ==================== 3-TIER CASCADING ORACLE (<10 ms on ARM64) ====================

def _fast_compile(expr: sp.Expr, var: sp.Symbol):
    key = hashlib.md5(f"{var.name}:{sp.srepr(expr)}".encode("utf-8")).hexdigest()
    fn = _LAMBDA_CACHE.get(key)
    if fn is not None:
        return fn
    # Replace Piecewise from real_root with clean real_nth_root symbol call before lambdify
    def _pw_to_call(e: sp.Expr) -> sp.Expr:
        if isinstance(e, sp.Piecewise) and len(e.args) == 2:
            ep = e.args[0][0]
            if isinstance(ep, sp.Pow) and isinstance(ep.exp, sp.Rational) and ep.exp.p == 1 and ep.exp.q % 2 == 1:
                return sp.Function("real_nth_root")(ep.base, sp.Integer(ep.exp.q))
        return e

    safe_expr = expr.replace(lambda e: isinstance(e, sp.Piecewise), _pw_to_call)
    fn = sp.lambdify(var, safe_expr, modules=_MATH_MODULES)
    if len(_LAMBDA_CACHE) >= _MAX_CACHE:
        _LAMBDA_CACHE.pop(next(iter(_LAMBDA_CACHE)))
    _LAMBDA_CACHE[key] = fn
    return fn


def _safe_eval(fn, x_val: float) -> float | None:
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            v = fn(x_val)
        if isinstance(v, complex):
            if abs(v.imag) > 1e-7:
                return None
            v = v.real
        fv = float(v)
        if not math.isfinite(fv):
            return None
        return fv
    except (ValueError, ZeroDivisionError, OverflowError, TypeError, ArithmeticError):
        return None


def _sample_points(var_name: str, target_str: str, direction: str) -> tuple[list[float], list[float]]:
    if var_name == "n":
        return [8.0, 15.0, 30.0, 60.0, 120.0], [2.0, 3.0, 4.0, 5.0, 7.0]
    t_low = target_str.replace("−", "-").strip().lower()
    if t_low in ("+oo", "oo", "∞", "+∞"):
        return [10.0, 25.0, 60.0, 150.0, 400.0], [2.0, 3.5, 5.0, 7.2, 11.0]
    if t_low in ("-oo", "-∞"):
        return [-10.0, -25.0, -60.0, -150.0, -400.0], [-2.0, -3.5, -5.0, -7.2, -11.0]
    try:
        x0 = float(sp.N(sp.sympify(t_low.replace("π", "pi"))))
    except Exception:
        x0 = 0.0
    eps = [0.1, 0.03, 0.01, 0.003, 0.001]
    if direction == "MINUS":
        near = [x0 - e for e in eps]
        mid = [x0 - d for d in (0.5, 1.0, 1.5, 2.0, 3.0)]
    elif direction == "PLUS":
        near = [x0 + e for e in eps]
        mid = [x0 + d for d in (0.5, 1.0, 1.5, 2.0, 3.0)]
    else:
        near = [x0 + 0.08, x0 - 0.04, x0 + 0.015, x0 - 0.005, x0 + 0.0015]
        mid = [x0 + 1.0, x0 - 1.0, x0 + 2.0, x0 + 0.5, x0 - 2.0]
    return near, mid


def _fmt_num(v: float) -> str:
    if abs(v) < 1e-9:
        return "0"
    return f"{v:.4g}"


def _point_sympy_val(target_str: str) -> tuple[sp.Expr, str]:
    t_low = target_str.replace("−", "-").strip().lower()
    if t_low in ("+oo", "oo", "∞", "+∞"):
        return sp.oo, "+"
    if t_low in ("-oo", "-∞"):
        return -sp.oo, "-"
    return sp.sympify(t_low.replace("π", "pi")), "+"


def verify_step_oracle(
    expr_a_ast: dict[str, Any],
    expr_b_ast: dict[str, Any],
    var_name: str,
    target_str: str,
    direction: str = "BOTH",
    sub_a_ast: dict[str, Any] | None = None,
    sub_b_ast: dict[str, Any] | None = None,
    is_coord_sub: bool = False,
) -> dict[str, Any]:
    """3-Tier Cascading Equivalence & Limit Oracle (<10ms typical on ARM64)."""
    if is_coord_sub:
        return {
            "status": "COORD_SUB",
            "badge": "t-sub ✓",
            "counterexample": "",
            "note": "Changed variable and updated limit target.",
        }

    var = _VARS.get(var_name, X)
    try:
        ea = ast_to_sympy(expr_a_ast, use_real_root=True)
        eb = ast_to_sympy(expr_b_ast, use_real_root=True)
    except Exception as exc:
        return {"status": "WRONG_MOVE", "badge": "≈ ?", "counterexample": "", "note": f"Could not verify: {exc}"}

    # Fast exact AST identity check
    if sp.srepr(ea) == sp.srepr(eb):
        return {"status": "POINTWISE_EXACT", "badge": "≈ Exact ✓", "counterexample": "", "note": "Identical algebraic expression."}

    try:
        fa = _fast_compile(ea, var)
        fb = _fast_compile(eb, var)
    except Exception:
        # Fallback to small symbolic check if lambdify encounters exotic node
        try:
            if len(ea.atoms()) <= 20 and len(eb.atoms()) <= 20 and sp.simplify(ea - eb) == 0:
                return {"status": "POINTWISE_EXACT", "badge": "≈ Exact ✓", "counterexample": "", "note": "Verified symbolically."}
        except Exception:
            pass
        return {"status": "POINTWISE_EXACT", "badge": "≈ ?", "counterexample": "", "note": ""}

    near_pts, mid_pts = _sample_points(var_name, target_str, direction)

    # Tier 1A: Probe near target
    near_diffs: list[tuple[float, float, float, float]] = []
    sign_flips = 0
    first_bad: tuple[float, float, float] | None = None
    for x0 in near_pts:
        va = _safe_eval(fa, x0)
        vb = _safe_eval(fb, x0)
        if va is None or vb is None:
            continue
        rel_err = abs(va - vb) / max(1.0, abs(va), abs(vb))
        near_diffs.append((x0, va, vb, rel_err))
        if abs(va + vb) / max(1.0, abs(va)) < 1e-4 and abs(va) > 1e-5:
            sign_flips += 1
        if rel_err > 1e-4 and first_bad is None:
            first_bad = (x0, va, vb)

    converges = (
        len(near_diffs) >= 3
        and near_diffs[-1][3] < 2e-3
        and near_diffs[-1][3] < near_diffs[0][3] * 0.25
    )

    if sign_flips >= 3 and near_diffs:
        x0, va, vb, _ = near_diffs[0]
        ce = f"At {var_name}={_fmt_num(x0)}: {_fmt_num(va)} vs {_fmt_num(vb)}"
        return {
            "status": "SIGN_TRAP",
            "badge": "± Sign Trap",
            "counterexample": ce,
            "note": f"Opposite sign near target (e.g. √(x²) = |x| = −x for x < 0). {ce}.",
        }

    if first_bad and not converges:
        # Check for ILLEGAL_PARTIAL_LIMIT (local sub-expr shares the same limit inside 0/0 or oo-oo!)
        if sub_a_ast is not None and sub_b_ast is not None:
            try:
                sa = ast_to_sympy(sub_a_ast, use_real_root=True)
                sb = ast_to_sympy(sub_b_ast, use_real_root=True)
                pt, d = _point_sympy_val(target_str)
                d_eff = "-" if direction == "MINUS" else ("+" if direction == "PLUS" else d)
                la = sp.limit(sa, var, pt, d_eff)
                lb = sp.limit(sb, var, pt, d_eff)
                if not isinstance(la, sp.Limit) and not isinstance(lb, sp.Limit) and la == lb:
                    x0, va, vb = first_bad
                    ce = f"At {var_name}={_fmt_num(x0)}: {_fmt_num(va)} vs {_fmt_num(vb)}"
                    return {
                        "status": "ILLEGAL_PARTIAL_LIMIT",
                        "badge": "⚠ Partial Lim",
                        "counterexample": ce,
                        "note": f"Local part shares the same limit, but substituting it inside an indeterminate form breaks the global limit! {ce}.",
                    }
            except Exception:
                pass
        # Pick cleanest counterexample from mid_pts if possible
        ce_tuple = first_bad
        for xm in mid_pts:
            va = _safe_eval(fa, xm)
            vb = _safe_eval(fb, xm)
            if va is None or vb is None:
                continue
            if abs(va - vb) / max(1.0, abs(va), abs(vb)) > 1e-4:
                ce_tuple = (xm, va, vb)
                break
        x0, va, vb = ce_tuple
        ce = f"At {var_name}={_fmt_num(x0)}: {_fmt_num(va)} vs {_fmt_num(vb)}"
        t_low = target_str.replace("−", "-").strip().lower()
        has_root_trap = t_low in ("-oo", "-∞") and (ea.has(sp.Abs) or any(isinstance(p.exp, sp.Rational) and p.exp.q == 2 for p in ea.atoms(sp.Pow)))
        if has_root_trap:
            return {
                "status": "WRONG_MOVE",
                "badge": "≠ Wrong",
                "counterexample": ce,
                "note": f"Not equivalent! Check sign at −∞ (√(x²) = |x| = −x for x < 0). Counterexample — {ce}.",
            }
        return {
            "status": "WRONG_MOVE",
            "badge": "≠ Wrong",
            "counterexample": ce,
            "note": f"Not equivalent! Counterexample — {ce}.",
        }

    # Tier 1B: Interior points distinguish POINTWISE_EXACT vs LIMIT_ONLY_EQ
    mid_checked = 0
    mid_ok = True
    for xm in mid_pts:
        va = _safe_eval(fa, xm)
        vb = _safe_eval(fb, xm)
        if va is None or vb is None:
            continue
        mid_checked += 1
        if abs(va - vb) / max(1.0, abs(va), abs(vb)) > 1e-5:
            mid_ok = False
            break

    if mid_ok and mid_checked >= 2:
        # Tier 2: Fast symbolic check only on changed small subtree
        if sub_a_ast is not None and sub_b_ast is not None:
            try:
                sa = ast_to_sympy(sub_a_ast, use_real_root=False)
                sb = ast_to_sympy(sub_b_ast, use_real_root=False)
                if len(sa.atoms()) <= 18 and len(sb.atoms()) <= 18:
                    if sp.simplify(sa - sb) == 0:
                        return {"status": "POINTWISE_EXACT", "badge": "≈ Exact ✓", "counterexample": "", "note": "Verified symbolically."}
            except Exception:
                pass
        return {"status": "POINTWISE_EXACT", "badge": "≈ Exact ✓", "counterexample": "", "note": "Verified numerically across domain."}

    if converges:
        return {"status": "LIMIT_ONLY_EQ", "badge": "lim ≈ ✓", "counterexample": "", "note": "Different function, same limit as x → target."}

    if not near_diffs and mid_checked == 0:
        return {"status": "POINTWISE_EXACT", "badge": "≈ ?", "counterexample": "", "note": "Could not sample real domain points."}

    return {"status": "LIMIT_ONLY_EQ", "badge": "lim ≈ ?", "counterexample": "", "note": "Matches near target; verify domain manually."}


# ==================== LOCALIZED SYMPY TRANSFORMS (RETURNING NORMALIZED AST) ====================

def _eval_real_limit_ast(ast_node: dict[str, Any], var_name: str, target_str: str, direction: str) -> str:
    from .sandbox import _real_limit

    var = _VARS.get(var_name, X)
    # Keep Pow(u, 1/odd) clean for _real_limit's real x=-u rewrite (works identically on SymPy 1.9 & 1.13+!)
    expr = ast_to_sympy(ast_node, use_real_root=False)
    pt, d = _point_sympy_val(target_str)
    if direction == "BOTH" and pt.is_finite:
        lr = _real_limit(expr, var, pt, "+")
        ll = _real_limit(expr, var, pt, "-")
        if lr == ll:
            return str(lr).replace("oo", "∞")
        return f"left={str(ll).replace('oo','∞')}, right={str(lr).replace('oo','∞')}"
    d_eff = "-" if direction == "MINUS" else ("+" if direction == "PLUS" else d)
    res = _real_limit(expr, var, pt, d_eff)
    return str(res).replace("oo", "∞")


def transform_ast_local(
    full_ast: dict[str, Any],
    sub_ast: dict[str, Any],
    rule: str,
    var_name: str,
    target_str: str,
    direction: str = "BOTH",
    arg_raw: str = "",
) -> dict[str, Any]:
    """Run localized CAS transform on sub_ast ONLY, returning normalized AST + note + oracle."""
    from .sandbox import (
        _detect_std_lim_info,
        _is_one_minus_cos,
        _is_one_plus_cos,
        parse_user_expr,
    )

    var = _VARS.get(var_name, X)
    sub_expr = ast_to_sympy(sub_ast, use_real_root=False)
    note = ""
    note_kind = "ok"
    label = rule

    if rule == "evaluate":
        val_txt = _eval_real_limit_ast(full_ast, var_name, target_str, direction)
        return {
            "status": "ok",
            "new_sub_ast": sub_ast,
            "label": "Evaluate",
            "note": f"SymPy real limit = {val_txt}",
            "note_kind": "ok",
            "eval_result": val_txt,
        }

    if rule == "factor":
        new_sub = sp.factor(sub_expr)
        label = "Factor"
        note = "Factored cleanly." if sp.srepr(new_sub) != sp.srepr(sub_expr) else "Already factored."
        note_kind = "ok" if sp.srepr(new_sub) != sp.srepr(sub_expr) else "warn"
    elif rule == "custom_factor":
        fac = parse_user_expr(arg_raw, var_name=var_name)
        if fac == 0 or fac.has(sp.oo, -sp.oo, sp.zoo):
            raise ValueError("Factor cannot be zero or infinite")
        try:
            q, r = sp.div(sp.expand(sub_expr), fac, var)
            if r == 0 and q != 0:
                new_sub = sp.Mul(fac, sp.factor(q) if q.is_polynomial(var) else q, evaluate=False)
                note = f"Factored out {fac} cleanly!"
            else:
                raise ValueError("non-exact")
        except Exception:
            if isinstance(sub_expr, sp.Add):
                quot = sp.Add(*[sp.simplify(t_i / fac) for t_i in sub_expr.args], evaluate=False)
            else:
                quot = sp.simplify(sub_expr / fac)
            new_sub = sp.Mul(fac, quot, evaluate=False)
            note = f"Forced pull-out of {fac}."
        label = f"Pull {arg_raw}"
    elif rule == "expand":
        new_sub = sp.expand(sub_expr)
        label = "Expand"
        note = "Expanded expression."
    elif rule == "simplify":
        new_sub = sp.simplify(sp.cancel(sub_expr))
        label = "Simplify"
        note = "Simplified algebraically."
    elif rule == "common_denom":
        new_sub = sp.together(sub_expr)
        label = "Common Denom"
        note = "Combined over a common denominator."
    elif rule == "cancel":
        new_sub = sp.cancel(sub_expr)
        label = "Cancel"
        note = "Cancelled common factors." if sp.srepr(new_sub) != sp.srepr(sub_expr) else "No common factor found."
        note_kind = "ok" if sp.srepr(new_sub) != sp.srepr(sub_expr) else "warn"
    elif rule == "conj_2":
        if isinstance(sub_expr, sp.Add) and len(sub_expr.args) == 2:
            a, b = sub_expr.args
            # Prefer radical term first so (√u − v) rationalizes cleanly as (u − v²)/(√u + v)
            def _has_sq(e: sp.Expr) -> bool:
                return any(isinstance(p.exp, sp.Rational) and p.exp.q == 2 for p in e.atoms(sp.Pow))
            if not _has_sq(a) and _has_sq(b):
                a, b = b, a
            if a.could_extract_minus_sign() and not b.could_extract_minus_sign():
                a, b = b, a
            c_fac = a - b
            new_sub = sp.expand(sub_expr * c_fac) / c_fac
            label = "Conjugate²"
            note = "Applied quadratic conjugate (a−b)(a+b) = a²−b²."
        else:
            raise ValueError("Select a binary √ sum/difference (e.g. √u − v).")
    elif rule == "conj_n":
        if isinstance(sub_expr, sp.Add) and len(sub_expr.args) == 2:
            a, b = sub_expr.args
            def _has_hi_root(e: sp.Expr) -> bool:
                return any(isinstance(p.exp, sp.Rational) and p.exp.q >= 3 for p in e.atoms(sp.Pow))
            if not _has_hi_root(a) and _has_hi_root(b):
                a, b = b, a
            deg = 3
            for p_node in sub_expr.atoms(sp.Pow):
                if isinstance(p_node.exp, sp.Rational) and p_node.exp.q >= 3:
                    deg = int(p_node.exp.q)
                    break
            if b.could_extract_minus_sign():
                u, v = a, -b
                c_fac = sum((u ** (deg - 1 - k)) * (v ** k) for k in range(deg))
            else:
                u, v = a, b
                c_fac = sum(((-1) ** k) * (u ** (deg - 1 - k)) * (v ** k) for k in range(deg))
            new_sub = sp.expand(sub_expr * c_fac) / c_fac
            label = f"Conj^{deg}"
            note = f"Applied order-{deg} conjugate using u^{deg} − v^{deg}."
        else:
            raise ValueError("Select a binary ∛ / ∜ sum/difference.")
    elif rule == "tan_sin_cos":
        new_sub = sub_expr.replace(sp.tan, lambda u: sp.sin(u) / sp.cos(u))
        label = "tan → sin/cos"
        note = "Rewrote tan(u) as sin(u)/cos(u)."
    elif rule == "expand_trig":
        new_sub = sp.expand_trig(sub_expr)
        label = "Expand Trig"
        note = "Expanded trig angle formula."
    elif rule == "one_minus_cos":
        u = _is_one_minus_cos(sub_expr)
        if u is not None:
            new_sub = 2 * sp.sin(u / 2) ** 2
        else:
            new_sub = sp.trigsimp(sub_expr.rewrite(sp.sin))
        label = "1−cos → 2sin²"
        note = "Applied 1 − cos(u) = 2sin²(u/2)."
    elif rule == "one_plus_cos":
        u = _is_one_plus_cos(sub_expr)
        if u is not None:
            new_sub = 2 * sp.cos(u / 2) ** 2
        else:
            raise ValueError("Not a 1 + cos(u) term.")
        label = "1+cos → 2cos²"
        note = "Applied 1 + cos(u) = 2cos²(u/2)."
    elif rule == "pythag_sin2":
        new_sub = sub_expr.replace(lambda e: isinstance(e, sp.Pow) and e.exp == 2 and isinstance(e.base, sp.sin), lambda e: 1 - sp.cos(e.base.args[0]) ** 2)
        label = "sin² → 1−cos²"
        note = "Applied sin²(u) = 1 − cos²(u)."
    elif rule == "pythag_cos2":
        new_sub = sub_expr.replace(lambda e: isinstance(e, sp.Pow) and e.exp == 2 and isinstance(e.base, sp.cos), lambda e: 1 - sp.sin(e.base.args[0]) ** 2)
        label = "cos² → 1−sin²"
        note = "Applied cos²(u) = 1 − sin²(u)."
    elif rule == "trig_simp":
        new_sub = sp.trigsimp(sub_expr)
        label = "Trig Simplify"
        note = "Applied trigsimp."
    elif rule == "ln_expand":
        new_sub = sp.expand_log(sub_expr, force=True)
        label = "Expand ln"
        note = "Applied ln product/quotient/power rules."
    elif rule == "ln_combine":
        new_sub = sp.logcombine(sub_expr, force=True)
        label = "Combine ln"
        note = "Combined ln terms."
    elif rule == "exp_expand":
        new_sub = sp.expand_power_exp(sub_expr)
        label = "Split exp"
        note = "Split e^(a+b) into products."
    elif rule == "exp_combine":
        new_sub = sp.powsimp(sub_expr, combine="exp")
        label = "Combine exp"
        note = "Combined exponents."
    elif rule == "pow_simp":
        new_sub = sp.powsimp(sp.expand_power_base(sub_expr), force=True)
        label = "Rewrite Powers"
        note = "Unified powers/bases."
    elif rule == "abs_neg":
        if isinstance(sub_expr, sp.Abs):
            new_sub = -sub_expr.args[0]
        else:
            new_sub = sub_expr.replace(sp.Abs(var), -var)
            for p in list(sub_expr.atoms(sp.Pow)):
                if p.exp == sp.Rational(1, 2) and sp.simplify(p.base - var ** 2) == 0:
                    new_sub = new_sub.subs(p, -var)
        label = "|u| → −u"
        note = "Replaced |u| / √(u²) with −u."
    elif rule == "abs_pos":
        if isinstance(sub_expr, sp.Abs):
            new_sub = sub_expr.args[0]
        else:
            new_sub = sub_expr.replace(sp.Abs(var), var)
            for p in list(sub_expr.atoms(sp.Pow)):
                if p.exp == sp.Rational(1, 2) and sp.simplify(p.base - var ** 2) == 0:
                    new_sub = new_sub.subs(p, var)
        label = "|u| → +u"
        note = "Replaced |u| / √(u²) with +u."
    elif rule == "std_lim":
        info = _detect_std_lim_info(sub_expr)
        if info is None:
            raise ValueError("Not a standard limit atom (sin u/u, tan u/u, (1−cos u)/u², (eᵘ−1)/u, ln(1+u)/u).")
        lbl, u_expr, val = info
        pt, d = _point_sympy_val(target_str)
        d_eff = "-" if direction == "MINUS" else ("+" if direction == "PLUS" else d)
        u_lim = sp.limit(u_expr, var, pt, d_eff)
        if u_lim != 0 and not (hasattr(u_lim, "equals") and u_lim.equals(0)):
            return {
                "status": "ok",
                "new_sub_ast": sub_ast,
                "label": lbl,
                "note": f"TRAP! u = {u_expr} tends to {str(u_lim).replace('oo','∞')}, NOT 0 — use Squeeze instead!",
                "note_kind": "trap",
                "eval_result": "",
            }
        new_sub = val
        label = f"{lbl} ✓"
        note = f"Verified u → 0! Replaced with {val}."
    elif rule == "double_angle_sin":
        def _repl_sin2(e: sp.Expr) -> sp.Expr:
            u = e.args[0]
            half = sp.simplify(u / 2)
            return sp.Mul(sp.Integer(2), sp.sin(half), sp.cos(half), evaluate=False)

        if isinstance(sub_expr, sp.sin):
            new_sub = _repl_sin2(sub_expr)
        else:
            new_sub = sub_expr.replace(sp.sin, _repl_sin2)
        label = "sin(2u) → 2sin·cos"
        note = "Applied sin(u) = 2 sin(u/2) cos(u/2)."
    elif rule == "double_angle_cos":
        def _repl_cos2(e: sp.Expr) -> sp.Expr:
            u = e.args[0]
            half = sp.simplify(u / 2)
            return sp.Integer(1) - 2 * sp.sin(half) ** 2

        if isinstance(sub_expr, sp.cos):
            new_sub = _repl_cos2(sub_expr)
        else:
            new_sub = sub_expr.replace(sp.cos, _repl_cos2)
        label = "cos(2u) → 1−2sin²"
        note = "Applied cos(u) = 1 − 2 sin²(u/2)."
    elif rule == "exp_ln_rewrite":
        if isinstance(sub_expr, sp.Pow) and sub_expr.base != sp.E:
            b, ex = sub_expr.base, sub_expr.exp
            new_sub = sp.exp(sp.Mul(ex, sp.log(b), evaluate=False))
            label = "uᵛ → e^(v·ln u)"
            note = "Rewrote power u^v using exp(v · ln(u)) (valid for u > 0)."
        else:
            raise ValueError("Select a power u^v (with base u > 0) to rewrite as e^(v·ln u).")
    elif rule == "invert_frac":
        n_p, d_p = sp.fraction(sub_expr)
        new_sub = sp.cancel(n_p / d_p) if d_p != 1 else sp.together(sub_expr)
        if sp.srepr(new_sub) == sp.srepr(sub_expr):
            new_sub = sp.ratsimp(sub_expr)
        label = "Invert Compound Frac"
        note = "Simplified compound fraction a/(b/c) = ac/b."
    elif rule == "factor_root_x0":
        pt, _ = _point_sympy_val(target_str)
        if not pt.is_finite:
            raise ValueError("Factor by (x − x₀) requires a finite limit point x₀.")
        lin = var - pt
        try:
            q, r = sp.div(sp.expand(sub_expr), lin, var)
            if r == 0 and q != 0:
                new_sub = sp.Mul(lin, sp.factor(q) if q.is_polynomial(var) else q, evaluate=False)
                label = f"Factor ({var_name}−{pt})"
                note = f"Exact Euclidean division by ({var_name} − {pt}) succeeded (remainder 0)!"
            else:
                new_sub = sp.Add(sp.Mul(lin, q, evaluate=False), r, evaluate=False)
                label = f"Div ({var_name}−{pt})"
                note = f"Remainder r = {r} ≠ 0 — so {pt} is not a root of this expression!"
                note_kind = "warn"
        except Exception as exc:
            raise ValueError(f"Euclidean division requires a polynomial in {var_name}: {exc}")
    elif rule == "derivative_number":
        pt, d = _point_sympy_val(target_str)
        if not pt.is_finite:
            raise ValueError("Derivative number f'(x₀) requires a finite target x₀.")
        n_p, d_p = sp.fraction(sp.together(sub_expr))
        lin = var - pt
        ratio_check = sp.simplify(d_p / lin)
        if ratio_check.is_number and ratio_check != 0:
            try:
                f_candidate = sp.simplify(n_p / ratio_check)
                f_x0 = sp.simplify(f_candidate.subs(var, pt))
                # f(x) - f(x0) has value 0 at x0, so derivative of numerator equals f'(x0)
                if f_x0 == 0 or (hasattr(f_x0, "equals") and f_x0.equals(0)):
                    df_expr = sp.diff(f_candidate, var)
                    val = sp.simplify(df_expr.subs(var, pt))
                    if val.is_finite and val.is_real:
                        new_sub = val
                        label = f"f'({pt}) = {val}"
                        note = f"Recognized derivative number! f'({var_name}) = {df_expr} ⇒ f'({pt}) = {val}."
                    else:
                        raise ValueError("Derivative is not finite at x₀.")
                else:
                    raise ValueError("Numerator does not vanish at x₀.")
            except ValueError:
                raise
            except Exception as exc:
                raise ValueError(f"Could not compute derivative number: {exc}")
        else:
            raise ValueError(f"Not of the form (f({var_name}) − f({pt})) / ({var_name} − {pt}).")
    elif rule == "croissance_comparee":
        pt, d = _point_sympy_val(target_str)
        d_eff = "-" if direction == "MINUS" else ("+" if direction == "PLUS" else d)
        has_exp = sub_expr.has(sp.exp)
        has_log = sub_expr.has(sp.log)
        if not (has_exp or has_log):
            raise ValueError("Growth comparison (التزايد المقارن) applies to exp/ln combined with powers.")
        valid_target = (pt in (sp.oo, -sp.oo)) or (has_log and pt == 0 and d_eff == "+")
        if not valid_target:
            raise ValueError("Growth comparison (التزايد المقارن) applies at ±∞ (or 0⁺ for xᵏ·ln x), not at a generic finite point.")
        from .sandbox import _real_limit

        lim_val = _real_limit(sub_expr, var, pt, d_eff)
        if isinstance(lim_val, (sp.Limit, sp.AccumBounds)) or lim_val.has(sp.nan):
            raise ValueError("Could not verify growth comparison limit here.")
        if lim_val == sp.oo:
            new_sub = sp.oo
            note = "Growth comparison verified: exponential dominates power (→ +∞)!"
        elif lim_val == -sp.oo:
            new_sub = -sp.oo
            note = "Growth comparison verified (→ −∞)!"
        elif lim_val == 0:
            new_sub = sp.Integer(0)
            note = "Growth comparison verified: logarithmic / damped exponential → 0!"
        else:
            new_sub = lim_val
            note = f"Verified limit = {lim_val} by growth comparison / standard forms."
        label = "Croissance Comp. ✓"
    elif rule == "replace":
        new_sub = parse_user_expr(arg_raw, var_name=var_name)
        label = f"→ {arg_raw}"
        note = f"Replaced with {arg_raw}."
    elif rule == "parse_expr":
        parsed = parse_user_expr(arg_raw, var_name=var_name)
        return {
            "status": "ok",
            "new_sub_ast": sympy_to_ast(parsed, id_prefix="u"),
            "label": arg_raw,
            "note": "Parsed expression.",
            "note_kind": "ok",
            "eval_result": "",
        }
    else:
        raise ValueError(f"Unknown local CAS rule: {rule}")

    new_sub_ast = sympy_to_ast(new_sub, id_prefix=f"r{abs(hash((sub_ast.get('id'), rule))) % 900 + 10}")
    return {
        "status": "ok",
        "new_sub_ast": new_sub_ast,
        "label": label,
        "note": note,
        "note_kind": note_kind,
        "eval_result": "",
    }


def classify_indeterminate_form(ast_node: dict[str, Any], var_name: str, target_str: str, direction: str) -> dict[str, Any]:
    """Fast (<10ms) Boss Shield classifier returning indeterminate form code + ready state."""
    var = _VARS.get(var_name, X)
    expr = ast_to_sympy(ast_node, use_real_root=True)
    pt, d = _point_sympy_val(target_str)
    d_eff = "-" if direction == "MINUS" else ("+" if direction == "PLUS" else d)
    near_pts, _ = _sample_points(var_name, target_str, direction)

    def _fast_lim_kind(sub_e: sp.Expr) -> tuple[str, float | None]:
        """Classify sub-expression limit as 'zero' | 'pos_inf' | 'neg_inf' | 'finite' | 'unknown'."""
        try:
            if not sub_e.free_symbols:
                fv = float(sp.N(sub_e))
                if abs(fv) < 1e-10:
                    return ("zero", 0.0)
                return ("finite", fv)
            fn = _fast_compile(sub_e, var)
            # Direct substitution check FIRST for finite targets (instant exact 0/0 & k/0± detection!)
            if pt.is_finite:
                dv_pt = _safe_eval(fn, float(sp.N(pt)))
                if dv_pt is not None:
                    if abs(dv_pt) < 1e-9:
                        return ("zero", 0.0)
                    # Verify continuity via closest near point before declaring finite
                    v_near = _safe_eval(fn, near_pts[-1])
                    if v_near is not None and abs(v_near - dv_pt) / max(1.0, abs(dv_pt)) < 0.15:
                        return ("finite", dv_pt)
            vals = []
            for pv in near_pts:
                v = _safe_eval(fn, pv)
                if v is not None:
                    vals.append(v)
            if len(vals) >= 2:
                last = vals[-1]
                prev = vals[0]
                if abs(last) < 5e-3 and abs(last) <= max(1e-6, abs(prev) * 0.35):
                    return ("zero", 0.0)
                if abs(last) > 1e4 and abs(last) > max(10.0, abs(prev) * 1.8):
                    return ("pos_inf" if last > 0 else "neg_inf", None)
                if abs(last - vals[-2]) / max(1.0, abs(last)) < 0.05:
                    return ("finite", last)
        except Exception:
            pass
        # Quick SymPy fallback on simple atoms only
        try:
            if len(sub_e.atoms()) <= 16:
                r = sp.limit(sub_e, var, pt, d_eff)
                if isinstance(r, sp.AccumBounds):
                    return ("unknown", None)
                if r == 0:
                    return ("zero", 0.0)
                if r == sp.oo:
                    return ("pos_inf", None)
                if r == -sp.oo:
                    return ("neg_inf", None)
                if r.is_real and r.is_finite:
                    return ("finite", float(sp.N(r)))
        except Exception:
            pass
        return ("unknown", None)

    def _out(code: str, label: str, is_indet: bool, is_ready: bool, summary: str, eval_val: str = "") -> dict[str, Any]:
        return {
            "code": code,
            "label": label,
            "form_badge": label,
            "form_status": "indet" if is_indet else ("resolved" if is_ready else ("needs_sign" if code == "NEED_SIGN" else "info")),
            "form_summary": summary,
            "is_indeterminate": is_indet,
            "is_ready": is_ready,
            "eval_value": eval_val,
        }

    # Check if already constant
    if not expr.free_symbols:
        val_txt = str(sp.simplify(expr)).replace("oo", "∞")
        return _out("READY", f"✓ {val_txt}", False, True, f"Resolved! Value is {val_txt}.", val_txt)

    # Unwrap outer Group / Neg so -(x^2-4)/(x-2), -1/(x-2)^2, -(a-b), -x*ln(x) classify accurately!
    core_ast = ast_node
    while core_ast.get("type") in ("Group", "Neg"):
        core_ast = core_ast["inner"] if core_ast.get("type") == "Group" else core_ast["child"]

    # Check top-level AST Frac directly (preserves student's exact top/bottom before SymPy cancels!)
    if core_ast.get("type") == "Frac":
        n_ast = core_ast["num"]
        d_ast = core_ast["den"]
        ne = ast_to_sympy(n_ast, use_real_root=True)
        de = ast_to_sympy(d_ast, use_real_root=True)
        nk, nv = _fast_lim_kind(ne)
        dk, dv = _fast_lim_kind(de)
        if nk == "zero" and dk == "zero":
            return _out("0/0", "0 / 0", True, False, "Boss Shield active: 0/0! Factor, Conjugate, or Cancel to shatter it.")
        if nk in ("pos_inf", "neg_inf") and dk in ("pos_inf", "neg_inf"):
            return _out("oo/oo", "∞ / ∞", True, False, "Boss Shield active: ∞/∞! Pull out dominant terms and cancel.")
        if nk in ("finite", "pos_inf", "neg_inf") and dk == "zero":
            return _out("NEED_SIGN", "k / 0±", False, False, "Shield cleared! Check denominator sign (0+ or 0−) with Evaluate.")
        if nk == "zero" and dk in ("finite", "pos_inf", "neg_inf"):
            return _out("READY", "Ready ✓ (0)", False, True, "Shield shattered! Numerator → 0, denominator nonzero → limit is 0.", "0")
        if nk == "finite" and dk == "finite" and nv is not None and dv is not None and abs(dv) > 1e-8:
            sign_mult = -1.0 if ast_node.get("type") == "Neg" else 1.0
            approx = sign_mult * (nv / dv)
            return _out("READY", "Ready ✓", False, True, f"Shield shattered! Direct substitution works (≈ {approx:.4g}). Tap Evaluate!", f"{approx:.4g}")

    # Check top-level Add for oo - oo
    if core_ast.get("type") == "Add":
        has_p = has_n = False
        for st in core_ast.get("terms", []):
            te = ast_to_sympy(st["expr"], use_real_root=True)
            if st.get("sign") == "MINUS":
                te = -te
            tk, _ = _fast_lim_kind(te)
            if tk == "pos_inf":
                has_p = True
            elif tk == "neg_inf":
                has_n = True
        if has_p and has_n:
            return _out("oo-oo", "∞ − ∞", True, False, "Boss Shield active: ∞ − ∞! Try Conjugate, Dominant Term, or ±Pivot.")

    # Check top-level Mul for 0 * oo
    if core_ast.get("type") == "Mul":
        kinds = [_fast_lim_kind(ast_to_sympy(f, use_real_root=True))[0] for f in core_ast.get("factors", [])]
        if "zero" in kinds and any(k in ("pos_inf", "neg_inf") for k in kinds):
            return _out("0*oo", "0 · ∞", True, False, "Boss Shield active: 0 · ∞! Rewrite as a fraction or substitute t.")

    # Check for bounded oscillating terms (sin(u)/cos(u) with |u| -> ∞, or (-1)^n) that require Squeeze Theorem!
    def _needs_squeeze_theorem(e: sp.Expr) -> bool:
        for fn in e.atoms(sp.sin, sp.cos):
            u = fn.args[0]
            if not u.free_symbols:
                continue
            # Quick numeric check for |u| -> oo near target
            try:
                ufn = _fast_compile(u, var)
                u_vals = []
                for pv in near_pts:
                    uv = _safe_eval(ufn, pv)
                    if uv is not None:
                        u_vals.append(abs(uv))
                if len(u_vals) >= 2 and u_vals[-1] > 15.0 and u_vals[-1] > u_vals[0] * 1.4:
                    return True
            except Exception:
                pass
            if u.has(sp.Pow):
                uk, _ = _fast_lim_kind(u)
                if uk in ("pos_inf", "neg_inf"):
                    return True
        if var == N and pt == sp.oo:
            for p_node in e.atoms(sp.Pow):
                if p_node.exp.has(N) and p_node.base.is_number and p_node.base.is_real:
                    try:
                        if float(sp.N(p_node.base)) < 0:
                            return True
                    except Exception:
                        pass
        return False

    if _needs_squeeze_theorem(expr):
        return _out(
            "NEED_SQUEEZE",
            "Squeeze",
            False,
            False,
            "Bounded oscillation detected! Prove the limit using the Squeeze Theorem: g(x) ≤ f(x) ≤ h(x).",
        )

    # Fallback: check overall fast limit convergence
    fk, fv = _fast_lim_kind(expr)
    if fk == "zero":
        return _out("READY", "Ready ✓ (0)", False, True, "Direct evaluation ready (limit → 0).", "0")
    if fk == "finite" and fv is not None:
        return _out("READY", "Ready ✓", False, True, f"Direct evaluation ready (≈ {fv:.4g}). Tap Evaluate to confirm!", f"{fv:.4g}")
    if fk in ("pos_inf", "neg_inf"):
        sym_inf = "+∞" if fk == "pos_inf" else "−∞"
        return _out("READY", f"Ready ✓ ({sym_inf})", False, True, f"Direct evaluation ready ({sym_inf}).", sym_inf)

    return _out("ACTIVE", "Active", False, False, "Keep sculpting the expression — drag, tap, or evaluate anytime.")


def diagnose_form_ast(ast_node: dict[str, Any], var_name: str, target_str: str, direction: str) -> dict[str, Any]:
    """Quick X-ray form diagnosis & Boss Shield state for Kotlin AST (<10ms)."""
    return classify_indeterminate_form(ast_node, var_name, target_str, direction)


# ==================== DESKTOP SANDBOX SUPERPOWERS ====================

def _fmt_short(val: float) -> str:
    if abs(val) < 1e-10:
        return "0"
    if abs(val) >= 1e5 or (0 < abs(val) < 1e-3):
        return f"{val:.3e}"
    return f"{val:.5g}"


def _classify_behavior(vals: list[float]) -> tuple[str, str]:
    """Classify local node values as concise arrow hint + semantic kind."""
    if not vals:
        return ("undef", "warn")
    last = vals[-1]
    prev = vals[0]
    # Check oscillation (sign flipping or non-converging spread near target)
    if len(vals) >= 4:
        spread = max(vals[-4:]) - min(vals[-4:])
        signs = {1 if v > 1e-6 else (-1 if v < -1e-6 else 0) for v in vals[-4:]}
        if spread > 0.25 and abs(last) < 1e3 and (1 in signs and -1 in signs):
            if abs(max(vals[-4:], key=abs)) < max(0.05, abs(prev) * 0.45):
                return ("→ 0 (osc)", "zero")
            return ("osc", "osc")
    if abs(last) < 1e-3 and abs(last) <= max(1e-7, abs(prev) * 0.55):
        if last > 1e-11:
            return ("→ 0⁺", "zero")
        if last < -1e-11:
            return ("→ 0⁻", "zero")
        return ("→ 0", "zero")
    if abs(last) > 5e3 and abs(last) > max(15.0, abs(prev) * 1.4):
        return ("→ +∞" if last > 0 else "→ −∞", "inf")
    if len(vals) >= 2 and abs(last - vals[-2]) / max(1.0, abs(last)) < 0.08:
        return (f"→ {_fmt_short(last)}", "finite")
    return (f"≈ {_fmt_short(last)}", "info")


def probe_node_values(
    ast_node: dict[str, Any],
    var_name: str,
    target_str: str,
    direction: str = "BOTH",
    max_nodes: int = 80,
) -> dict[str, dict[str, str]]:
    """Fast (<15ms) Hover X-Ray probe returning { nodeId: { text, kind } } for every node."""
    var = _VARS.get(var_name, X)
    near_pts, _ = _sample_points(var_name, target_str, direction)
    # Use a denser monotone approach sequence for crisp 0+/0-/oscillation detection
    t_low = target_str.replace("−", "-").strip().lower()
    if var_name == "n":
        pts = [20.0, 45.0, 90.0, 180.0, 360.0]
    elif t_low in ("+oo", "oo", "∞", "+∞"):
        pts = [12.0, 30.0, 80.0, 220.0, 600.0]
    elif t_low in ("-oo", "-∞"):
        pts = [-12.0, -30.0, -80.0, -220.0, -600.0]
    else:
        pts = near_pts

    out: dict[str, dict[str, str]] = {}
    count = [0]

    def _walk(node: dict[str, Any]) -> None:
        if count[0] >= max_nodes:
            return
        nid = str(node.get("id") or "")
        ntype = node.get("type")
        if nid:
            count[0] += 1
            try:
                sub_e = ast_to_sympy(node, use_real_root=True)
                if not sub_e.free_symbols:
                    fv = float(sp.N(sub_e))
                    if math.isfinite(fv):
                        out[nid] = {"text": f"= {_fmt_short(fv)}", "kind": "const"}
                    else:
                        out[nid] = {"text": str(sub_e).replace("oo", "∞"), "kind": "inf"}
                else:
                    fn = _fast_compile(sub_e, var)
                    vals = []
                    for pv in pts:
                        v = _safe_eval(fn, pv)
                        if v is not None:
                            vals.append(v)
                    txt, kind = _classify_behavior(vals)
                    out[nid] = {"text": txt, "kind": kind}
            except Exception:
                pass
        if ntype == "Neg":
            _walk(node["child"])
        elif ntype == "Group":
            _walk(node["inner"])
        elif ntype == "Add":
            for st in node.get("terms", []):
                _walk(st["expr"])
        elif ntype == "Mul":
            for f in node.get("factors", []):
                _walk(f)
        elif ntype == "Frac":
            _walk(node["num"])
            _walk(node["den"])
        elif ntype == "Pow":
            _walk(node["base"])
            _walk(node["exp"])
        elif ntype == "Root":
            _walk(node["radicand"])
            if node.get("index"):
                _walk(node["index"])
        elif ntype == "Func":
            for a in node.get("args", []):
                _walk(a)

    _walk(ast_node)
    return out


def _robust_y_bounds(ys: list[float], limit_y: float | None = None) -> tuple[float, float]:
    """Percentile-based y bounds so vertical asymptotes never flatten the visible curve."""
    clean = sorted(y for y in ys if y is not None and math.isfinite(y))
    if limit_y is not None and math.isfinite(limit_y):
        clean.append(limit_y)
    if not clean:
        return (-2.0, 2.0)
    n = len(clean)
    lo_idx = max(0, int(n * 0.06))
    hi_idx = min(n - 1, int(n * 0.94))
    y_lo = clean[lo_idx]
    y_hi = clean[hi_idx]
    if abs(y_hi - y_lo) < 1e-4:
        return (y_lo - 1.5, y_hi + 1.5)
    pad = (y_hi - y_lo) * 0.22
    # Cap extreme vertical spans
    y_lo = max(y_lo - pad, -1e5)
    y_hi = min(y_hi + pad, 1e5)
    return (y_lo, y_hi)


def compute_microscope_data(
    orig_ast: dict[str, Any],
    curr_ast: dict[str, Any],
    var_name: str,
    target_str: str,
    direction: str = "BOTH",
    lower_raw: str = "",
    upper_raw: str = "",
) -> dict[str, Any]:
    """Compute live approach table + 120-point Canvas2D plot + optional squeeze curves."""
    from .sandbox import parse_user_expr

    var = _VARS.get(var_name, X)
    t_low = target_str.replace("−", "-").strip().lower()
    is_pos_inf = var_name == "n" or t_low in ("+oo", "oo", "∞", "+∞")
    is_neg_inf = t_low in ("-oo", "-∞")

    f_orig = _fast_compile(ast_to_sympy(orig_ast, use_real_root=True), var)
    f_curr = _fast_compile(ast_to_sympy(curr_ast, use_real_root=True), var)

    f_low = f_high = None
    if lower_raw.strip():
        try:
            f_low = _fast_compile(parse_user_expr(lower_raw, var_name=var_name), var)
        except Exception:
            f_low = None
    if upper_raw.strip():
        try:
            f_high = _fast_compile(parse_user_expr(upper_raw, var_name=var_name), var)
        except Exception:
            f_high = None

    # 1. Build 6-row approach table
    if var_name == "n":
        t_xs = [5.0, 10.0, 25.0, 50.0, 100.0, 250.0]
        x_min, x_max, x0_marker = 1.0, 60.0, None
    elif is_pos_inf:
        t_xs = [5.0, 15.0, 50.0, 150.0, 500.0, 1500.0]
        x_min, x_max, x0_marker = 1.0, 45.0, None
    elif is_neg_inf:
        t_xs = [-5.0, -15.0, -50.0, -150.0, -500.0, -1500.0]
        x_min, x_max, x0_marker = -45.0, -1.0, None
    else:
        try:
            x0 = float(sp.N(sp.sympify(t_low.replace("π", "pi"))))
        except Exception:
            x0 = 0.0
        eps_seq = [0.5, 0.1, 0.05, 0.01, 0.002, 0.0005]
        if direction == "MINUS":
            t_xs = [x0 - e for e in eps_seq]
            x_min, x_max = x0 - 2.4, x0 + 0.4
        elif direction == "PLUS":
            t_xs = [x0 + e for e in eps_seq]
            x_min, x_max = x0 - 0.4, x0 + 2.4
        else:
            t_xs = [x0 - 0.1, x0 + 0.1, x0 - 0.01, x0 + 0.01, x0 - 0.001, x0 + 0.001]
            x_min, x_max = x0 - 2.0, x0 + 2.0
        x0_marker = x0

    table = []
    for xv in t_xs:
        vo = _safe_eval(f_orig, xv)
        vc = _safe_eval(f_curr, xv)
        vl = _safe_eval(f_low, xv) if f_low else None
        vh = _safe_eval(f_high, xv) if f_high else None
        rel = None
        if vo is not None and vc is not None:
            rel = abs(vo - vc) / max(1.0, abs(vo), abs(vc))
        table.append({
            "x": _fmt_short(xv),
            "x_num": xv,
            "orig": _fmt_short(vo) if vo is not None else "—",
            "curr": _fmt_short(vc) if vc is not None else "—",
            "low": _fmt_short(vl) if vl is not None else None,
            "high": _fmt_short(vh) if vh is not None else None,
            "match": (rel is not None and rel < 1e-4),
            "rel_err": round(rel, 6) if rel is not None else None,
        })

    # 2. Sample 120 curve points
    samples = 120 if var_name != "n" else 50
    plot_points = []
    all_ys: list[float] = []
    for i in range(samples):
        if var_name == "n":
            xv = float(i + 1)
        else:
            xv = x_min + (x_max - x_min) * (i / (samples - 1))
            # Avoid exact singularity landing dead-on x0
            if x0_marker is not None and abs(xv - x0_marker) < (x_max - x_min) * 0.004:
                continue
        vo = _safe_eval(f_orig, xv)
        vc = _safe_eval(f_curr, xv)
        vl = _safe_eval(f_low, xv) if f_low else None
        vh = _safe_eval(f_high, xv) if f_high else None
        if vo is not None and abs(vo) < 1e6:
            all_ys.append(vo)
        if vc is not None and abs(vc) < 1e6:
            all_ys.append(vc)
        if vl is not None and abs(vl) < 1e6:
            all_ys.append(vl)
        if vh is not None and abs(vh) < 1e6:
            all_ys.append(vh)
        plot_points.append({
            "x": xv,
            "orig": vo if (vo is not None and abs(vo) < 1e6) else None,
            "curr": vc if (vc is not None and abs(vc) < 1e6) else None,
            "low": vl if (vl is not None and abs(vl) < 1e6) else None,
            "high": vh if (vh is not None and abs(vh) < 1e6) else None,
        })

    # Estimate horizontal limit marker if finite
    limit_y: float | None = None
    try:
        ev = _safe_eval(f_curr, t_xs[-1])
        ev_prev = _safe_eval(f_curr, t_xs[-2])
        if ev is not None and ev_prev is not None and abs(ev) < 1e4 and abs(ev - ev_prev) < 0.05 * max(1.0, abs(ev)):
            limit_y = ev
    except Exception:
        limit_y = None

    y_min, y_max = _robust_y_bounds(all_ys, limit_y)
    return {
        "table": table,
        "plot": {
            "points": plot_points,
            "x_min": x_min,
            "x_max": x_max,
            "y_min": y_min,
            "y_max": y_max,
            "x0_marker": x0_marker,
            "limit_y": limit_y,
            "is_discrete": var_name == "n",
        },
    }


def verify_squeeze_bounds(
    curr_ast: dict[str, Any],
    lower_raw: str,
    upper_raw: str,
    var_name: str,
    target_str: str,
    direction: str = "BOTH",
) -> dict[str, Any]:
    """Verify g(x) <= f(x) <= h(x) numerically AND compute exact SymPy real limits of g & h."""
    from .sandbox import _real_limit, parse_user_expr

    var = _VARS.get(var_name, X)
    if not lower_raw.strip() or not upper_raw.strip():
        return {
            "valid_inequality": False,
            "shattered": False,
            "lim_lower": "",
            "lim_upper": "",
            "limit_value": "",
            "note": "Enter both lower bound g(x) and upper bound h(x).",
        }
    f_expr = ast_to_sympy(curr_ast, use_real_root=True)
    g_expr = parse_user_expr(lower_raw, var_name=var_name)
    h_expr = parse_user_expr(upper_raw, var_name=var_name)

    ff = _fast_compile(f_expr, var)
    fg = _fast_compile(g_expr, var)
    fh = _fast_compile(h_expr, var)

    near_pts, mid_pts = _sample_points(var_name, target_str, direction)
    # Dense verification points near target
    sample_xs = near_pts + mid_pts
    violations = []
    checked = 0
    for xv in sample_xs:
        vf = _safe_eval(ff, xv)
        vg = _safe_eval(fg, xv)
        vh = _safe_eval(fh, xv)
        if vf is None or vg is None or vh is None:
            continue
        checked += 1
        tol = 1e-6 * max(1.0, abs(vf), abs(vg), abs(vh))
        if vg - tol > vf or vf > vh + tol:
            violations.append(f"At {var_name}={_fmt_short(xv)}: g={_fmt_short(vg)}, f={_fmt_short(vf)}, h={_fmt_short(vh)}")

    valid_ineq = checked >= 3 and len(violations) == 0

    pt, d = _point_sympy_val(target_str)
    d_eff = "-" if direction == "MINUS" else ("+" if direction == "PLUS" else d)
    try:
        lim_g = _real_limit(g_expr, var, pt, d_eff)
        lim_h = _real_limit(h_expr, var, pt, d_eff)
    except Exception as exc:
        return {
            "valid_inequality": valid_ineq,
            "shattered": False,
            "lim_lower": "?",
            "lim_upper": "?",
            "limit_value": "",
            "note": f"Could not compute bound limits: {exc}",
        }

    lg_txt = str(lim_g).replace("oo", "∞")
    lh_txt = str(lim_h).replace("oo", "∞")
    same_lim = False
    try:
        same_lim = (lim_g == lim_h) or (
            not isinstance(lim_g, (sp.Limit, sp.AccumBounds))
            and not isinstance(lim_h, (sp.Limit, sp.AccumBounds))
            and sp.simplify(lim_g - lim_h) == 0
        )
    except Exception:
        same_lim = str(lim_g) == str(lim_h)

    shattered = bool(valid_ineq and same_lim and not isinstance(lim_g, (sp.Limit, sp.AccumBounds)))
    if shattered:
        note = f"Squeeze Theorem verified! g ≤ f ≤ h and lim g = lim h = {lg_txt} ⇒ lim f = {lg_txt}."
    elif not valid_ineq:
        v_msg = violations[0] if violations else "Could not verify enough real domain points."
        note = f"Inequality g ≤ f ≤ h violated! {v_msg}"
    else:
        note = f"Bounds valid near target, but lim g = {lg_txt} ≠ lim h = {lh_txt}. Tighten the bounds!"

    return {
        "valid_inequality": valid_ineq,
        "shattered": shattered,
        "lim_lower": lg_txt,
        "lim_upper": lh_txt,
        "limit_value": lg_txt if shattered else "",
        "note": note,
        "checked_points": checked,
    }
