"""Comprehensive unit tests for Euler Forge CAS worker & desktop superpowers."""

from __future__ import annotations

import unittest

from cas_worker import SANDBOX_TECHNIQUES, dispatch_rpc


class TestCasWorker(unittest.TestCase):
    def test_ping(self) -> None:
        r = dispatch_rpc("ping")
        self.assertTrue(r["ok"])
        self.assertEqual(r["engine"], "euler-cas")

    def test_all_nine_techniques_generate(self) -> None:
        for tech in SANDBOX_TECHNIQUES:
            r = dispatch_rpc("create_session", {"technique": tech, "difficulty": 1})
            self.assertTrue(r["ok"], f"Failed for {tech}: {r}")
            self.assertIn("astState", r)
            self.assertIn("body", r["astState"])
            self.assertIn("shield", r)
            self.assertIn("options", r)

    def test_custom_limit_and_microscope(self) -> None:
        r = dispatch_rpc(
            "create_custom_session",
            {"expr_raw": "(x^2 - 4)/(x - 2)", "var_name": "x", "point_raw": "2", "side": "both"},
        )
        self.assertTrue(r["ok"])
        self.assertEqual(r["shield"]["code"], "0/0")
        body = r["astState"]["body"]

        mic = dispatch_rpc(
            "microscope",
            {
                "orig_ast": body,
                "curr_ast": body,
                "var_name": "x",
                "target_str": "2",
                "direction": "BOTH",
            },
        )
        self.assertTrue(mic["ok"])
        self.assertEqual(len(mic["table"]), 6)
        self.assertGreater(len(mic["plot"]["points"]), 40)

        ev = dispatch_rpc(
            "evaluate_limit",
            {"ast": body, "var_name": "x", "target_str": "2", "direction": "BOTH"},
        )
        self.assertTrue(ev["ok"])
        self.assertTrue(ev["shattered"])
        self.assertEqual(ev["value"], "4")

    def test_sign_trap_at_minus_infinity(self) -> None:
        a = dispatch_rpc("parse_expr", {"raw": "sqrt(x^2)", "var_name": "x"})["ast"]
        b_wrong = dispatch_rpc("parse_expr", {"raw": "x", "var_name": "x"})["ast"]
        b_right = dispatch_rpc("parse_expr", {"raw": "-x", "var_name": "x"})["ast"]

        v_wrong = dispatch_rpc(
            "verify_oracle",
            {"ast_a": a, "ast_b": b_wrong, "var_name": "x", "target_str": "-oo", "direction": "BOTH"},
        )["oracle"]
        self.assertEqual(v_wrong["status"], "SIGN_TRAP")

        v_right = dispatch_rpc(
            "verify_oracle",
            {"ast_a": a, "ast_b": b_right, "var_name": "x", "target_str": "-oo", "direction": "BOTH"},
        )["oracle"]
        self.assertEqual(v_right["status"], "POINTWISE_EXACT")

    def test_squeeze_theorem(self) -> None:
        f_ast = dispatch_rpc("parse_expr", {"raw": "x*sin(1/x)", "var_name": "x"})["ast"]
        sq_ok = dispatch_rpc(
            "verify_squeeze",
            {
                "curr_ast": f_ast,
                "lower_raw": "-abs(x)",
                "upper_raw": "abs(x)",
                "var_name": "x",
                "target_str": "0",
                "direction": "BOTH",
            },
        )
        self.assertTrue(sq_ok["ok"])
        self.assertTrue(sq_ok["valid_inequality"])
        self.assertTrue(sq_ok["shattered"])
        self.assertEqual(sq_ok["limit_value"], "0")

        sq_bad = dispatch_rpc(
            "verify_squeeze",
            {
                "curr_ast": f_ast,
                "lower_raw": "1",
                "upper_raw": "2",
                "var_name": "x",
                "target_str": "0",
                "direction": "BOTH",
            },
        )
        self.assertFalse(sq_bad["valid_inequality"])
        self.assertFalse(sq_bad["shattered"])

    def test_hover_probe(self) -> None:
        f_ast = dispatch_rpc("parse_expr", {"raw": "sin(x)/x", "var_name": "x"})["ast"]
        pr = dispatch_rpc("probe_nodes", {"ast": f_ast, "var_name": "x", "target_str": "0", "direction": "BOTH"})
        self.assertTrue(pr["ok"])
        self.assertGreater(len(pr["probes"]), 0)
        root_probe = pr["probes"][f_ast["id"]]
        self.assertIn("1", root_probe["text"])

    def test_derivative_number_and_extra_rules(self) -> None:
        # (sin(x) - sin(0))/(x - 0) at x -> 0 => derivative number = cos(0) = 1
        d_ast = dispatch_rpc("parse_expr", {"raw": "sin(x)/x", "var_name": "x"})["ast"]
        tr = dispatch_rpc(
            "transform_local",
            {
                "full_ast": d_ast,
                "sub_ast": d_ast,
                "rule": "derivative_number",
                "var_name": "x",
                "target_str": "0",
                "direction": "BOTH",
            },
        )
        self.assertTrue(tr["ok"])
        self.assertEqual(tr["result"]["new_sub_ast"]["value"], "1")

        # factor_root_x0 on x^2 - 4 at x0=2
        p_ast = dispatch_rpc("parse_expr", {"raw": "x^2 - 4", "var_name": "x"})["ast"]
        fr = dispatch_rpc(
            "transform_local",
            {
                "full_ast": p_ast,
                "sub_ast": p_ast,
                "rule": "factor_root_x0",
                "var_name": "x",
                "target_str": "2",
                "direction": "BOTH",
            },
        )
        self.assertTrue(fr["ok"])
        self.assertEqual(fr["result"]["note_kind"], "ok")

        # double_angle_sin on sin(2*x)
        s_ast = dispatch_rpc("parse_expr", {"raw": "sin(2*x)", "var_name": "x"})["ast"]
        da = dispatch_rpc(
            "transform_local",
            {
                "full_ast": s_ast,
                "sub_ast": s_ast,
                "rule": "double_angle_sin",
                "var_name": "x",
                "target_str": "0",
                "direction": "BOTH",
            },
        )
        self.assertTrue(da["ok"])

        # croissance_comparee on exp(x)/x^2 at +oo
        g_ast = dispatch_rpc("parse_expr", {"raw": "exp(x)/x^2", "var_name": "x"})["ast"]
        cc = dispatch_rpc(
            "transform_local",
            {
                "full_ast": g_ast,
                "sub_ast": g_ast,
                "rule": "croissance_comparee",
                "var_name": "x",
                "target_str": "+oo",
                "direction": "BOTH",
            },
        )
        self.assertTrue(cc["ok"])
        self.assertEqual(cc["result"]["new_sub_ast"]["name"], "+oo")

    def test_global_action_and_reveal(self) -> None:
        r = dispatch_rpc("create_session", {"technique": "poly_factor", "difficulty": 1})
        st = r["astState"]
        target_s = "+oo" if st["target"].get("name") == "+oo" else ("-oo" if st["target"].get("name") == "-oo" else str(st["target"].get("value", "0")))
        act = dispatch_rpc(
            "apply_global_action",
            {
                "ast": st["body"],
                "action": "factor",
                "scope": "whole",
                "option_id": "full_factor",
                "payload": {},
                "var_name": st["variable"],
                "target_str": target_s,
                "direction": st["dir"],
            },
        )
        self.assertTrue(act["ok"])
        self.assertIn("astState", act)
        self.assertIn("oracle", act)

        rev = dispatch_rpc(
            "reveal_solution",
            {
                "seed": r["meta"]["seed"],
                "ast": st["body"],
                "var_name": st["variable"],
                "target_str": target_s,
                "direction": st["dir"],
            },
        )
        self.assertTrue(rev["ok"])
        self.assertTrue(rev["answer_latex"])

    def test_v11_localization_sign_study_and_audit(self) -> None:
        # Arabic hints & options localization
        r_ar = dispatch_rpc("create_session", {"technique": "poly_factor", "difficulty": 1, "lang": "ar"})
        self.assertTrue(r_ar["ok"])
        self.assertTrue(r_ar["meta"]["strategy_hints"])
        self.assertIn("الفحص الأول", r_ar["meta"]["strategy_hints"][0])
        self.assertIn("تعميل", r_ar["options"]["factor_options"][0]["label"])

        # Sign study for k/0±: 1/(x-2) at x -> 2 (split: left -oo, right +oo)
        s_cust = dispatch_rpc(
            "create_custom_session",
            {"expr_raw": "1/(x - 2)", "var_name": "x", "point_raw": "2", "side": "both", "lang": "ar"},
        )
        body = s_cust["astState"]["body"]
        self.assertEqual(s_cust["shield"]["code"], "NEED_SIGN")

        info = dispatch_rpc("sign_study_info", {"ast": body, "var_name": "x", "target_str": "2", "direction": "BOTH", "lang": "ar"})
        self.assertTrue(info["ok"])
        self.assertEqual(info["signStudy"]["den_sign_left"], "0-")
        self.assertEqual(info["signStudy"]["den_sign_right"], "0+")
        self.assertEqual(info["signStudy"]["expected_final"], "split")

        bad = dispatch_rpc(
            "verify_sign_study",
            {"ast": body, "var_name": "x", "target_str": "2", "direction": "BOTH", "chosen_den": "0+", "chosen_final": "+oo", "lang": "ar"},
        )
        self.assertFalse(bad["passed"])

        good = dispatch_rpc(
            "verify_sign_study",
            {"ast": body, "var_name": "x", "target_str": "2", "direction": "BOTH", "chosen_den": "split", "chosen_final": "split", "lang": "ar"},
        )
        self.assertTrue(good["passed"])

        # Audit blocks indeterminate 0/0 in strict mode
        z_cust = dispatch_rpc(
            "create_custom_session",
            {"expr_raw": "(x^2 - 4)/(x - 2)", "var_name": "x", "point_raw": "2", "side": "both", "lang": "ar"},
        )
        aud_block = dispatch_rpc(
            "audit_proof",
            {
                "steps": [{"label": "Start", "guards": [], "oracle": None}],
                "curr_ast": z_cust["astState"]["body"],
                "var_name": "x",
                "target_str": "2",
                "direction": "BOTH",
                "initial_indet_code": "0/0",
                "sign_study_passed": False,
                "squeeze_passed": False,
                "lang": "ar",
            },
        )["audit"]
        self.assertFalse(aud_block["can_shatter_strict"])
        self.assertLess(aud_block["score_20"], 20)

        # Audit allows shattered resolved expression with guard -> 20/20
        res_ast = dispatch_rpc("parse_expr", {"raw": "x + 2", "var_name": "x"})["ast"]
        aud_ok = dispatch_rpc(
            "audit_proof",
            {
                "steps": [{"label": "Cancel", "guards": ["x-2≠0"], "oracle": {"status": "POINTWISE_EXACT"}}],
                "curr_ast": res_ast,
                "var_name": "x",
                "target_str": "2",
                "direction": "BOTH",
                "initial_indet_code": "0/0",
                "sign_study_passed": False,
                "squeeze_passed": False,
                "lang": "ar",
            },
        )["audit"]
        self.assertTrue(aud_ok["can_shatter_strict"])
        self.assertEqual(aud_ok["score_20"], 20)
        self.assertGreaterEqual(len(aud_ok["justifications_ar"]), 2)


if __name__ == "__main__":
    unittest.main()
