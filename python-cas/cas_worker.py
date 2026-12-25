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


def _extract_meta_for_seed(seed: str, fallback_tech: str, fallback_diff: int) -> dict[str, Any]:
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
                    clean_hints.append(str(h.get("ar") or h.get("en") or h.get("fr") or ""))
                else:
                    clean_hints.append(str(h))
            meta["strategy_hints"] = [x for x in clean_hints if x]
            raw_trap = strat.get("trap_alert") or ""
            if isinstance(raw_trap, dict):
                meta["trap_alert"] = str(raw_trap.get("ar") or raw_trap.get("en") or raw_trap.get("fr") or "")
            else:
                meta["trap_alert"] = str(raw_trap)
        except Exception:
            pass
    return meta


def dispatch_rpc(method: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    p = params or {}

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
        shield = classify_indeterminate_form(ast_state["body"], ast_state["variable"], t_str, ast_state["dir"])
        options = get_sandbox_options(st)
        meta = _extract_meta_for_seed(sess["seed"], sess["technique"], int(sess["difficulty"]))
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
        shield = classify_indeterminate_form(ast_state["body"], ast_state["variable"], t_str, ast_state["dir"])
        options = get_sandbox_options(st)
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
        return {"ok": True, "options": get_sandbox_options(st)}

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
        return {"ok": True, "oracle": res}

    if method == "classify_shield":
        res = classify_indeterminate_form(
            p["ast"],
            str(p.get("var_name") or "x"),
            str(p.get("target_str") or "0"),
            str(p.get("direction") or "BOTH"),
        )
        return {"ok": True, "shield": res}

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
        shield = classify_indeterminate_form(new_ast_state["body"], new_ast_state["variable"], new_t_str, new_ast_state["dir"])
        oracle = verify_step_oracle(
            orig_ast,
            new_ast_state["body"],
            new_ast_state["variable"],
            new_t_str,
            new_ast_state["dir"],
            is_coord_sub=is_coord_sub,
        )
        options = get_sandbox_options(new_st)
        return {
            "ok": True,
            "astState": new_ast_state,
            "shield": shield,
            "oracle": oracle,
            "options": options,
            "label": str(new_st.get("action_label") or action),
            "note": str(new_st.get("note") or ""),
            "note_kind": str(new_st.get("note_kind") or "info"),
            "is_coord_sub": is_coord_sub,
        }

    if method == "evaluate_limit":
        ast_node = p["ast"]
        var_name = str(p.get("var_name") or "x")
        target_str = str(p.get("target_str") or "0")
        direction = str(p.get("direction") or "BOTH")
        var = sp.Symbol("n", integer=True, positive=True) if var_name == "n" else (
            sp.Symbol("t", real=True) if var_name == "t" else sp.Symbol("x", real=True)
        )
        expr = _eval_clean(ast_to_sympy(ast_node, use_real_root=False))
        t_low = target_str.replace("−", "-").strip().lower()
        if t_low in ("+oo", "oo", "∞", "+∞"):
            pt_kind, pt_sym, side = "+oo", "+oo", "+oo"
        elif t_low in ("-oo", "-∞"):
            pt_kind, pt_sym, side = "-oo", "-oo", "-oo"
        else:
            pt_kind, pt_sym = "finite", target_str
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
                "note": f"One-sided limits differ: left = {_format_limit_plain(ll)}, right = {_format_limit_plain(lr)}.",
            }
        val = _real_limit(expr, var, pt, d if d in ("+", "-") else "+")
        if isinstance(val, sp.AccumBounds):
            return {
                "ok": True,
                "value": "oscillates",
                "latex": rf"\left[{_format_limit_tex(val.min)},\; {_format_limit_tex(val.max)}\right]",
                "shattered": False,
                "one_sided": False,
                "note": "Oscillating bounds detected! Use the Squeeze Theorem sandbox g(x) ≤ f(x) ≤ h(x) to resolve it.",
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
                steps = [
                    {
                        "title": s.title_ar or s.title_en,
                        "explanation": s.explanation_ar or s.explanation_en,
                        "latex": s.math_latex,
                    }
                    for s in (ex.steps or [])
                ]
                raw_trap = (ex.strategy or {}).get("trap_alert", "")
                trap_txt = (
                    str(raw_trap.get("ar") or raw_trap.get("en") or raw_trap.get("fr") or "")
                    if isinstance(raw_trap, dict)
                    else str(raw_trap or "")
                )
                return {
                    "ok": True,
                    "answer_latex": ex.answer_latex,
                    "trap_alert": trap_txt,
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
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
            try:
                req = json.loads(raw)
                method = str(req.get("method") or "")
                params = req.get("params") or {}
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
