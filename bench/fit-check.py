# fit-check.py — the bridge's map, checked with no model loaded. It takes fit() out of bench/kb.py as written (the
# same lines the run uses) and tries it on made-up keys whose true map is known:
#   1 same width:    Y = s * (X R) + b, R a rotation       → the map must give Y back, and s
#   2 two widths:    X 48 wide, Y 80 wide (as two models' keys differ), Y = s * (X W) + b
#   3 reduced width: keys that lie in 16 directions of 64, fitted at width 16
#   4 held out:      fitted on some pairs, tried on pairs it never saw
#   5 wrong pairs:   fitted on pairs shuffled on purpose → it must NOT give Y back (the B2 scramble, in miniature)
#   6 half keys:     float16 keys in (as the run stores them), float64 out
#   7 even spread:   keys spread evenly in every direction, so each side's main directions say nothing and the
#                    rotation must do the whole job (made-up keys are otherwise too easy: their main directions
#                    line up by themselves, and a wrong rotation can pass)
# Every made-up key has a large mean, as real keys do, so a map that forgets to centre them fails.
#   python -I bench/fit-check.py        prints one line per check; exits 1 on any failure
import ast, os, sys
import torch

src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "kb.py"), encoding="utf-8").read()
fn = next(n for n in ast.parse(src).body if isinstance(n, ast.FunctionDef) and n.name == "fit")
space = {"torch": torch}
exec(compile(ast.Module(body=[fn], type_ignores=[]), "kb.py:fit", "exec"), space)
fit = space["fit"]

g = torch.Generator().manual_seed(7)
rot = lambda d: torch.linalg.qr(torch.randn(d, d, generator=g, dtype=torch.float64))[0]
# error as a share of the keys' spread around their mean (a share of their whole size would let a map that only
# gives back the mean look close, once keys have a large mean)
err = lambda a, b: float((a - b).norm() / (b - b.mean(0)).norm())
fails = []


def check(name, ok, detail):
    print(f"{'PASS' if ok else 'FAIL'} {name}: {detail}")
    if not ok:
        fails.append(name)


# 1 same width, exact
X = torch.randn(200, 64, generator=g, dtype=torch.float64) + 40; b = torch.randn(64, generator=g, dtype=torch.float64) * 3
Y = 2.5 * (X @ rot(64)) + b
m, s = fit(X, Y, 64)
check("same width", err(m(X), Y) < 1e-9 and abs(s - 2.5) < 1e-9, f"error {err(m(X), Y):.1e}, scale {s:.6f} (true 2.5)")

# 2 two widths: W has orthonormal rows, so X W keeps every length
W = rot(80)[:48]
X2 = torch.randn(300, 48, generator=g, dtype=torch.float64) - 25; b2 = torch.randn(80, generator=g, dtype=torch.float64)
Y2 = 0.4 * (X2 @ W) + b2
m2, s2 = fit(X2, Y2, 48)
check("two widths", err(m2(X2), Y2) < 1e-9 and abs(s2 - 0.4) < 1e-9, f"error {err(m2(X2), Y2):.1e}, scale {s2:.6f} (true 0.4)")

# 3 reduced width: 16 real directions in 64, a little noise
basis = rot(64)[:16]
X3 = torch.randn(400, 16, generator=g, dtype=torch.float64) @ basis + 30 + 1e-6 * torch.randn(400, 64, generator=g, dtype=torch.float64)
Y3 = 1.7 * (X3 @ rot(64)) + 5
m3, _ = fit(X3, Y3, 16)
check("reduced width", err(m3(X3), Y3) < 1e-4, f"error {err(m3(X3), Y3):.1e} at width 16 of 64")

# 4 held out: fit on 150 pairs, try 50 others
m4, _ = fit(X[:150], Y[:150], 64)
check("held out", err(m4(X[150:]), Y[150:]) < 1e-9, f"error {err(m4(X[150:]), Y[150:]):.1e} on 50 pairs it never saw")

# 5 wrong pairs: the same keys, paired wrongly on purpose
perm = torch.randperm(200, generator=g)
m5, _ = fit(X, Y[perm], 64)
check("wrong pairs", err(m5(X), Y) > 0.5, f"error {err(m5(X), Y):.2f} (a map fitted on wrong pairs must not give the keys back)")

# 6 half keys in, float64 out (the run stores keys as float16)
m6, _ = fit(X.half().float(), Y.half().float(), 64)
out = m6(X[:5].half().float())
check("half keys", out.dtype == torch.float64 and err(out, Y[:5]) < 1e-2, f"out {out.dtype}, error {err(out, Y[:5]):.1e} after float16 rounding")

# 7 even spread: centred keys whose every direction has the same spread (orthonormal columns), plus a large mean
Q = torch.linalg.qr(torch.randn(256, 32, generator=g, dtype=torch.float64))[0]
Q = torch.linalg.qr(Q - Q.mean(0))[0]
X7 = Q * 16 + 12
R7 = rot(32)
Y7 = 3.0 * ((X7 - X7.mean(0)) @ R7) - 7
m7, s7 = fit(X7, Y7, 32)
check("even spread", err(m7(X7), Y7) < 1e-8 and abs(s7 - 3.0) < 1e-8, f"error {err(m7(X7), Y7):.1e}, scale {s7:.6f} (true 3.0)")

print(f"{7 - len(fails)} of 7 checks pass")
sys.exit(1 if fails else 0)
