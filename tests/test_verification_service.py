import importlib.util
import pathlib
import sys
import unittest
import sympy

spec = importlib.util.spec_from_file_location("sat_verifier", pathlib.Path(__file__).parents[1] / "verification-service" / "app.py")
verifier = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = verifier
spec.loader.exec_module(verifier)

class VerificationServiceTests(unittest.TestCase):
    def test_actual_sample_verification(self):
        results = verifier.verify_items(verifier.SAMPLE_ITEMS)
        self.assertEqual([r["pass"] for r in results], [True, True, False])

    def test_safe_arithmetic(self):
        x = sympy.Symbol("x")
        self.assertEqual(verifier._safe_math("8x + 2", {"x": x}), 8*x + 2)
        for expression in ["x.real", "__import__('os')", "[x]", "lambda: x", "x**10000"]:
            with self.assertRaises((ValueError, SyntaxError)):
                verifier._safe_math(expression, {"x": x})

if __name__ == "__main__":
    unittest.main()
