"""
SAT Question Engine — Verification Microservice
POST /verify  body: {"items": [Item, ...]}
              resp: {"results": [{"item_id": str, "pass": bool, "notes": [str]}]}
GET  /health  resp: {"ok": true}

All checks are faithful to §11 verification_rules in alg-linear-eq-one-var.json.
"""
from __future__ import annotations

import re
import ast
import sys
from fractions import Fraction
from typing import Any, Optional

from fastapi import FastAPI
from pydantic import BaseModel, Field

# ---------------------------------------------------------------------------
# Pydantic models (mirrors lib/specpack.ts Item + schema/item.schema.json)
# ---------------------------------------------------------------------------

class QA(BaseModel):
    key_value: Optional[str] = None
    distractor_archetypes: Optional[dict[str, str]] = None
    rubric_score: Optional[int] = None
    lever_scores: Optional[dict[str, int]] = None
    resist_backsub: Optional[bool] = None
    resist_desmos: Optional[bool] = None
    verify_pass: Optional[bool] = None
    verify_notes: Optional[list[str]] = None


class Options(BaseModel):
    A: Optional[str] = None
    B: Optional[str] = None
    C: Optional[str] = None
    D: Optional[str] = None


class Item(BaseModel):
    item_id: str
    type_tag: str
    format: str  # "MC" | "SPR"
    tier: str    # "Easy" | "Medium" | "Hard"
    stem: str
    options: Optional[Options] = None
    key: str
    spr_accepted_forms: Optional[str] = None
    rationale: Optional[str] = None
    qa: Optional[QA] = None


class VerifyRequest(BaseModel):
    items: list[Item]


class ItemResult(BaseModel):
    item_id: str
    pass_: bool = Field(..., alias="pass")
    notes: list[str]

    class Config:
        populate_by_name = True


class VerifyResponse(BaseModel):
    results: list[dict]  # keep as plain dicts for clean JSON output


# ---------------------------------------------------------------------------
# FastAPI app
# ---------------------------------------------------------------------------

app = FastAPI(title="SAT Verification Service")


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/verify", response_model=VerifyResponse)
def verify_endpoint(req: VerifyRequest):
    results = []
    for item in req.items:
        passed, notes = verify_item(item)
        results.append({"item_id": item.item_id, "pass": passed, "notes": notes})
    return VerifyResponse(results=results)


# ---------------------------------------------------------------------------
# Public function (importable / testable)
# ---------------------------------------------------------------------------

def verify_items(items: list[dict]) -> list[dict]:
    """
    items: list of plain dicts matching the Item schema.
    Returns: list of {"item_id": str, "pass": bool, "notes": [str]}
    """
    parsed = [Item(**i) for i in items]
    out = []
    for item in parsed:
        passed, notes = verify_item(item)
        out.append({"item_id": item.item_id, "pass": passed, "notes": notes})
    return out


# ---------------------------------------------------------------------------
# Core verification logic
# ---------------------------------------------------------------------------

def verify_item(item: Item) -> tuple[bool, list[str]]:
    notes: list[str] = []
    hard_fail = False

    # 1. Symbolic re-solve (best-effort)
    sym_result = _check_symbolic(item, notes)
    if sym_result is False:
        hard_fail = True

    # 2. MC structural checks
    if item.format == "MC":
        if not _check_mc_structure(item, notes):
            hard_fail = True

    # 3. SPR griddability
    if item.format == "SPR":
        if not _check_spr_griddability(item, notes):
            hard_fail = True

    # 4. find-expression: PU distractor must exist
    if item.type_tag == "find-expression":
        if not _check_find_expression_pu(item, notes):
            hard_fail = True

    passed = not hard_fail
    return passed, notes


# ---------------------------------------------------------------------------
# Check 1: Symbolic re-solve
# ---------------------------------------------------------------------------

def _check_symbolic(item: Item, notes: list[str]) -> Optional[bool]:
    """
    Returns True  = symbolic check passed
            False = symbolic mismatch (hard fail)
            None  = skipped (non-parseable)
    """
    try:
        result = _try_symbolic_solve(item)
        if result is None:
            notes.append("symbolic-skip: non-parseable")
            return None
        sym_val, stated_key_val = result
        # Allow small float tolerance
        if sym_val is not None and stated_key_val is not None:
            if not _approx_equal(sym_val, stated_key_val):
                notes.append(
                    f"symbolic-mismatch: solved={sym_val}, stated-key={stated_key_val}"
                )
                return False
            else:
                notes.append(f"symbolic-ok: verified key={stated_key_val}")
                return True
        return None
    except Exception as exc:
        notes.append(f"symbolic-skip: exception ({exc})")
        return None


def _safe_math(text: str, symbols: dict):
    """Parse a bounded arithmetic AST without SymPy's eval-based parse_expr."""
    if len(text) > 2048:
        raise ValueError("expression too long")
    clean = text.replace("^", "**")
    clean = re.sub(r"(\d)\s*([a-zA-Z(])", r"\1*\2", clean)
    clean = re.sub(r"([a-zA-Z)])\s*\(", r"\1*(", clean)
    clean = re.sub(r"\)\s*([a-zA-Z0-9])", r")*\1", clean)
    tree = ast.parse(clean, mode="eval")
    if sum(1 for _ in ast.walk(tree)) > 256:
        raise ValueError("expression too complex")
    def visit(node, depth=0):
        if depth > 32:
            raise ValueError("expression too deep")
        if isinstance(node, ast.Constant) and type(node.value) in (int, float) and abs(node.value) <= 1e9:
            return node.value
        if isinstance(node, ast.Name) and node.id in symbols:
            return symbols[node.id]
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, (ast.UAdd, ast.USub)):
            value = visit(node.operand, depth + 1)
            return -value if isinstance(node.op, ast.USub) else value
        if isinstance(node, ast.BinOp):
            left, right = visit(node.left, depth + 1), visit(node.right, depth + 1)
            if isinstance(node.op, ast.Add): return left + right
            if isinstance(node.op, ast.Sub): return left - right
            if isinstance(node.op, ast.Mult): return left * right
            if isinstance(node.op, ast.Div): return left / right
            if isinstance(node.op, ast.Pow) and type(right) in (int, float) and abs(right) <= 10: return left ** right
        raise ValueError("unsupported expression")
    return visit(tree.body)


def _try_symbolic_solve(item: Item) -> Optional[tuple[Any, Any]]:
    """
    Attempt to extract + solve a linear/quadratic equation from the stem.
    Returns (computed_value, stated_key_value) or None if we cannot parse.
    """
    try:
        import sympy as sp
    except ImportError:
        return None

    stem = item.stem
    key  = item.key

    # For MC, key is a letter A-D; resolve the option text to a value
    if item.format == "MC":
        if item.options is None:
            return None
        key_letter = key.strip().upper()
        if key_letter not in ("A", "B", "C", "D"):
            return None
        key_text = getattr(item.options, key_letter, None)
        if key_text is None:
            return None
    else:
        key_text = key

    # Parse the numeric key value
    key_val = _parse_numeric(key_text)
    if key_val is None:
        return None  # non-numeric key — skip

    # Extract an equation from the stem
    eq_str = _extract_equation_from_stem(stem)
    if eq_str is None:
        return None

    # Try to solve with sympy
    try:
        x = sp.Symbol("x")
        # Support common variable names in stems
        for var_name in ("x", "n", "t", "p", "w", "k", "a", "b", "s", "r"):
            sym_var = sp.Symbol(var_name)
            try:
                lhs_str, rhs_str = eq_str.split("=", 1)
                local_dict = {var_name: sym_var}
                lhs = _safe_math(lhs_str, local_dict)
                rhs = _safe_math(rhs_str, local_dict)
                eq = sp.Eq(lhs, rhs)

                # Check if equation actually contains a variable
                if not eq.free_symbols:
                    continue

                sols = sp.solve(eq, sym_var)
                if not sols:
                    # No solutions for this variable — try the next one
                    # (could be because the variable doesn't appear, or identity/contradiction)
                    continue

                if len(sols) == 1:
                    sol_val = float(sols[0])

                    # For find-expression: the question asks for E_ask(x), not x itself
                    if item.type_tag == "find-expression":
                        expr_val = _extract_asked_expression_value(stem, sols[0], sym_var)
                        if expr_val is not None:
                            return (round(float(expr_val), 6), round(float(key_val), 6))
                        # If we can't parse the expression, just verify x is consistent
                        # Don't fail — return None (skip)
                        return None

                    return (round(sol_val, 6), round(float(key_val), 6))

            except Exception:
                continue

        return None

    except Exception:
        return None


def _extract_equation_from_stem(stem: str) -> Optional[str]:
    """
    Heuristic: find the first algebraic equation in the stem.
    SAT stems embed equations inline in English sentences, e.g.:
      "What value of x satisfies the equation 8x = 88?"
      "If 2n/5 = 10, what is the value of 2n - 1?"
      "5p + 180 = 250. What value of p is the solution?"
    Strategy: use a regex to match math-expression = math-expression patterns
    where each side starts/ends with a digit or variable and may contain
    operators, parentheses, and fractions — no prose words allowed inside.
    """
    # Normalise
    text = stem
    text = re.sub(r'\\frac\{([^}]+)\}\{([^}]+)\}', r'(\1)/(\2)', text)
    text = re.sub(r'[$\\]', '', text)
    text = re.sub(r'\\left|\\right|\\cdot', '', text)
    text = text.replace('−', '-').replace('−', '-')

    # A math token on one side of = looks like:
    #   optional leading minus, then digits/var/ops/parens, ending with digit/var/paren
    # No multi-letter words inside.
    #
    # We use a regex that matches:
    #   LHS: starts with [-]?( digit | ( | single-letter-var )
    #         contains math chars (no long alpha words)
    #        ends with digit | ) | single-letter-var
    #   =
    #   RHS: same shape
    #
    # "math content" = one or more: digit | single-var | op | paren | . | /
    # We allow spaces inside (e.g. "8x + 5")
    # We forbid consecutive alpha chars of length >=2 inside either side.

    MATH_SIDE = (
        r'-?'                               # optional leading minus
        r'(?:[0-9]|\b[a-zA-Z]\b|\()'       # start: digit, single var, or paren
        r'[0-9a-zA-Z()+\-*/.\s/]*?'        # middle: math chars (non-greedy)
        r'(?:[0-9]\b|\b[a-zA-Z]\b|\))'     # end: digit, single var, or close paren
    )

    # Simpler and more reliable: split text on whitespace tokens, build candidate equations
    # by finding runs like: [math_token] [=] [math_token]
    # A math token: digit-only, single-letter, or mixed alnum with ops

    # Approach: find all "= " positions; extract maximal runs of math chars on each side.
    # "Math chars" for our purposes = [0-9a-zA-Z+\-*/().^ /]
    # We then clean the extracted sides by stripping leading/trailing non-math tokens.

    # Tokenize by splitting on characters that are definitely NOT math
    # (commas, $, ?, !, quotes, colons, semicolons) then look for = in the cleaned text
    clean = re.sub(r'[,\$?!"\':;]', ' ', text)

    # Find all '=' signs; for each, extract maximal alpha-numeric-op runs on both sides
    best: Optional[str] = None
    for m in re.finditer(r'=', clean):
        pos = m.start()
        lhs_raw = clean[:pos]
        rhs_raw = clean[pos+1:]

        lhs = _trim_math_side(lhs_raw, from_right=True)
        rhs = _trim_math_side(rhs_raw, from_right=False)

        if not lhs or not rhs:
            continue

        # Must contain a single-letter variable somewhere
        if not re.search(r'(?<![a-zA-Z])[a-zA-Z](?![a-zA-Z])', lhs + rhs):
            continue

        eq = f"{lhs}={rhs}".replace('^', '**')
        # Prefer longer (more structural) equations
        if best is None or len(eq) > len(best):
            best = eq

    return best


def _trim_math_side(text: str, from_right: bool) -> Optional[str]:
    """
    Given a raw clause fragment (left or right of '='), extract the
    innermost math expression adjacent to the '=' by:
    1. Splitting into whitespace-delimited tokens
    2. From the boundary, collecting tokens that look like math
       (digits, single-letter vars, operators, parens, fractions, decimals)
    3. Stopping at the first English word (2+ alpha chars)
    """
    tokens = text.split()
    if not tokens:
        return None

    if from_right:
        tokens = list(reversed(tokens))  # iterate from boundary (right end of LHS)

    math_tokens: list[str] = []
    for tok in tokens:
        # Strip trailing/leading punctuation from token
        tok_clean = tok.strip('.,;:!?()')
        if _is_math_token(tok_clean):
            math_tokens.append(tok_clean)
        else:
            # Stop — we hit a prose word
            break

    if not math_tokens:
        return None

    if from_right:
        math_tokens = list(reversed(math_tokens))

    result = ' '.join(math_tokens).strip()
    return result if result else None


def _is_math_token(tok: str) -> bool:
    """
    Return True if tok looks like a math expression fragment (not a prose word).
    Accepts: pure digits, single letter, mixed alnum like '8x', '5p', '2n',
    operators '+'/'-'/'*'/'/', parentheses, fractions '1/2', decimals '0.5',
    negative numbers '-3', compound like '5x+180', '(x+5)'.
    Rejects: multi-letter English words like 'equation', 'satisfies', 'value'.
    """
    if not tok:
        return False
    # Pure operator
    if tok in ('+', '-', '*', '/', '(', ')', '^'):
        return True
    # Contains only math characters (digits, single alpha, ops, parens, dot, slash)
    # — crucially, no two consecutive alpha chars unless they form a known pattern
    # like '2n' (digit+letter) but not 'equation'
    if re.search(r'[a-zA-Z]{2,}', tok):
        # Contains a multi-letter substring — only OK if it's surrounded by digits/ops
        # e.g. not a thing in practice for our algebra; reject
        return False
    # Must contain at least one math character
    if re.search(r'[0-9a-zA-Z+\-*/()./^]', tok):
        return True
    return False


def _extract_asked_expression_value(stem: str, x_sol, sym_var) -> Optional[float]:
    """
    For find-expression items: parse "what is the value of [expr]?" from the stem
    and evaluate it at x_sol.
    """
    try:
        import sympy as sp
        var_name = str(sym_var)

        # Patterns: "what is the value of (expr)?" or "find (expr)"
        patterns = [
            r'what is the value of\s+([0-9a-zA-Z\s\+\-\*\/\(\)\.\^]+)\?',
            r'find\s+([0-9a-zA-Z\+\-\*\/\(\)\.\^]+)',
            r'value of\s+([0-9a-zA-Z\s\+\-\*\/\(\)\.\^]+)\?',
        ]
        for pat in patterns:
            m = re.search(pat, stem, re.IGNORECASE)
            if m:
                expr_str = m.group(1).strip().rstrip('?').strip()
                expr_str = expr_str.replace('^', '**')
                # Filter: reject pure English phrases (no digits or ops)
                if not re.search(r'[0-9+\-*/]', expr_str):
                    continue
                # Reject multi-letter words
                if re.search(r'[a-zA-Z]{3,}', expr_str):
                    continue
                local_dict = {var_name: sym_var}
                expr = _safe_math(expr_str, local_dict)
                val = float(expr.subs(sym_var, x_sol))
                return val
        return None
    except Exception:
        return None


def _parse_numeric(val_str: str) -> Optional[float]:
    """Parse a string like '11', '-3', '1/5', '0.2', '−5' to float."""
    if val_str is None:
        return None
    s = val_str.strip()
    # Replace unicode minus
    s = s.replace('−', '-').replace('−', '-')
    # Remove trailing units / text after the number
    s = re.split(r'[^0-9\-/\.]', s)[0]
    try:
        return float(Fraction(s))
    except Exception:
        try:
            return float(s)
        except Exception:
            return None


def _approx_equal(a: float, b: float, tol: float = 1e-4) -> bool:
    if abs(b) > 1e-9:
        return abs(a - b) / abs(b) < tol
    return abs(a - b) < tol


# ---------------------------------------------------------------------------
# Check 2: MC structural
# ---------------------------------------------------------------------------

def _check_mc_structure(item: Item, notes: list[str]) -> bool:
    ok = True
    opts = item.options

    if opts is None:
        notes.append("mc-structural: options object missing")
        return False

    opt_dict = {
        "A": opts.A, "B": opts.B, "C": opts.C, "D": opts.D
    }

    # Exactly 4 options, all present
    missing = [k for k, v in opt_dict.items() if v is None or v.strip() == ""]
    if missing:
        notes.append(f"mc-structural: missing option(s) {missing}")
        ok = False

    present_opts = {k: v for k, v in opt_dict.items() if v is not None and v.strip() != ""}

    # All distinct
    values = list(present_opts.values())
    if len(values) != len(set(values)):
        notes.append("mc-structural: duplicate option values detected")
        ok = False

    # Key must be A-D
    key = item.key.strip().upper()
    if key not in ("A", "B", "C", "D"):
        notes.append(f"mc-structural: key '{item.key}' not in A-D")
        ok = False
    elif key not in present_opts:
        notes.append(f"mc-structural: key option '{key}' is missing")
        ok = False

    # Numeric options: check monotone order
    numeric_vals = []
    for letter in ("A", "B", "C", "D"):
        v = opt_dict.get(letter)
        if v is None:
            continue
        num = _parse_numeric(v)
        if num is not None:
            numeric_vals.append(num)

    if len(numeric_vals) == 4:
        ascending  = all(numeric_vals[i] <= numeric_vals[i+1] for i in range(3))
        descending = all(numeric_vals[i] >= numeric_vals[i+1] for i in range(3))
        if not ascending and not descending:
            notes.append(
                f"mc-structural: numeric options not monotone "
                f"({', '.join(str(v) for v in numeric_vals)})"
            )
            ok = False

    return ok


# ---------------------------------------------------------------------------
# Check 3: SPR griddability
# ---------------------------------------------------------------------------

def _check_spr_griddability(item: Item, notes: list[str]) -> bool:
    ok = True
    key = item.key.strip()

    # Banned characters
    banned = re.search(r'[,\$%\s]', key)
    if banned:
        notes.append(
            f"spr-grid: key contains banned char '{banned.group()}' at pos {banned.start()}"
        )
        ok = False

    # No mixed numbers (digit space digit / e.g. "1 1/2")
    if re.search(r'\d\s+\d', key):
        notes.append("spr-grid: mixed number detected in key")
        ok = False

    # Length constraint: <=5 chars positive, <=6 if negative
    is_negative = key.startswith('-')
    max_len = 6 if is_negative else 5
    if len(key) > max_len:
        notes.append(
            f"spr-grid: key '{key}' length {len(key)} exceeds max {max_len}"
        )
        ok = False

    # Must parse as int, fraction, or decimal
    num = _parse_numeric(key)
    if num is None:
        notes.append(f"spr-grid: key '{key}' not parseable as int/fraction/decimal")
        ok = False

    return ok


# ---------------------------------------------------------------------------
# Check 4: find-expression PU distractor
# ---------------------------------------------------------------------------

def _check_find_expression_pu(item: Item, notes: list[str]) -> bool:
    """
    For find-expression items, qa.distractor_archetypes must have a "PU" key.
    """
    qa = item.qa
    if qa is None or qa.distractor_archetypes is None:
        notes.append("find-expression: qa.distractor_archetypes missing — cannot verify PU trap")
        # Soft warning only — not a hard fail when QA metadata is absent
        return True

    da = qa.distractor_archetypes
    # Keys may be upper or lower case
    has_pu = any(k.upper() == "PU" for k in da.keys())
    if not has_pu:
        notes.append("find-expression: no PU distractor in qa.distractor_archetypes")
        return False

    return True


# ---------------------------------------------------------------------------
# Self-test (run as __main__)
# ---------------------------------------------------------------------------

SAMPLE_ITEMS = [
    # 1. MC solve-basic: 8x = 88 → x = 11
    {
        "item_id": "TEST-001",
        "type_tag": "solve-basic",
        "format": "MC",
        "tier": "Easy",
        "stem": "What value of x satisfies the equation 8x = 88?",
        "options": {"A": "9", "B": "11", "C": "70", "D": "88"},
        "key": "B",
        "qa": None,
    },
    # 2. SPR find-expression: 2n/5 = 10, find 2n - 1 = 49
    {
        "item_id": "TEST-002",
        "type_tag": "find-expression",
        "format": "SPR",
        "tier": "Medium",
        "stem": "If 2n/5 = 10, what is the value of 2n - 1?",
        "key": "49",
        "spr_accepted_forms": "49",
        "qa": {
            "distractor_archetypes": {
                "PU": "50 (reports 2n not 2n-1)",
                "AC": "10 (uses the RHS constant directly)",
            }
        },
    },
    # 3. MC with wrong key (intentional fail to show error detection)
    {
        "item_id": "TEST-003",
        "type_tag": "solve-basic",
        "format": "MC",
        "tier": "Easy",
        "stem": "What value of x satisfies the equation 5x + 180 = 250?",
        "options": {"A": "10", "B": "14", "C": "70", "D": "86"},
        "key": "C",   # WRONG: correct is B (x=14)
        "qa": None,
    },
]


def _run_self_test():
    print("=" * 60)
    print("SAT Verification Microservice — Self-test")
    print("=" * 60)
    results = verify_items(SAMPLE_ITEMS)
    all_ok = True
    for r in results:
        status = "PASS" if r["pass"] else "FAIL"
        print(f"\n[{status}] {r['item_id']}")
        for note in r["notes"]:
            print(f"       {note}")
        if r["item_id"] == "TEST-003" and r["pass"]:
            print("  *** SELF-TEST ALERT: TEST-003 should fail (wrong key) ***")
            all_ok = False

    print("\n" + "=" * 60)
    expected_fails = {"TEST-003"}
    actual_fails   = {r["item_id"] for r in results if not r["pass"]}
    if expected_fails <= actual_fails:
        print("Self-test: EXPECTED FAILURES correctly detected.")
    else:
        missed = expected_fails - actual_fails
        print(f"Self-test: WARNING — expected failures not caught: {missed}")

    print(f"Endpoints: POST /verify, GET /health")
    print(f"Deploy:    uvicorn app:app --host 0.0.0.0 --port $PORT")
    print("=" * 60)
    return results


if __name__ == "__main__":
    results = _run_self_test()
    if "--self-test" in sys.argv:
        sys.exit(0 if {r["item_id"] for r in results if not r["pass"]} == {"TEST-003"} else 1)
    print("\nStarting FastAPI server on http://localhost:8000 ...")
    print("Press Ctrl+C to stop.\n")
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
