# Exact synthesis of small circuits of NOR cells (fan-in 1..MAXIN) with a SAT solver: the least number of cells
# that computes the given functions. No constants, the inputs are only the variables (and extra input columns if given).
#   python3 -m pip install --target /tmp/pysat python-sat
#   PYTHONPATH=/tmp/pysat python3 tools/mc/nor-exact.py
import itertools
import sys

from pysat.card import CardEnc, EncType
from pysat.formula import IDPool
from pysat.solvers import Cadical153


def synth(nvars, inputs, targets, k, maxin=3, timeout=None):
    """inputs: truth tables (lists of 0/1 over 2^nvars rows) of the available signals; targets: truth tables to compute.
    Returns a list of gates (lists of signal indices) or None when k cells are not enough."""
    rows = 1 << nvars
    pool = IDPool()
    cls = []
    n = len(inputs)
    s = lambda i, j: pool.id(('s', i, j))
    x = lambda i, r: pool.id(('x', i, r))
    o = lambda f, i: pool.id(('o', f, i))
    for i in range(k):
        cand = list(range(n + i))
        sel = [s(i, j) for j in cand]
        cls.append(sel)
        cls.extend(CardEnc.atmost(sel, bound=maxin, vpool=pool, encoding=EncType.seqcounter).clauses)
        for r in range(rows):
            some = [x(i, r)]
            for j in cand:
                if j < n:
                    if inputs[j][r]:
                        cls.append([-s(i, j), -x(i, r)])
                        some.append(s(i, j))
                else:
                    g = j - n
                    cls.append([-s(i, j), -x(g, r), -x(i, r)])
                    y = pool.id(('y', i, j, r))
                    cls.append([-y, s(i, j)])
                    cls.append([-y, x(g, r)])
                    some.append(y)
            cls.append(some)
        # every cell is used (by a later cell or as an output)
        cls.append([s(i2, n + i) for i2 in range(i + 1, k)] + [o(f, i) for f in range(len(targets))])
    for f, tt in enumerate(targets):
        cls.append([o(f, i) for i in range(k)])
        for i in range(k):
            for r in range(rows):
                cls.append([-o(f, i), x(i, r) if tt[r] else -x(i, r)])
    with Cadical153(bootstrap_with=cls) as sat:
        if not sat.solve():
            return None
        m = set(l for l in sat.get_model() if l > 0)
        return [[j for j in range(n + i) if s(i, j) in m] for i in range(k)]


def tt(nvars, f):
    return [1 if f(*[(r >> v) & 1 for v in range(nvars)]) else 0 for r in range(1 << nvars)]


def var(nvars, v):
    return tt(nvars, lambda *a: a[v])


def minimum(name, nvars, inputs, targets, maxin=3, kmax=12):
    for k in range(1, kmax + 1):
        g = synth(nvars, inputs, targets, k, maxin)
        if g is not None:
            print(f'{name}: {k} cells (fan-in <= {maxin}): {g}')
            sys.stdout.flush()
            return k
    print(f'{name}: > {kmax}')


if __name__ == '__main__':
    A3 = [var(3, v) for v in range(3)]
    A2 = [var(2, v) for v in range(2)]
    xor2 = tt(2, lambda a, b: a ^ b)
    xnor2 = tt(2, lambda a, b: 1 - (a ^ b))
    and2 = tt(2, lambda a, b: a & b)
    s = tt(3, lambda a, b, c: a ^ b ^ c)
    ns = [1 - v for v in s]
    co = tt(3, lambda a, b, c: (a & b) | (a & c) | (b & c))
    nco = [1 - v for v in co]
    notc = tt(3, lambda a, b, c: 1 - c)
    for maxin in (2, 3):
        minimum('XNOR2', 2, A2, [xnor2], maxin)
        minimum('XOR2', 2, A2, [xor2], maxin)
        minimum('half adder (xor, and)', 2, A2, [xor2, and2], maxin)
        minimum('XOR3', 3, A3, [s], maxin)
        minimum('MAJ3', 3, A3, [co], maxin)
        minimum('CH (e ? f : g)', 3, A3, [tt(3, lambda e, f, g: f if e else g)], maxin)
        minimum('full adder (s, cout)', 3, A3, [s, co], maxin)
        minimum('full adder (s, ~cout)', 3, A3, [s, nco], maxin)
        minimum('full adder (~s, cout)', 3, A3, [ns, co], maxin)
        minimum('full adder (~s, ~cout)', 3, A3, [ns, nco], maxin)
        minimum('full adder (s, cout, ~cout)', 3, A3, [s, co, nco], maxin)
        minimum('full adder (s, cout) given c and ~c', 3, A3 + [notc], [s, co], maxin)
