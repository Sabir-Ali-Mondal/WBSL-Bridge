# WBSL Bridge — Sign-to-Text Codebase Context

> Sign-to-text system files collected from `git status (--porcelain -uall)`.

**Included files:** `10`  
**Maximum source file size:** `2 MB`

---

# Project Structure

```text
WBSL Bridge
├── backend
│   ├── dtw_engine.py
│   ├── extract.py
│   ├── main.py
│   └── streaming.py
└── frontend
    └── src
        ├── app
        │   └── sign-to-text
        │       └── page.tsx
        ├── components
        │   └── camera
        │       ├── CameraFramingGuide.tsx
        │       ├── FramingWarningArea.tsx
        │       ├── HolisticSkeletonOverlay.tsx
        │       └── V2DebugPanel.tsx
        └── lib
            └── liveStore.ts
```

---

# Included Files

- `backend/dtw_engine.py`
- `backend/extract.py`
- `backend/main.py`
- `backend/streaming.py`
- `frontend/src/app/sign-to-text/page.tsx`
- `frontend/src/components/camera/CameraFramingGuide.tsx`
- `frontend/src/components/camera/FramingWarningArea.tsx`
- `frontend/src/components/camera/HolisticSkeletonOverlay.tsx`
- `frontend/src/components/camera/V2DebugPanel.tsx`
- `frontend/src/lib/liveStore.ts`

---

# Source Files

# FILE: `backend/dtw_engine.py`

```python
"""
backend/dtw_engine.py
Hybrid Part-Robust DTW + DL recogniser for the WBSL web stream.

Ported from model_training_zone/dl_nondl_recognize.py (do NOT modify that
research copy). This module loads once at startup, caches the PartBank, and
exposes a single function:

    result = hybrid_recognize(clip, onnx_session, input_name, classes)

``clip`` is a (1, 64, 98) float32 numpy array — the same tensor the pure
ONNX session uses — so the caller (main.py) needs no changes to frame
capture / span detection.

Returns the same dict shape as the existing _recognize_stream_clip so the
frontend receives identical JSON regardless of which recogniser is active.

Requires:
    pip install numba  (already in requirements.txt)
"""

from __future__ import annotations

import json
import logging
import math
import os
import threading
from pathlib import Path
from typing import Optional

import numpy as np

logger = logging.getLogger(__name__)

# ── numba import (optional-hard: if missing, we fall back to pure ONNX) ───────
try:
    import numba as nb
    _NUMBA_OK = True
except ImportError:
    _NUMBA_OK = False
    logger.warning("[DTW] numba not installed — DTW engine disabled, using ONNX only.")

# ── constants mirrored from extract.py / dl_nondl_recognize.py ───────────────
N_FRAMES = 64
N_FEATURES = 98
# How many feature columns the DTW side uses (excludes hand flags [95,96] and duration [97])
DTW_N_CONTENT = 95
MIN_REAL_FRAMES = 8
BIG = 1e18

PART_ORDER = ["LH", "RH", "BOTH", "BODY", "FACE", "REST", "META"]

PART_W_DEFAULTS = {
    "LH":   1.00,
    "RH":   1.00,
    "BOTH": 0.85,
    "BODY": 0.55,
    "FACE": 0.35,
    "REST": 0.70,
    "META": 0.00,
    "ALL":  1.00,
}

# Hybrid hyper-parameters (matches PR dict in dl_nondl_recognize.py)
PR = dict(
    top_n=5,
    screen_refs=3,
    screen_top=8,
    w_dl=0.50,
    w_dtw=0.50,
    pow=3.0,
    mode="score",
    dl_temp=1.0,
    alpha=0.45,
    beta=0.45,
    band=10,
    k_avg=3,
    deep_band=16,
    deep_k=5,
    end_slack=4,
    close_gap=0.08,
    rescue_gap=0.12,
    p_hi=0.55,
    m_hi=0.30,
    r_good=1.15,
    r_ok=1.35,
    d_margin=0.10,
    chamfer_w=0.20,
    low_gap=0.08,
    tta=4,
    prune=3.0,
    scale_samples=4,
    scale_floor=0.10,
)


# ═══════════════════════════════════════════════════════════════════════════════
# NUMBA KERNELS
# ═══════════════════════════════════════════════════════════════════════════════

if _NUMBA_OK:
    @nb.njit(cache=True, nogil=True, fastmath=True)
    def _part_pair(q, r, sl, cw, qm, band, slack):
        n = q.shape[0]
        m = r.shape[0]
        P = sl.shape[0]

        prev = np.empty((P + 1, m + 1), np.float32)
        cur  = np.empty((P + 1, m + 1), np.float32)
        prev[:, :] = BIG

        s0 = min(slack, m)
        for p in range(P + 1):
            for j in range(s0 + 1):
                prev[p, j] = 0.0

        for i in range(1, n + 1):
            cur[:, :] = BIG
            lo = max(1, i - band)
            hi = min(m, i + band)

            for j in range(lo, hi + 1):
                jc = 0.0
                ws = 0.0

                for p in range(P):
                    wt = qm[p, i - 1]
                    if wt > 0.0:
                        s = 0.0
                        for f in range(sl[p, 0], sl[p, 1]):
                            d = q[i - 1, f] - r[j - 1, f]
                            s += d * d
                        c = math.sqrt(s) * wt
                    else:
                        c = 0.0

                    b = prev[p, j]
                    if cur[p, j - 1] < b:
                        b = cur[p, j - 1]
                    if prev[p, j - 1] < b:
                        b = prev[p, j - 1]
                    cur[p, j] = c + b

                    w = cw[p] * wt
                    ws += w
                    jc += w * c

                if ws > 0.0:
                    jc /= ws

                b = prev[P, j]
                if cur[P, j - 1] < b:
                    b = cur[P, j - 1]
                if prev[P, j - 1] < b:
                    b = prev[P, j - 1]
                cur[P, j] = jc + b

            prev, cur = cur, prev

        out = np.empty(P + 1, np.float64)
        for p in range(P + 1):
            b = BIG
            for j in range(max(1, m - slack), m + 1):
                if prev[p, j] < b:
                    b = prev[p, j]
            out[p] = b
        return out


    @nb.njit(cache=True, parallel=True, fastmath=True)
    def _part_many(q, refs, sl, cw, qm, band, slack):
        out = np.empty((refs.shape[0], sl.shape[0] + 1), np.float64)
        for k in nb.prange(refs.shape[0]):
            out[k] = _part_pair(q, refs[k], sl, cw, qm, band, slack)
        return out

    def _kernel_warmup():
        q  = np.zeros((8, 6), np.float32)
        r  = np.zeros((2, 8, 6), np.float32)
        sl = np.array([[0, 3], [3, 6]], np.int64)
        cw = np.ones(2, np.float32)
        qm = np.ones((2, 8), np.float32)
        _part_many(q, r, sl, cw, qm, 3, 1)
else:
    def _part_many(*_a, **_k):  # type: ignore[misc]
        raise RuntimeError("numba unavailable")

    def _kernel_warmup():
        pass


def kernel_warmup() -> None:
    """Public alias used by the backend startup warmup."""
    _kernel_warmup()


# ═══════════════════════════════════════════════════════════════════════════════
# PART MAP HELPERS
# ═══════════════════════════════════════════════════════════════════════════════

def _single_map(n_content: int = DTW_N_CONTENT) -> dict:
    return dict(
        names=["ALL"],
        slices=[[0, n_content]],
        perm=list(range(n_content)),
        groups={"ALL": list(range(n_content))},
        n_content=n_content,
        mode="single",
        dropped=[],
    )


def _rebuild_from_groups(groups: dict, n_content: int, mode: str = "auto") -> dict:
    clean = {k: [] for k in PART_ORDER}
    seen: set[int] = set()
    for k in PART_ORDER:
        for c in groups.get(k, []):
            c = int(c)
            if 0 <= c < n_content and c not in seen:
                clean[k].append(c)
                seen.add(c)
    missing = [c for c in range(n_content) if c not in seen]
    if missing:
        clean["META"].extend(missing)
    names, slices, perm = [], [], []
    for k in PART_ORDER:
        cols = clean[k]
        if cols:
            names.append(k)
            slices.append([len(perm), len(perm) + len(cols)])
            perm.extend(cols)
    return dict(names=names, slices=slices, perm=perm, groups=clean,
                n_content=n_content, mode=mode, dropped=missing)


# ═══════════════════════════════════════════════════════════════════════════════
# AGGREGATION
# ═══════════════════════════════════════════════════════════════════════════════

def _aggregate(rch: np.ndarray, rj: np.ndarray,
               W: np.ndarray, alpha: float, beta: float) -> np.ndarray:
    C, P = rch.shape
    valid = np.isfinite(rch) & (W > 0)
    has   = valid.any(1)

    v = np.where(valid, rch, 0.0)
    w = np.where(valid, W, 0.0).copy()

    worst = np.where(valid, rch, -np.inf).argmax(1)
    rows  = np.arange(C)
    w[rows[has], worst[has]] *= beta

    sw  = w.sum(1)
    agg = np.where(sw > 1e-9, (w * v).sum(1) / np.maximum(sw, 1e-9), np.nan)

    jv = np.isfinite(rj)
    with np.errstate(invalid="ignore"):
        mix = alpha * rj + (1.0 - alpha) * agg

    return np.where(has & jv, mix,
                    np.where(has, agg,
                             np.where(jv, rj, np.nan)))


def _make_r(rch, rj, W, alpha, beta):
    return _aggregate(rch, rj, W, alpha, beta)


# ═══════════════════════════════════════════════════════════════════════════════
# PART BANK
# ═══════════════════════════════════════════════════════════════════════════════

class PartBank:
    """Loads and caches DTW reference sequences from the active model's
    training_data/features/ folder."""

    def __init__(self, fdir: Path, classes: list[str], pmap: dict,
                 base_w: np.ndarray, pr: dict, preload: bool = True):
        self.dir     = fdir
        self.classes = classes
        self.pr      = pr

        self.names   = list(pmap["names"])
        self.P       = len(self.names)
        self.sl      = np.ascontiguousarray(pmap["slices"], np.int64)
        self.perm    = np.ascontiguousarray(pmap["perm"], np.int64)
        self.base_w  = np.ascontiguousarray(base_w, np.float32)

        self.cache:       dict[str, Optional[np.ndarray]] = {}
        self.scales:      dict[str, np.ndarray] = {}
        self.cham_scales: dict[str, np.ndarray] = {}
        self.energy:      dict[str, np.ndarray] = {}
        self.active:      dict[str, np.ndarray] = {}

        self.scr_stack: Optional[np.ndarray] = None
        self.scr_owner: Optional[np.ndarray] = None
        self.gscale = np.ones(self.P + 1, np.float64)
        self._ones  = np.ones((self.P, N_FRAMES), np.float32)

        if preload:
            for g in classes:
                self.refs(g)
            n = sum(len(v) for v in self.cache.values() if v is not None)
            logger.info(f"[DTW] refs: {n} samples, {self.P} channels {self.names}")
            self._global_scale()
            self.build_screen(pr["screen_refs"])
        else:
            logger.info("[DTW] lazy mode: screen disabled")

    # ── reference loading ──────────────────────────────────────────────────
    def refs(self, g: str) -> Optional[np.ndarray]:
        if g in self.cache:
            return self.cache[g]
        arr = None
        p = self.dir / f"{g}.npy"
        if p.exists():
            try:
                a = np.load(p)
                if (a.ndim == 3 and a.shape[1] == N_FRAMES
                        and a.shape[2] >= len(self.perm) and len(a)):
                    a = np.asarray(a[:, :, :DTW_N_CONTENT], np.float32)[:, :, self.perm]
                    a = self._prune(a)
                    arr = np.ascontiguousarray(a, np.float32)
                else:
                    logger.debug(f"[DTW] {p.name} shape {a.shape} skipped")
            except Exception as exc:
                logger.debug(f"[DTW] cannot load {p.name}: {exc}")
        self.cache[g] = arr
        if arr is not None:
            e = np.array(
                [np.sqrt(np.mean(arr[:, :, s:t] ** 2)) if t > s else 0.0
                 for s, t in self.sl],
                np.float64,
            )
            self.energy[g] = e
            self.active[g] = e > 1e-3 * (e.max() + 1e-6)
        return arr

    def _prune(self, a: np.ndarray) -> np.ndarray:
        k = float(self.pr.get("prune", 0.0))
        R = len(a)
        if k <= 0 or R < 5:
            return a
        flat = a.reshape(R, -1).astype(np.float64)
        sd   = flat.std(0) + 1e-6
        z    = flat / sd
        c    = np.median(z, 0)
        d    = np.linalg.norm(z - c, axis=1)
        med  = float(np.median(d))
        mad  = float(np.median(np.abs(d - med))) * 1.4826 + 1e-9
        keep = np.flatnonzero(d <= med + k * mad)
        if len(keep) < max(3, R // 3):
            return a
        return a[keep]

    def _sample_idx(self, R: int, k: int) -> np.ndarray:
        return np.unique(np.linspace(0, R - 1, min(max(k, 1), R)).astype(int))

    def _loo_scale(self, r: Optional[np.ndarray]) -> Optional[np.ndarray]:
        if r is None or len(r) < 2:
            return None
        idx  = self._sample_idx(len(r), self.pr["scale_samples"])
        vals = []
        for i in idx:
            d = _part_many(np.ascontiguousarray(r[i]), r,
                           self.sl, self.base_w, self._ones,
                           self.pr["band"], self.pr["end_slack"])
            d[i] = np.inf
            d = np.sort(d, axis=0)
            kk = min(self.pr["k_avg"], len(r) - 1)
            vals.append(d[:kk].mean(0))
        return np.median(np.asarray(vals), axis=0)

    def _global_scale(self) -> None:
        got = []
        usable = [g for g in self.classes if self.cache.get(g) is not None]
        for g in usable[:24]:
            s = self._loo_scale(self.cache[g])
            if s is not None:
                got.append(s)
        if got:
            self.gscale = np.maximum(np.median(np.asarray(got), 0), 1e-4)
        logger.info("[DTW] global scales: " +
                    " ".join(f"{n}={v:.3f}"
                             for n, v in zip(self.names + ["JOINT"], self.gscale)))
        dead = (self.gscale[:self.P] <= 1.1e-4) & (self.base_w > 0)
        if dead.any():
            names = [n for n, d in zip(self.names, dead) if d]
            logger.info("[DTW] zero-variance channels disabled: " + ", ".join(names))
            self.base_w[dead] = 0.0

    def scale(self, g: str) -> np.ndarray:
        if g in self.scales:
            return self.scales[g]
        s = self._loo_scale(self.refs(g))
        if s is None or not np.isfinite(s).all():
            s = self.gscale.copy()
        s = np.nan_to_num(s, nan=0.0, posinf=0.0, neginf=0.0)
        floor = float(self.pr.get("scale_floor", 0.10))
        s = np.maximum(s, floor * self.gscale)
        s = np.maximum(s, 1e-4)
        self.scales[g] = s
        return s

    # ── screening ─────────────────────────────────────────────────────────
    def build_screen(self, k: int) -> None:
        stack, owner = [], []
        for ci, g in enumerate(self.classes):
            r = self.cache.get(g)
            if r is None:
                continue
            idx = self._cover_refs(r, k)
            stack.append(r[idx])
            owner.extend([ci] * len(idx))
        if stack:
            self.scr_stack = np.ascontiguousarray(
                np.concatenate(stack, 0), np.float32)
            self.scr_owner = np.asarray(owner, np.int64)
            logger.info(
                f"[DTW] screen: {len(self.scr_stack)} refs "
                f"over {len(set(owner))} classes")

    def _cover_refs(self, r: np.ndarray, k: int) -> np.ndarray:
        R = len(r)
        k = int(min(max(k, 1), R))
        if R <= k:
            return np.arange(R)
        flat   = r.reshape(R, -1).astype(np.float64)
        flat   = flat / (flat.std(0) + 1e-6)
        D      = np.linalg.norm(flat[:, None, :] - flat[None, :, :], axis=-1)
        first  = int(np.argmin(D.mean(1)))
        chosen = [first]
        while len(chosen) < k:
            mind = D[:, chosen].min(1)
            mind[chosen] = -1.0
            chosen.append(int(np.argmax(mind)))
        return np.asarray(chosen, int)

    def screen(self, q, qm, cw, alpha, beta) -> np.ndarray:
        out = np.full((len(self.classes), self.P + 1), np.inf)
        if self.scr_stack is None:
            return np.full(len(self.classes), np.nan)
        d = _part_many(q, self.scr_stack, self.sl, cw, qm,
                       self.pr["band"], self.pr["end_slack"])
        d *= self._fix(qm)
        for p in range(self.P + 1):
            np.minimum.at(out[:, p], self.scr_owner, d[:, p])
        r = out / self.gscale[None, :]
        W = np.broadcast_to(cw.astype(np.float64),
                            (len(self.classes), self.P))
        return _aggregate(r[:, :self.P], r[:, self.P], W, alpha, beta)

    def _fix(self, qm: np.ndarray) -> np.ndarray:
        n   = np.maximum(qm.sum(1), 1.0)
        fix = N_FRAMES / n
        nj  = max(float((qm.max(0) > 0).sum()), 1.0)
        return np.concatenate([fix, [N_FRAMES / nj]])

    # ── full distances ─────────────────────────────────────────────────────
    def distances(self, q, glosses, qm, cw,
                  band=None, k=None) -> np.ndarray:
        band = self.pr["band"] if band is None else band
        k    = self.pr["k_avg"] if k is None else k
        out  = np.full((len(glosses), self.P + 1), np.nan)
        fix  = self._fix(qm)
        for i, g in enumerate(glosses):
            r = self.refs(g)
            if r is None:
                continue
            d = np.sort(
                _part_many(q, r, self.sl, cw, qm, band, self.pr["end_slack"]),
                axis=0)
            out[i] = d[:min(k, len(d))].mean(0) * fix
        return out

    def normalise(self, draw, glosses) -> np.ndarray:
        out = np.full_like(draw, np.nan)
        for i, g in enumerate(glosses):
            out[i] = draw[i] / self.scale(g)
        return out

    def weights(self, glosses, cw) -> np.ndarray:
        W = np.tile(cw.astype(np.float64), (len(glosses), 1))
        for i, g in enumerate(glosses):
            act = self.active.get(g)
            if act is not None:
                W[i] *= np.where(act, 1.0, 0.35)
        return W

    # ── chamfer distance (secondary tie-breaker) ───────────────────────────
    def _cham(self, a: np.ndarray, b: np.ndarray, cw: np.ndarray) -> np.ndarray:
        out = np.empty(self.P + 1)
        tot = 0.0
        for p, (s, t) in enumerate(self.sl):
            A = a[:, s:t]
            B = b[:, s:t]
            d = np.sqrt(
                np.maximum(((A[:, None, :] - B[None, :, :]) ** 2).sum(-1), 0.0)
            )
            out[p] = 0.5 * (d.min(1).mean() + d.min(0).mean())
            tot += float(cw[p]) * out[p]
        out[self.P] = tot / max(float(cw.sum()), 1e-6)
        return out

    def chamfer_scale(self, g: str) -> np.ndarray:
        if g in self.cham_scales:
            return self.cham_scales[g]
        r = self.refs(g)
        s = self.gscale.copy()
        if r is not None and len(r) >= 3:
            idx = self._sample_idx(len(r), 3)
            vals = []
            for i in idx:
                others = [j for j in range(len(r)) if j != i][:4]
                vals.append(
                    np.mean([self._cham(r[i], r[j], self.base_w) for j in others], 0)
                )
            s = np.maximum(np.median(np.asarray(vals), 0), 1e-4)
        self.cham_scales[g] = s
        return s

    def chamfer_dist(self, q: np.ndarray, g: str, cw: np.ndarray) -> np.ndarray:
        r = self.refs(g)
        if r is None:
            return np.full(self.P + 1, np.nan)
        d = np.sort(np.asarray([self._cham(q, x, cw) for x in r]), 0)
        return d[:min(3, len(d))].mean(0)


# ═══════════════════════════════════════════════════════════════════════════════
# FUSION + DECISION  (direct port from dl_nondl_recognize.py)
# ═══════════════════════════════════════════════════════════════════════════════

def _softmax(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - x.max())
    return e / e.sum()


def _fuse_scores(p, r, pr):
    dl_rel = (p / max(float(p.max()), 1e-9)) ** (1.0 / max(pr["dl_temp"], 1e-3))
    fin    = np.isfinite(r)
    dtw_rel = np.ones(len(r))
    if fin.any():
        rmin = max(float(r[fin].min()), 1e-6)
        dtw_rel[fin]  = (rmin / np.maximum(r[fin], 1e-6)) ** pr["pow"]
        dtw_rel[~fin] = float(dtw_rel[fin].mean())
    score = pr["w_dl"] * dl_rel + pr["w_dtw"] * dtw_rel
    return score, dl_rel, dtw_rel


def _decide(ev: dict, pr: dict, deep_r: Optional[dict] = None,
            rule: str = "v2") -> dict:
    p = ev["p"]
    r = ev["r"].copy()
    if deep_r:
        for i, v in deep_r.items():
            if np.isfinite(v):
                r[i] = v

    C, n_dl   = len(p), ev["n_dl"]
    fused, dl_rel, dtw_rel = _fuse_scores(p, r, pr)

    dl_order  = [int(i) for i in np.argsort(-p, kind="stable")]
    dtw_order = [int(i)
                 for i in np.argsort(np.where(np.isfinite(r), r, np.inf),
                                     kind="stable")
                 if np.isfinite(r[i])]

    dl_set  = set(range(n_dl))
    dtw_set = set(dtw_order[:pr["top_n"]])
    by_fused = [int(i) for i in np.argsort(-fused, kind="stable")]
    inter    = [i for i in by_fused if i in dl_set and i in dtw_set]
    gall     = by_fused[0]

    p1 = float(p[dl_order[0]])
    p2 = float(p[dl_order[1]]) if C > 1 else 0.0
    dl_strong = (p1 >= pr["p_hi"]) or ((p1 - p2) >= pr["m_hi"])

    if dtw_order:
        rb = float(r[dtw_order[0]])
        rs = float(r[dtw_order[1]]) if len(dtw_order) > 1 else rb * 3.0
        dmargin = (rs - rb) / max(rb, 1e-6)
    else:
        rb, dmargin = float("inf"), 0.0

    dtw_strong = (rb <= pr["r_good"]) and (dmargin >= pr["d_margin"])

    if inter:
        finalists = [
            inter[0],
            inter[1] if len(inter) > 1 else by_fused[min(1, C - 1)],
        ]
        if gall not in inter:
            finalists = [inter[0], gall]
    else:
        d0    = dl_order[0]
        other = gall if gall != d0 else (dtw_order[0] if dtw_order else d0)
        finalists = [d0, other]

    finalists = list(dict.fromkeys(finalists))
    gap = (abs(float(fused[finalists[0]] - fused[finalists[1]]))
           if len(finalists) > 1 else 1.0)
    want_deep = (gap < pr["close_gap"]) or (not inter) or (gall not in inter)

    if rule == "v1":
        if inter:
            win, flag = inter[0], "consensus"
        else:
            win, flag = dl_order[0], "DL kept"
    else:
        if inter:
            win, flag = inter[0], "consensus"
            if (gall not in inter
                    and (fused[gall] - fused[inter[0]]) > pr["rescue_gap"]
                    and not dl_strong
                    and np.isfinite(r[gall])
                    and r[gall] <= pr["r_ok"]):
                win, flag = gall, "rescued"
        else:
            if dl_strong or not dtw_strong:
                win, flag = dl_order[0], "DL kept"
            else:
                win, flag = gall, "DTW led"

    ranking = [win] + [i for i in by_fused if i != win]
    second  = ranking[1] if len(ranking) > 1 else win
    gap     = float(fused[win] - fused[second])
    gnorm   = float(np.clip(gap / 0.25, 0.0, 1.0))

    conf = float(np.clip(
        0.45 * dl_rel[win] + 0.35 * dtw_rel[win] + 0.20 * gnorm, 0, 1))

    qual = str(ev.get("note", ""))
    low = (
        flag in ("DL kept", "DTW led", "rescued")
        or gap < pr["low_gap"]
        or rb > 1.60
        or (p1 < 0.25 and dmargin < 0.08)
        or qual.startswith("single frame")
        or qual.startswith("hands absent")
    )

    return dict(
        win=win, ranking=ranking, flag=flag, low=low,
        conf=conf, gap=gap, fused=fused, dl_rel=dl_rel, dtw_rel=dtw_rel,
        inter=inter, dl_order=dl_order, dtw_order=dtw_order,
        finalists=finalists, want_deep=want_deep, deep=bool(deep_r),
        r=r, p1=p1, dl_margin=p1 - p2, r_best=rb, d_margin=dmargin,
    )


# Singleton engine state
_lock  = threading.Lock()
_bank: Optional[PartBank] = None
_pmap: Optional[dict]     = None
_base_w: Optional[np.ndarray] = None
_classes: list[str] = []
_active_pr: dict = dict(PR)
_ready = False
_features_dir: Optional[Path] = None
_tuned_path: Optional[str] = None
_part_map_path: Optional[str] = None

RECOGNITION_SETTINGS = {
    "rule": "v2",
    "part_on": True,
    "use_mask": True,
    "n_frames": N_FRAMES,
    "n_features": N_FEATURES,
    "dtw_n_content": DTW_N_CONTENT,
    "min_real_frames": MIN_REAL_FRAMES,
    "pr": dict(PR),
    "part_w": dict(PART_W_DEFAULTS),
}


def get_recognition_config() -> dict:
    """Return the active centralized recognition configuration."""
    with _lock:
        return {
            "rule": "v2",
            "part_on": True,
            "use_mask": True,
            "n_frames": N_FRAMES,
            "n_features": N_FEATURES,
            "dtw_n_content": DTW_N_CONTENT,
            "min_real_frames": MIN_REAL_FRAMES,
            "dtw_ready": _ready,
            "part_names": list(_pmap["names"]) if _pmap else [],
            "features_dir": str(_features_dir) if _features_dir else None,
            "tuned_params_path": _tuned_path,
            "part_map_path": _part_map_path,
            "numba": _NUMBA_OK,
            "pr": dict(_active_pr),
            "part_w": dict(PART_W_DEFAULTS),
        }


def _load_part_map(run_dir: Path, n_content: int) -> tuple[dict, Optional[str]]:
    candidates: list[Path] = []
    if os.environ.get("WBSL_DTW_PART_MAP"):
        candidates.append(Path(os.environ["WBSL_DTW_PART_MAP"]))
    candidates += [
        run_dir / "part_map.json",
        Path(__file__).resolve().parent.parent / "model_training_zone" / "part_map.json",
    ]
    for pmap_file in candidates:
        if not pmap_file.exists():
            continue
        try:
            raw = json.loads(pmap_file.read_text(encoding="utf-8"))
            if raw.get("mode") == "single" or raw.get("names") == ["ALL"]:
                return _single_map(n_content), str(pmap_file)
            pmap = _rebuild_from_groups(raw.get("groups", {}), n_content, "auto")
            logger.info(f"[DTW] part map loaded from {pmap_file}: {pmap['names']}")
            return pmap, str(pmap_file)
        except Exception as exc:
            logger.warning(f"[DTW] could not load part map {pmap_file} ({exc})")
    logger.warning("[DTW] part_map.json NOT FOUND — falling back to SINGLE-CHANNEL DTW.")
    return _single_map(n_content), None


def init_engine(run_dir: Path, classes: list[str]) -> bool:
    global _bank, _pmap, _base_w, _classes, _active_pr, _ready
    global _features_dir, _tuned_path, _part_map_path
    if not _NUMBA_OK:
        logger.warning("[DTW] engine not initialised (numba missing).")
        return False

    env_feats = os.environ.get("WBSL_DTW_FEATURES_DIR")
    feature_dir = Path(env_feats) if env_feats else run_dir / "training_data" / "features"
    if not feature_dir.is_dir():
        logger.warning(f"[DTW] no features dir at {feature_dir} — engine disabled.")
        return False

    available = {p.stem for p in feature_dir.glob("*.npy")}
    sign_classes = [c for c in classes if c in available]
    if not sign_classes:
        logger.warning("[DTW] no matching .npy reference files — engine disabled.")
        return False

    pr = dict(PR)
    part_mult: dict[str, float] = {}
    tuned_path: Optional[str] = None
    tune_candidates: list[Path] = []
    if os.environ.get("WBSL_DTW_TUNED"):
        tune_candidates.append(Path(os.environ["WBSL_DTW_TUNED"]))
    tune_candidates += [
        run_dir / "hybrid_v2_tuned.json",
        Path(__file__).resolve().parent.parent / "model_training_zone" / "hybrid_v2_tuned.json",
    ]
    for cand in tune_candidates:
        if cand.exists():
            try:
                blob = json.loads(cand.read_text(encoding="utf-8"))
                pr.update(blob.get("params", {}))
                part_mult = blob.get("part_mult", {})
                tuned_path = str(cand)
                logger.info(f"[DTW] loaded tuned params from {cand}")
                break
            except Exception as exc:
                logger.warning(f"[DTW] could not load {cand.name}: {exc}")
    if tuned_path is None:
        logger.warning("[DTW] no hybrid_v2_tuned.json found — using DEFAULT PR.")

    pmap, pmap_path = _load_part_map(run_dir, DTW_N_CONTENT)
    if pmap.get("mode") == "single":
        logger.warning("[DTW] SINGLE-CHANNEL DTW ACTIVE — v2 parity requires part_map.json.")
    names = pmap["names"]
    base_w = np.array(
        [PART_W_DEFAULTS.get(n, 0.6) * float(part_mult.get(n, 1.0)) for n in names],
        np.float32,
    )
    logger.info(f"[DTW] features={feature_dir} | classes={len(sign_classes)} | channels={names}")
    try:
        _kernel_warmup()
        bank = PartBank(feature_dir, sign_classes, pmap, base_w, pr, preload=True)
    except Exception as exc:
        logger.error(f"[DTW] PartBank init failed: {exc}")
        return False

    with _lock:
        _bank, _pmap, _base_w = bank, pmap, base_w
        _classes, _active_pr, _ready = sign_classes, pr, True
        _features_dir, _tuned_path, _part_map_path = feature_dir, tuned_path, pmap_path
    logger.info("[DTW] engine ready.")
    return True


def is_ready() -> bool:
    return _ready


def _hold_valid(arr: np.ndarray) -> np.ndarray:
    """Fill each invalid frame with the NEAREST valid frame (v2 parity)."""
    out = arr.copy()
    F = out.shape[0]
    if F == 0:
        return out
    flat = out.reshape(F, -1)
    valid = np.isfinite(flat).all(axis=1)
    if valid.all() or not valid.any():
        return out
    idx = np.flatnonzero(valid)
    for i in np.flatnonzero(~valid):
        flat[i] = flat[int(idx[np.argmin(np.abs(idx - i))])]
    return out


def _select_indices(complete: np.ndarray, max_gap: int = 5) -> list[int] | None:
    """Select N_FRAMES evenly spaced complete frames (mirrors V1._select)."""
    F = len(complete)
    if F == 0:
        return None
    nxt = np.empty(F, int)
    cur = -1
    for i in range(F - 1, -1, -1):
        if complete[i]:
            cur = i
        nxt[i] = cur
    positions = np.floor(np.arange(N_FRAMES) * (F - 1) / (N_FRAMES - 1) + 0.5).astype(int)
    chosen = []
    for p in positions:
        ci = int(nxt[p])
        if ci < 0 or ci - p > max_gap:
            return None
        chosen.append(ci)
    return chosen


def _stretch_indices(complete: np.ndarray) -> list[int] | None:
    """Stretch available complete frames to N_FRAMES (mirrors V1._stretch)."""
    idx = np.flatnonzero(complete)
    if len(idx) == 0:
        return None
    pos = np.floor(np.arange(N_FRAMES) * (len(idx) - 1) / (N_FRAMES - 1) + 0.5).astype(int)
    return [int(idx[p]) for p in pos]


def _variant_idx(chosen: list[int], kind: int) -> list[int]:
    n = len(chosen)
    t = np.linspace(0.0, 1.0, n)
    if kind == 0:
        m = t
    elif kind == 1:
        m = t ** 0.88
    elif kind == 2:
        m = t ** 1.14
    else:
        m = 0.07 + 0.86 * t
    pos = np.clip(np.round(m * (n - 1)).astype(int), 0, n - 1)
    return [int(chosen[i]) for i in pos]


def build_clip2(frames: list[dict | None], duration: float, n_tta: int = 4) -> dict | None:
    """
    Exact port of build_clip2() from dl_nondl_recognize_v2.py.
    Returns dict(feats, variants, note, real, parts) or None if no valid frames.
    """
    from backend.extract import (
        complete_mask_single,
        frame_features,
        frame_in_use,
    )

    valid_frames = [f for f in frames if f is not None]
    if not valid_frames:
        return None

    W = int(valid_frames[0]["W"])
    H = int(valid_frames[0]["H"])
    F = len(frames)

    pose = np.full((F, 8, 4), np.nan, np.float32)
    pose[:, :, 3] = 0.0
    hands = np.full((F, 2, 21, 3), np.nan, np.float32)
    face = np.full((F, len(valid_frames[0]["face"]), 3), np.nan, np.float32)
    face_ok = np.zeros(F, bool)
    in_use = np.zeros((F, 2), bool)
    held = np.zeros((F, 2), bool)

    for i, fr in enumerate(frames):
        if fr is None:
            continue
        pose[i] = fr["pose"]
        hands[i] = fr["hands"]
        face[i] = fr["face"]
        face_ok[i] = bool(fr["face_ok"])
        in_use[i] = fr["in_use"] if "in_use" in fr else frame_in_use(fr["pose"], W, H)
        if "held" in fr:
            held[i] = fr["held"]

    miss_l = in_use[:, 0].astype(bool) & np.isnan(hands[:, 0, 0, 0])
    miss_r = in_use[:, 1].astype(bool) & np.isnan(hands[:, 1, 0, 0])
    bad_l = miss_l | held[:, 0]
    bad_r = miss_r | held[:, 1]
    bad_body = ~np.isfinite(pose[:, :, 0]).all(1)
    bad_face = ~face_ok
    n_miss_raw = int((miss_l | miss_r).sum())
    n_held = int(held.any(1).sum())

    pose_f = _hold_valid(pose)
    hands_f = _hold_valid(hands)
    face_f = _hold_valid(face)

    vis_nan = np.isnan(pose[:, :, 0])
    pose_f[:, :, 3] = np.where(
        vis_nan, 0.9, np.nan_to_num(pose_f[:, :, 3], nan=0.0)
    )
    face_ok_f = face_ok | np.isfinite(face_f).all(axis=(1, 2))

    still_nan = np.isnan(hands_f[:, :, 0, 0])
    iu = in_use.copy()
    iu[:, :2] &= ~still_nan[:, :2]

    complete = np.array(
        [complete_mask_single(pose_f[i], hands_f[i], bool(face_ok_f[i]), iu[i], W, H)
         for i in range(F)],
        dtype=bool,
    )

    note = "ok"
    chosen = _select_indices(complete)
    if chosen is None:
        chosen = _stretch_indices(complete)
        if chosen is not None:
            note = f"stretched from {int(complete.sum())}/{F} frames"
    if chosen is None:
        iu3 = iu.copy()
        iu3[:, :2] = False
        c3 = np.array(
            [complete_mask_single(pose_f[i], hands_f[i], bool(face_ok_f[i]), iu3[i], W, H)
             for i in range(F)],
            dtype=bool,
        )
        chosen = _select_indices(c3) or _stretch_indices(c3)
        if chosen is not None:
            iu, note = iu3, "hands absent; pose-only geometry"
    if chosen is None:
        def _frac_finite(a):
            flat = np.isfinite(a).reshape(F, -1)
            return flat.mean(axis=1) if flat.shape[1] else np.zeros(F)

        score = (
            2.0 * _frac_finite(hands_f)
            + 1.0 * _frac_finite(pose_f)
            + 0.3 * _frac_finite(face_f)
        )
        b = int(np.argmax(score))
        chosen = [b] * N_FRAMES
        note = f"single frame {b} held (very low quality)"

    if note == "ok" and (n_miss_raw or n_held):
        note = f"filled {n_miss_raw}/{F} missing-hand frames ({n_held} motion-held)"

    ch = np.asarray(chosen, int)
    parts = {
        "LH": ~bad_l[ch],
        "RH": ~bad_r[ch],
        "BOTH": (~bad_l & ~bad_r)[ch],
        "BODY": ~bad_body[ch],
        "FACE": ~bad_face[ch],
        "REST": (~bad_l & ~bad_r & ~bad_body)[ch],
        "META": ~(bad_l | bad_r)[ch],
        "ALL": ~(bad_l | bad_r)[ch],
    }
    real = parts["ALL"]
    if int(real.sum()) < MIN_REAL_FRAMES:
        parts = {k: np.ones(N_FRAMES, bool) for k in parts}
        real = parts["ALL"]

    def make(idxs):
        with np.errstate(all="ignore"):
            f = np.stack(
                [frame_features(pose_f[i], hands_f[i], face_f[i], iu[i], W, H, duration)
                 for i in idxs]
            )
        return np.nan_to_num(
            f.astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0
        )[None]

    feats = make(chosen)
    variants = [feats]
    for kind in range(1, max(int(n_tta), 1)):
        variants.append(make(_variant_idx(chosen, kind)))

    return dict(
        feats=feats,
        variants=variants,
        note=note,
        real=real,
        parts=parts,
    )


def build_clip_from_frames(frames: list[dict | None], duration: float) -> np.ndarray | None:
    """Backwards-compatible wrapper returning (N_FRAMES, N_FEATURES) float32 array."""
    clip = build_clip2(frames, duration, n_tta=1)
    return clip["feats"][0] if clip is not None else None


def channel_masks(parts: dict, names: list[str], use_mask: bool = True):
    P = len(names)
    if not use_mask or not parts:
        return np.ones((P, N_FRAMES), np.float32), np.ones(P), False
    qm = np.stack([parts.get(n, parts["ALL"]).astype(np.float32) for n in names])
    n = qm.sum(1)
    ok = n >= MIN_REAL_FRAMES
    fallback = False
    if not ok.any():
        qm = np.ones((P, N_FRAMES), np.float32)
        ok = np.ones(P, bool)
        n = qm.sum(1)
        fallback = True
    rel = np.where(ok, 0.35 + 0.65 * (n / N_FRAMES), 0.0)
    return np.ascontiguousarray(qm, np.float32), rel, fallback


def _tta_variants(clip: np.ndarray, n_tta: int = 4) -> list[np.ndarray]:
    """Build temporal test-time augmentation variants from a (1, 64, 98) clip,
    matching _variant_idx() in dl_nondl_recognize.py."""
    base = clip[0] if clip.ndim == 3 else clip  # (64, 98)
    n = base.shape[0]
    t = np.linspace(0.0, 1.0, n)
    variants = [base[None].astype(np.float32)]
    for kind in range(1, max(int(n_tta), 1)):
        if kind == 1:
            m = t ** 0.88
        elif kind == 2:
            m = t ** 1.14
        else:
            m = 0.07 + 0.86 * t
        pos = np.clip(np.round(m * (n - 1)).astype(int), 0, n - 1)
        variants.append(base[pos][None].astype(np.float32))
    return variants


def _dl_probs(onnx_session, input_name: str, variants: list[np.ndarray]) -> tuple[np.ndarray, float]:
    """Average softmax probabilities over TTA variants with [0.40, 0.20, 0.20, 0.20]."""
    w = np.asarray([0.40, 0.20, 0.20, 0.20][:len(variants)], np.float64)
    w /= w.sum()
    ps = []
    for v in variants:
        logits = onnx_session.run(None, {input_name: v})[0][0]
        ps.append(_softmax(logits.astype(np.float64)))
    ps_arr = np.asarray(ps)
    p = (w[:, None] * ps_arr).sum(0)
    tops = ps_arr.argmax(1)
    stability = float(np.mean(tops == tops[0]))
    return p, stability


def _deep_pair(
    bank: PartBank,
    q: np.ndarray,
    qm: np.ndarray,
    cw: np.ndarray,
    alpha: float,
    beta: float,
    cands: list[str],
    pr: dict,
    idxs: list[int],
) -> dict[int, float]:
    """Deep DTW + Chamfer tie-breaker on close finalists, matching deep_pair()
    in dl_nondl_recognize.py."""
    out: dict[int, float] = {}
    wch = pr["chamfer_w"]
    for i in idxs:
        g = cands[i]
        dd = bank.distances(q, [g], qm, cw, pr["deep_band"], pr["deep_k"])
        dn = bank.normalise(dd, [g])
        W  = bank.weights([g], cw)

        r_dtw = float(_make_r(dn[:, :bank.P], dn[:, bank.P], W, alpha, beta)[0])
        r_final = r_dtw

        if wch > 0:
            try:
                cd = bank.chamfer_dist(q, g, cw)[None, :]
                cs = bank.chamfer_scale(g)[None, :]
                rc = float(_make_r(
                    cd[:, :bank.P] / cs[:, :bank.P],
                    cd[:, bank.P] / cs[:, bank.P],
                    W, alpha, beta,
                )[0])
                if np.isfinite(rc) and np.isfinite(r_dtw):
                    r_final = (1.0 - wch) * r_dtw + wch * rc
            except Exception:
                pass

        out[i] = r_final
    return out


# ═══════════════════════════════════════════════════════════════════════════════
# MAIN ENTRY POINT
# ═══════════════════════════════════════════════════════════════════════════════

def hybrid_recognize(
    clip,
    onnx_session,
    input_name: str,
    all_classes: list[str],
) -> dict:
    if isinstance(clip, dict):
        clip_arr = clip["feats"]
        variants = clip["variants"]
        parts = clip.get("parts")
        note = clip.get("note", "ok")
    else:
        clip_arr = clip[None] if clip.ndim == 2 else clip
        variants = _tta_variants(clip_arr, PR["tta"])
        parts = None
        note = "ok"

    if not _ready:
        return _pure_onnx(clip_arr, onnx_session, input_name, all_classes)

    with _lock:
        bank = _bank
        base_w = _base_w.copy()
        pr = dict(_active_pr)
        sign_cls = list(_classes)

    variants = variants[:max(int(pr["tta"]), 1)]
    p_all, stab = _dl_probs(onnx_session, input_name, variants)
    if len(p_all) != len(all_classes):
        return _pure_onnx(clip_arr, onnx_session, input_name, all_classes)

    cls_index = {c: i for i, c in enumerate(all_classes)}
    bank_indices = [cls_index[c] for c in sign_cls if c in cls_index]
    if not bank_indices:
        return _pure_onnx(clip_arr, onnx_session, input_name, all_classes)

    q_full = clip_arr[0]
    q = np.ascontiguousarray(q_full[:, :DTW_N_CONTENT][:, bank.perm], np.float32)
    qm, rel, fb = channel_masks(parts, bank.names, use_mask=bool(parts))
    if fb:
        note = (f"{note} | masks fell back to all frames"
                if note != "ok" else "masks fell back to all frames")
    cw = np.ascontiguousarray(base_w * rel, np.float32)
    alpha = pr["alpha"]
    beta = pr["beta"]

    # v2 parity: DL top-N over ALL classes, screen top over bank classes,
    # union in GLOBAL class space. Missing-ref candidates keep r = NaN.
    dl_idx = [int(i) for i in np.argsort(-p_all)[:pr["top_n"]]]
    scr = bank.screen(q, qm, cw, alpha, beta)
    scr_top = [int(i) for i in np.argsort(np.where(np.isfinite(scr), scr, np.inf))
               if np.isfinite(scr[i])][:max(pr["screen_top"], 0)]
    scr_global = [bank_indices[i] for i in scr_top]
    U = dl_idx + [g for g in scr_global if g not in dl_idx]
    cands = [all_classes[i] for i in U]

    draw = bank.distances(q, cands, qm, cw)
    rn = bank.normalise(draw, cands)
    W = bank.weights(cands, cw)
    rch, rj = rn[:, :bank.P], rn[:, bank.P]
    r = _make_r(rch, rj, W, alpha, beta)

    p_c = p_all[U]
    ev = dict(p=p_c, r=r, n_dl=len(dl_idx), note=note)
    dec0 = _decide(ev, pr, None, rule="v2")
    deep_r = None
    if dec0["want_deep"] and len(dec0["finalists"]) > 1:
        deep_r = _deep_pair(bank, q, qm, cw, alpha, beta, cands, pr, dec0["finalists"])
    dec = _decide(ev, pr, deep_r, rule="v2")

    win_cand = cands[dec["win"]]
    win_conf = float(dec["conf"])
    ranking = dec["ranking"]
    top_fused = max(float(dec["fused"][ranking[0]]), 1e-9) if ranking else 1.0
    top3 = [
        {
            "label": cands[i],
            "confidence": float(np.clip(
                dec["fused"][i] / top_fused * win_conf if i != dec["win"] else win_conf,
                0.0, 1.0)),
            "dl_prob": float(p_c[i]),
        }
        for i in ranking[:3]
    ]
    margin = float(p_c[dec["ranking"][0]] - p_c[dec["ranking"][1]]
                   if len(ranking) > 1 else 1.0)

    p_used = np.asarray(ev["p"], np.float64)
    rch_win = rch[dec["win"]]
    debug = {
        "rule": "v2",
        "part_on": True,
        "win": int(dec["win"]),
        "candidates": list(cands),
        "ranking": [int(i) for i in dec["ranking"]],
        "dl_order": [int(i) for i in dec["dl_order"]],
        "dtw_order": [int(i) for i in dec["dtw_order"]],
        "fused": [float(v) for v in dec["fused"]],
        "p": [float(v) for v in p_used],
        "r": [float(v) if np.isfinite(v) else None for v in dec["r"]],
        "part_names": list(bank.names),
        "part_r": [float(v) if np.isfinite(v) else None for v in rch_win],
        "p1": float(dec["p1"]),
        "dl_margin": float(dec["dl_margin"]),
        "d_margin": float(dec["d_margin"]),
        "gap": float(dec["gap"]),
        "deep": bool(dec["deep"]),
        "mask_fallback": bool(fb),
    }

    return {
        "label": win_cand,
        "confidence": win_conf,
        "margin": margin,
        "top3": top3,
        "flag": dec["flag"],
        "low": bool(dec["low"]),
        "note": note,
        "tta_stability": stab,
        "r_best": float(dec["r_best"]) if np.isfinite(dec["r_best"]) else None,
        "dtw_active": True,
        "debug": debug,
    }


def _pure_onnx(clip, session, input_name, all_classes) -> dict:
    """Fallback: plain softmax over ONNX logits."""
    logits = session.run(None, {input_name: clip.astype(np.float32)})[0][0]
    probs  = _softmax(logits.astype(np.float64))
    order  = np.argsort(probs)[::-1][:3]
    top_p  = float(probs[order[0]])
    margin = float(probs[order[0]] - probs[order[1]]) if len(order) > 1 else 1.0
    return {
        "label":      all_classes[int(order[0])],
        "confidence": top_p,
        "margin":     margin,
        "top3":       [{"label": all_classes[int(i)], "confidence": float(probs[i])}
                       for i in order],
        "flag":       "ONNX only",
        "dtw_active": False,
    }

```

---

# FILE: `backend/extract.py`

```python
"""
98-dim feature extraction for the temporal sign-recognition model.

The feature math mirrors model_training_zone/extract.py. The model accepts
raw (batch, 64, 98) float32 features; standardization is part of the ONNX graph.
"""

import contextlib
import ctypes
import logging
import math
import os
import sys
import time

os.environ["GLOG_minloglevel"] = "2"
os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"
os.environ["ABSL_MIN_LOG_LEVEL"] = "2"
os.environ.setdefault("MEDIAPIPE_DISABLE_LOGGING", "1")
logging.getLogger("absl").setLevel(logging.ERROR)

import numpy as np
import mediapipe as mp

from backend.pose import (
    POSE_INDICES,
    P_LSH,
    P_RSH,
    P_LEL,
    P_REL,
    P_LWR,
    P_RWR,
    P_LHIP,
    P_RHIP,
    VIS_MIN,
)

N_FEATURES = 98
N_FRAMES = 64
HAND_IDX = [0, 1, 4, 5, 8, 9, 12, 13, 16, 17, 20]
H_MID_BASE, H_INDEX_BASE, H_PINKY_BASE = 5, 3, 9
HAND_MARGIN_SW = 0.05
REST_SHOULDER_FACTOR = 1.3
RESCUE_MAX_DIST = 0.30

AVATAR_FACE = [
    10, 152, 234, 454, 70, 105, 107, 300, 334, 336,
    159, 145, 386, 374, 1, 61, 291, 0, 17,
]
FACE_CACHE_IDX = AVATAR_FACE + [13, 14]
FI = {idx: k for k, idx in enumerate(FACE_CACHE_IDX)}

TRIGGER_FRAMES = 3
PRE_ROLL = 8
END_FRAMES = 10
KEEP_TAIL = 2
MAX_GAP = 5

RAISE_START_MARGIN = 0.10
RAISE_STOP_MARGIN = 0.05
RAISE_CONFIRM_FRAMES = 3
LOWER_CONFIRM_FRAMES = 6
MAX_SPAN_S = 7.0
MIN_SPAN_FRAMES = 12
HOLD_MAX_AGE = 4
LIVE_WIDTH = 480


@contextlib.contextmanager
def _suppress_c_stderr():
    old_fd = None
    stderr_file = None
    ucrt = None
    try:
        if sys.platform == "win32":
            ucrt = ctypes.CDLL("ucrtbase.dll")
            iob_func = getattr(ucrt, "__acrt_iob_func")
            iob_func.restype = ctypes.c_void_p
            iob_func.argtypes = [ctypes.c_uint]
            stderr_file = iob_func(2)
            old_fd = os.dup(2)
            ucrt.freopen.restype = ctypes.c_void_p
            ucrt.freopen.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_void_p]
            ucrt.freopen(b"NUL", b"w", stderr_file)
        else:
            old_fd = os.dup(2)
            devnull = os.open(os.devnull, os.O_WRONLY)
            os.dup2(devnull, 2)
            os.close(devnull)
    except Exception:
        pass
    try:
        yield
    finally:
        try:
            if sys.platform == "win32" and ucrt and stderr_file and old_fd is not None:
                ucrt.fflush.argtypes = [ctypes.c_void_p]
                ucrt.fflush(stderr_file)
                time.sleep(0.15)
                ucrt.fflush(stderr_file)
                os.dup2(old_fd, 2)
                os.close(old_fd)
            elif old_fd is not None:
                os.dup2(old_fd, 2)
                os.close(old_fd)
        except Exception:
            pass


with _suppress_c_stderr():
    _holistic = mp.solutions.holistic.Holistic(
        static_image_mode=False,
        model_complexity=0,
        smooth_landmarks=True,
        refine_face_landmarks=False,
        min_detection_confidence=0.5,
        min_tracking_confidence=0.5,
    )
    _hands_det = mp.solutions.hands.Hands(
        static_image_mode=True,
        max_num_hands=2,
        min_detection_confidence=0.4,
    )


def _lm(landmarks, idx_list):
    return np.array(
        [(landmarks[i].x, landmarks[i].y, landmarks[i].z) for i in idx_list],
        np.float32,
    )


def frame_in_use(pose: np.ndarray, W: int, H: int) -> np.ndarray:
    """Return whether each wrist is raised above the signer's rest line."""
    out = np.zeros(2, bool)
    sl = pose[P_LSH, :2].astype(np.float64) * [W, H]
    sr = pose[P_RSH, :2].astype(np.float64) * [W, H]
    if not (np.isfinite(sl).all() and np.isfinite(sr).all()):
        return out
    sw = float(np.linalg.norm(sl - sr))
    if sw < 1e-6:
        return out
    if pose[P_LHIP, 3] >= VIS_MIN and pose[P_RHIP, 3] >= VIS_MIN:
        rest_y = (pose[P_LHIP, 1] + pose[P_RHIP, 1]) / 2.0 * H
    else:
        rest_y = (sl[1] + sr[1]) / 2.0 + REST_SHOULDER_FACTOR * sw
    for h, wi in enumerate((P_LWR, P_RWR)):
        y = pose[wi, 1]
        if np.isfinite(y):
            out[h] = (rest_y - y * H) > HAND_MARGIN_SW * sw
    return out


def enhance_image(frame: np.ndarray) -> np.ndarray:
    """Adaptive gamma + CLAHE lighting normalization matching dl_nondl_recognize_v2.py."""
    import cv2

    g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    m, s = float(g.mean()), float(g.std())
    if 90 < m < 170 and s > 50:
        return frame
    out = frame
    if m < 90 or m > 170:
        gamma = float(
            np.clip(math.log(115 / 255) / math.log(max(m, 1) / 255), 0.55, 1.8)
        )
        lut = (255 * (np.arange(256) / 255) ** gamma).astype(np.uint8)
        out = cv2.LUT(out, lut)
    lab = cv2.cvtColor(out, cv2.COLOR_BGR2LAB)
    lab[..., 0] = cv2.createCLAHE(
        clipLimit=3.0 if s < 35 else 2.0,
        tileGridSize=(8, 8),
    ).apply(lab[..., 0])
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)


def _rescue_hands_roi(
    rgb: np.ndarray,
    pose: np.ndarray,
    hands: np.ndarray,
    in_use: np.ndarray,
) -> np.ndarray:
    """Multi-scale ROI hand rescue + full-frame fallback (dl_nondl_recognize_v2.py)."""
    import cv2

    missing = [h for h in (0, 1) if in_use[h] and np.isnan(hands[h, 0, 0])]
    if not missing:
        return hands

    H, W = rgb.shape[:2]

    def roi(c, frac):
        s = int(min(max(frac * max(W, H), 64), min(W, H)))
        x0 = int(np.clip(c[0] * W - s / 2, 0, W - s))
        y0 = int(np.clip(c[1] * H - s / 2, 0, H - s))
        crop = cv2.resize(
            np.ascontiguousarray(rgb[y0 : y0 + s, x0 : x0 + s]),
            (256, 256),
            interpolation=cv2.INTER_CUBIC,
        )
        r = _hands_det.process(crop)
        out = []
        for hl in r.multi_hand_landmarks or []:
            p = np.array(_lm(hl.landmark, range(21)), np.float32)
            p[:, 0] = (x0 + p[:, 0] * s) / W
            p[:, 1] = (y0 + p[:, 1] * s) / H
            p[:, 2] *= s / W
            out.append(p)
        return out

    def taken(p):
        return any(
            np.isfinite(hands[o, 0, 0])
            and np.hypot(*(hands[o, 0, :2] - p[0, :2])) < 0.03
            for o in (0, 1)
        )

    for h, wi in ((0, P_LWR), (1, P_RWR)):
        c = pose[wi, :2]
        if h not in missing or not np.isfinite(c).all():
            continue
        for frac in (0.30, 0.45, 0.60):
            best = None
            for p in roi(c, frac):
                d = float(np.hypot(*(p[0, :2] - c)))
                if d < RESCUE_MAX_DIST and not taken(p) and (best is None or d < best[0]):
                    best = (d, p)
            if best:
                hands[h] = best[1]
                break

    still = [h for h in missing if np.isnan(hands[h, 0, 0])]
    if still:
        r2 = _hands_det.process(rgb)
        if r2.multi_hand_landmarks:
            best = {}
            for hl in r2.multi_hand_landmarks:
                pts = _lm(hl.landmark, range(21))
                dists = [
                    float(np.hypot(*(pts[0, :2] - pose[wi, :2])))
                    if np.isfinite(pose[wi, :2]).all()
                    else 9e9
                    for wi in (P_LWR, P_RWR)
                ]
                h = int(np.argmin(dists))
                if (
                    h in still
                    and dists[h] < RESCUE_MAX_DIST
                    and (h not in best or dists[h] < best[h][0])
                ):
                    best[h] = (dists[h], pts)
            for h, (_, pts) in best.items():
                hands[h] = pts
    return hands


def make_hand_holder(max_age: int = HOLD_MAX_AGE):
    """A hand missing for <= max_age frames is carried by wrist translation."""
    state = {0: None, 1: None}

    def apply(pose: np.ndarray, hands: np.ndarray):
        held = np.zeros(2, bool)
        for h, wi in ((0, P_LWR), (1, P_RWR)):
            if np.isfinite(hands[h, 0, 0]):
                state[h] = (0, pose[wi, :2].copy(), hands[h].copy())
                continue
            st = state[h]
            if st is None:
                continue
            age, pw, ph = st
            age += 1
            if (
                age <= max_age
                and np.isfinite(pose[wi, :2]).all()
                and np.isfinite(pw).all()
            ):
                d = pose[wi, :2] - pw
                nh = ph.copy()
                nh[:, 0] += d[0]
                nh[:, 1] += d[1]
                hands[h] = nh
                held[h] = True
                state[h] = (age, pose[wi, :2].copy(), nh)
            else:
                state[h] = (age, pw, ph)
        return hands, held

    return apply


def raise_levels(pose: np.ndarray, W: int, H: int):
    levels = np.zeros(2, np.float64)
    fin = np.array([np.isfinite(pose[P_LWR, 1]), np.isfinite(pose[P_RWR, 1])])
    sl = pose[P_LSH, :2].astype(np.float64) * [W, H]
    sr = pose[P_RSH, :2].astype(np.float64) * [W, H]
    if not (np.isfinite(sl).all() and np.isfinite(sr).all()):
        return levels, fin, False
    sw = float(np.linalg.norm(sl - sr))
    if sw < 1e-6:
        return levels, fin, False
    if pose[P_LHIP, 3] >= VIS_MIN and pose[P_RHIP, 3] >= VIS_MIN:
        rest_y = (pose[P_LHIP, 1] + pose[P_RHIP, 1]) / 2.0 * H
    else:
        rest_y = (sl[1] + sr[1]) / 2.0 + REST_SHOULDER_FACTOR * sw
    for h, wi in enumerate((P_LWR, P_RWR)):
        if fin[h]:
            levels[h] = (rest_y - pose[wi, 1] * H) / sw
    return levels, fin, True


def raise_state(pose: np.ndarray, W: int, H: int) -> tuple[bool, bool]:
    """Return (raised_now, lowered_now) using v2 hysteresis thresholds."""
    levels, fin, ok = raise_levels(pose, W, H)
    if not ok or not fin.any():
        return False, False
    vals = levels[fin]
    return bool((vals > RAISE_START_MARGIN).any()), bool((vals < RAISE_STOP_MARGIN).all())


def process_holistic_frame(frame_bgr: np.ndarray) -> dict | None:
    """Enhance frame, run Holistic, and apply multi-scale ROI hand rescue."""
    import cv2

    fh, fw = frame_bgr.shape[:2]
    small = (
        cv2.resize(frame_bgr, (LIVE_WIDTH, int(round(fh * LIVE_WIDTH / fw))))
        if fw > LIVE_WIDTH
        else frame_bgr
    )
    small_enh = enhance_image(small)
    H_img, W_img = small_enh.shape[:2]
    rgb = cv2.cvtColor(small_enh, cv2.COLOR_BGR2RGB)
    rgb.flags.writeable = False
    res = _holistic.process(rgb)
    if not res.pose_landmarks:
        return None

    pose = np.full((8, 4), np.nan, np.float32)
    pose[:, 3] = 0.0
    landmarks = res.pose_landmarks.landmark
    for k, i in enumerate(POSE_INDICES):
        pose[k] = (
            landmarks[i].x,
            landmarks[i].y,
            landmarks[i].z,
            landmarks[i].visibility,
        )

    hands = np.full((2, 21, 3), np.nan, np.float32)
    for h, hand_landmarks in enumerate(
        (res.left_hand_landmarks, res.right_hand_landmarks)
    ):
        if hand_landmarks:
            hands[h] = _lm(hand_landmarks.landmark, range(21))

    in_use = frame_in_use(pose, W_img, H_img)
    hands = _rescue_hands_roi(rgb, pose, hands, in_use)

    face = np.full((len(FACE_CACHE_IDX), 3), np.nan, np.float32)
    face_ok = bool(res.face_landmarks)
    if face_ok:
        face = _lm(res.face_landmarks.landmark, FACE_CACHE_IDX)

    return {
        "pose": pose,
        "hands": hands,
        "face": face,
        "face_ok": face_ok,
        "in_use": in_use,
        "held": np.zeros(2, bool),
        "W": W_img,
        "H": H_img,
    }


def frame_features(pose, hands21, face, in_use, W, H, duration) -> np.ndarray:
    """Build the training-compatible 98-value feature vector for one frame."""
    sl = pose[P_LSH, :2].astype(np.float64) * [W, H]
    sr = pose[P_RSH, :2].astype(np.float64) * [W, H]
    origin = (sl + sr) / 2.0
    sw = float(np.linalg.norm(sl - sr))
    if not np.isfinite(sw) or sw < 1.0:
        return np.zeros(N_FEATURES, np.float32)
    xax = (sl - sr) / sw
    yax = np.array([xax[1], -xax[0]])

    def box_xy(xy_norm):
        d = np.asarray(xy_norm, np.float64) * [W, H] - origin
        return np.array([d @ xax, d @ yax]) / sw

    def box_pts(pts):
        d = pts[:, :2].astype(np.float64) * [W, H] - origin
        return np.stack(
            [
                d @ xax / sw,
                d @ yax / sw,
                -pts[:, 2].astype(np.float64) * W / sw,
            ],
            1,
        )

    forehead = box_xy(face[FI[10], :2])
    mouth = box_xy((face[FI[13], :2] + face[FI[14], :2]) / 2.0)
    chin = box_xy(face[FI[152], :2])
    face_box = (forehead, mouth, chin)

    handshape = np.zeros((2, 11, 3))
    palm_direction = np.zeros((2, 6))
    wrist_position = np.zeros((2, 2))
    wrist_face_distance = np.zeros((2, 3))
    hand_flags = np.zeros(2)

    for h in (0, 1):
        if not in_use[h]:
            continue
        points = hands21[h][HAND_IDX]
        if np.isnan(points).any():
            continue
        box = box_pts(points)
        relative = box - box[0]
        middle_base = relative[H_MID_BASE]
        palm = float(np.linalg.norm(middle_base)) + 1e-9
        phi = math.atan2(middle_base[0], middle_base[1])
        c, s = math.cos(phi), math.sin(phi)
        rotated = relative / palm
        handshape[h] = np.stack(
            [
                rotated[:, 0] * c - rotated[:, 1] * s,
                rotated[:, 0] * s + rotated[:, 1] * c,
                rotated[:, 2],
            ],
            1,
        )
        palm_direction[h, :3] = middle_base / palm
        normal = np.cross(relative[H_INDEX_BASE], relative[H_PINKY_BASE])
        if h == 0:
            normal = -normal
        palm_direction[h, 3:] = normal / (np.linalg.norm(normal) + 1e-9)
        wrist_position[h] = box[0, :2]
        for k in range(3):
            wrist_face_distance[h, k] = np.linalg.norm(
                box[0, :2] - face_box[k]
            )
        hand_flags[h] = 1.0

    elbows = np.concatenate(
        [box_xy(pose[P_LEL, :2]), box_xy(pose[P_REL, :2])]
    )
    head_vector = forehead - chin
    head = np.array(
        [
            mouth[0],
            mouth[1],
            math.atan2(head_vector[0], head_vector[1])
            if np.linalg.norm(head_vector) > 1e-6
            else 0.0,
        ]
    )
    features = np.concatenate(
        [
            handshape.ravel(),
            palm_direction.ravel(),
            wrist_position.ravel(),
            elbows,
            wrist_face_distance.ravel(),
            head,
            hand_flags,
            [duration],
        ]
    )
    assert features.shape[0] == N_FEATURES
    return features.astype(np.float32)


def complete_mask_single(pose, hands, face_ok, in_use, W, H) -> bool:
    """Return whether all landmarks needed for this frame were detected."""
    if not face_ok:
        return False
    visibility = pose[:4, 3]
    if not (np.isfinite(visibility).all() and (visibility >= VIS_MIN).all()):
        return False
    left_shoulder = pose[P_LSH, :2].astype(np.float64) * [W, H]
    right_shoulder = pose[P_RSH, :2].astype(np.float64) * [W, H]
    shoulder_width = float(np.linalg.norm(left_shoulder - right_shoulder))
    if not np.isfinite(shoulder_width) or shoulder_width <= 1.0:
        return False
    for h in (0, 1):
        if in_use[h]:
            if not np.isfinite(hands[h]).all():
                return False
            palm = np.linalg.norm(
                (hands[h, 9, :2] - hands[h, 0, :2]) * [W, H]
            )
            if not np.isfinite(palm) or palm <= 1.0:
                return False
    return True


def select_frames_from_span(features_with_idx: list) -> np.ndarray | None:
    """Select 64 evenly spaced complete frames from one sign span."""
    frame_count = len(features_with_idx)
    if frame_count == 0:
        return None

    complete = np.array([frame[2] for frame in features_with_idx], dtype=bool)
    next_complete = np.empty(frame_count, int)
    current = -1
    for i in range(frame_count - 1, -1, -1):
        if complete[i]:
            current = i
        next_complete[i] = current

    positions = np.floor(
        np.arange(N_FRAMES) * (frame_count - 1) / (N_FRAMES - 1) + 0.5
    ).astype(int)
    chosen = []
    for position in positions:
        complete_index = next_complete[position]
        if complete_index < 0 or complete_index - position > MAX_GAP:
            return None
        chosen.append(complete_index)

    return np.stack([features_with_idx[i][1] for i in chosen])
```

---

# FILE: `backend/main.py`

```python
"""
backend/main.py
Complete FastAPI backend for WBSL Bridge.
Loads the active 98-dim temporal model and serves sign recognition, avatar
simulation, TTS, STT, and Bengali NLG.

Run:
    cd "d:\\Download\\Projects\\WBSL Bridge"
    & ".venv\\Scripts\\python.exe" -m uvicorn backend.main:app --reload --port 8200
"""

import os
import logging
import math
import time

# Suppress noisy C++/native logging from TensorFlow Lite, MediaPipe, and Abseil
os.environ["GLOG_minloglevel"] = "2"
os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"
os.environ["ABSL_MIN_LOG_LEVEL"] = "2"
logging.getLogger("absl").setLevel(logging.ERROR)

import asyncio
import difflib
import json
import re
import struct
import threading
import unicodedata
from contextlib import asynccontextmanager
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel

# Local imports
import backend.dtw_engine as dtw_engine
from backend.extract import (
    MIN_SPAN_FRAMES,
    N_FEATURES,
    N_FRAMES,
    process_holistic_frame,
    raise_state,
)
from backend.emotion_engine import detect_emotion_from_frame, emotion_available
from backend.streaming import (
    get_session,
    update_span_state,
)
from backend.llm_engine import (
    generate_bengali,
    generate_bengali_with_uncertainty,
    is_llm_available,
    get_ai_config,
    stream_bengali,
    break_into_glosses,
)

# ─────────────────────────────────────────────
# PATHS
# ─────────────────────────────────────────────
# Bound ONNX Runtime's graph input memory for the active temporal model.
_ORT_OPTIONS = ort.SessionOptions()
_ORT_OPTIONS.add_session_config_entry(
    "session.max_graph_input_size", "4294967296")  # 4 GiB

ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT / "models"
RUNS_DIR = MODELS_DIR / "onnx_models"
TTS_DIR = ROOT / "backend" / "tts_output"
TTS_DIR.mkdir(exist_ok=True)

# ─────────────────────────────────────────────
# MODEL REGISTRY (auto-discovery + admin selection)
# ─────────────────────────────────────────────
SEQ_T = N_FRAMES
FEATURE_WIDTH = N_FEATURES
NON_SIGN_CLASSES = {"NONE", "BACKGROUND"}
ACTIVE_MODEL_PATH = MODELS_DIR / "active_model.json"
EMOTION_EVERY_N = int(os.environ.get("WBSL_EMOTION_EVERY_N", "0"))
EMOTION_ON_SPAN_END = os.environ.get("WBSL_EMOTION_ON_SPAN_END", "1") == "1"

# MediaPipe's module-level _holistic is shared by every session; serialize it.
_HOLISTIC_LOCK = threading.Lock()


def _find_classes_file(onnx_file, folder):
    """Locate the label list for a graph.

    Training names the two artefacts inconsistently — ``sign_mlp.onnx`` ships
    ``sign_classes.json`` while ``sign_video_lstm.onnx`` ships
    ``sign_video_classes.json`` (no ``lstm``), so a literal
    ``<stem>_classes.json`` lookup misses them. Try, in order:
    the exact stem, the folder's only ``*classes*.json``, then the stem with a
    trailing ``_lstm`` / ``_unified`` / ``_video`` stripped."""
    stem = onnx_file.stem
    candidates = [onnx_file.with_name(stem + "_classes.json")]

    globbed = sorted(folder.glob("*classes*.json"))
    if len(globbed) == 1:
        candidates.append(globbed[0])          # unambiguous: this run's labels
    for suffix in ("_lstm", "_unified", "_video"):
        if stem.endswith(suffix):
            candidates.append(onnx_file.with_name(stem[: -len(suffix)] + "_classes.json"))
    candidates.append(folder / "sign_classes.json")

    for cand in candidates:
        if cand.exists():
            return cand
    return None


def _discover_models():
    """Scan models/ and models/onnx_models/* for .onnx artefacts.

    Returns a list of descriptors (newest run first)."""
    found = []
    search = []
    if RUNS_DIR.is_dir():
        search.extend(sorted([d for d in RUNS_DIR.iterdir() if d.is_dir()]))
    search.append(MODELS_DIR)

    for idx, folder in enumerate(search):
        run = RUNS_DIR.name + "/" + folder.name if folder is not RUNS_DIR else "flat"
        try:
            duration = float((folder / "duration.json").read_text(encoding="utf-8")) \
                if (folder / "duration.json").exists() else 0.0
        except Exception:
            duration = 0.0
        for onnx_file in sorted(folder.glob("*.onnx")):
            # a .onnx.data sibling means weights live outside the graph
            external = onnx_file.with_suffix(".onnx.data")
            classes_file = _find_classes_file(onnx_file, folder)
            classes = []
            if classes_file:
                try:
                    classes = json.loads(classes_file.read_text(encoding="utf-8"))
                except Exception:
                    classes = []
            name = onnx_file.stem
            input_width = None
            input_rank = None
            frames = None
            try:
                probe = ort.InferenceSession(
                    str(onnx_file), providers=["CPUExecutionProvider"])
                shape = probe.get_inputs()[0].shape
                input_rank = len(shape)
                input_width = shape[-1] if isinstance(shape[-1], int) else None
                if input_rank >= 3 and isinstance(shape[-2], int):
                    frames = shape[-2]
            except Exception as exc:                   # noqa: BLE001
                print(f"[WBSL Backend] Skipping unloadable graph {onnx_file}: {exc}")
                continue
            if input_rank != 3 or frames != SEQ_T:
                print(
                    f"[WBSL Backend] Skipping {onnx_file}: expected rank-3 "
                    f"input with {SEQ_T} frames, got rank={input_rank}, frames={frames}"
                )
                continue
            if input_width != FEATURE_WIDTH:
                print(
                    f"[WBSL Backend] Skipping {onnx_file}: input width "
                    f"{input_width} != {FEATURE_WIDTH}"
                )
                continue
            avatar_dir = folder / "avatar"
            has_avatar = avatar_dir.is_dir()
            if not classes:
                print(f"[WBSL Backend] Skipping {onnx_file}: no class list found")
                continue
            try:
                mtime = onnx_file.stat().st_mtime
            except OSError:
                mtime = 0.0
            found.append({
                "run": run,
                "order": idx,
                "name": name,
                "label": f"{name}  ·  {run}",
                "path": str(onnx_file),
                "classes_path": str(classes_file) if classes_file else None,
                "classes": len(classes),
                "temporal": True,
                "input_width": input_width,
                "input_rank": input_rank,
                "frames": frames,
                "endpoint": "/api/stream/frame",
                "has_avatar": has_avatar,
                "report": {},
                "confusion": {},
                "has_external_data": external.exists(),
                "size_mb": round(onnx_file.stat().st_size / (1024 * 1024), 2)
                if onnx_file.exists() else 0.0,
                "mtime": mtime,
                "duration_s": duration,
            })

    # Newest artefact first. The mtime is what decides: the training script
    # writes <base>.onnx and then <base>.onnx.data, so if the external-weights
    # file is newer it must win the race, otherwise a 9:01 run folder looks
    # older than a 8:28 one and the stale model is selected.
    for d in found:
        data_file = Path(d["path"]).with_suffix(".onnx.data")
        if data_file.exists():
            try:
                d["mtime"] = max(d["mtime"], data_file.stat().st_mtime)
            except OSError:
                pass
    found.sort(key=lambda d: d["mtime"], reverse=True)
    return [d for d in found if d["classes"] > 0]


class ModelRegistry:
    """Holds the discovered artefacts and the currently loaded model.

    ``reload(path=None)`` rescans the folder and swaps the active graph in
    place, so the admin panel can switch models without restarting uvicorn."""

    def __init__(self):
        self.models = []
        self.active = None
        self.session = None
        self.input_name = None
        self.classes = []
        self.temporal_session = None
        self.temporal_input = None
        self.temporal_classes = []
        self.report = {}
        self.confusion = {}
        self.error = None
        self.reload()

    # ── discovery ───────────────────────────────────────────
    def reload(self, path=None):
        self.models = _discover_models()
        self.error = None
        if not self.models:
            self.error = (
                f"No .onnx model with a matching *_classes.json was found under "
                f"{RUNS_DIR}. Train a model first."
            )
            print(f"[WBSL Backend] WARNING: {self.error}")
            return {"ok": False, "detail": self.error, "models": []}

        target = None
        if path:
            target = next((m for m in self.models if m["path"] == path), None)
            if target is None:
                return {"ok": False, "detail": f"Model not found: {path}"}
        else:
            wanted = None
            if ACTIVE_MODEL_PATH.exists():
                try:
                    wanted = json.loads(
                        ACTIVE_MODEL_PATH.read_text(encoding="utf-8")).get("path")
                except Exception:
                    wanted = None
            if wanted:
                target = next((m for m in self.models if m["path"] == wanted), None)
                if target is None:
                    print(f"[WBSL Backend] Configured model missing, using newest: {wanted}")
            if target is None:
                target = next((m for m in self.models if m["temporal"]), self.models[0])

        try:
            # Both graphs are (re)loaded in lock-step so the running rule index
            # and the temporal clip predictor always refer to the same run.
            self.session = ort.InferenceSession(
                target["path"], sess_options=_ORT_OPTIONS,
                providers=["CPUExecutionProvider"])
            self.input_name = self.session.get_inputs()[0].name
            self.classes = json.loads(
                Path(target["classes_path"]).read_text(encoding="utf-8"))
            report_file = Path(target["path"]).parent / "daily_report.json"
            confusion_file = Path(target["path"]).parent / "confusion_matrix.json"
            self.report = {}
            self.confusion = {}
            for path, key in ((report_file, "report"), (confusion_file, "confusion")):
                if path.exists():
                    try:
                        value = json.loads(path.read_text(encoding="utf-8"))
                    except (OSError, json.JSONDecodeError) as exc:
                        print(f"[WBSL Backend] Could not load {path.name}: {exc}")
                    else:
                        if key == "report":
                            self.report = value
                        else:
                            self.confusion = value
            self.temporal_session = None
            self.temporal_input = None
            self.temporal_classes = []
            if target["temporal"]:
                self.temporal_session = self.session
                self.temporal_input = self.input_name
                self.temporal_classes = self.classes
        except Exception as exc:                       # noqa: BLE001
            self.error = f"Failed to load {target['name']}: {exc}"
            print(f"[WBSL Backend] ERROR: {self.error}")
            return {"ok": False, "detail": self.error, "models": self.models}

        self.active = target
        try:
            ACTIVE_MODEL_PATH.write_text(
                json.dumps({"path": target["path"], "name": target["name"],
                            "run": target["run"]}, indent=2),
                encoding="utf-8")
        except OSError as exc:
            print(f"[WBSL Backend] Could not persist active model: {exc}")

        print(f"[WBSL Backend] Active model: {target['label']} "
              f"({'temporal' if target['temporal'] else 'static'}, "
              f"{len(self.classes)} classes)")
        dtw_ok = dtw_engine.init_engine(Path(target["path"]).parent, self.classes)
        print(f"[WBSL Backend] Hybrid DTW+DL v2 engine: {'READY' if dtw_ok else 'ONNX-only fallback'}")
        return {"ok": True, "active": target, "models": self.models}

    # ── accessors used by the prediction routes ─────────────
    @property
    def active_classes(self):
        return self.temporal_classes if self.temporal_session else self.classes

    def active_id(self):
        return self.active["path"] if self.active else None

    def public_models(self):
        aid = self.active_id()
        return [{**m, "active": m["path"] == aid} for m in self.models]


REGISTRY = ModelRegistry()

# Module-level names the prediction routes read. They mirror the registry at
# all times; _sync_model_globals() is called once here and again after every
# admin reload, so health/predict never disagree with the admin panel.
session = REGISTRY.session
INPUT_NAME = REGISTRY.input_name
CLASSES = REGISTRY.classes
unified_session = REGISTRY.temporal_session
UNIFIED_INPUT = REGISTRY.temporal_input
UNIFIED_CLASSES = REGISTRY.temporal_classes
ACTIVE_MODEL = REGISTRY.active
ACTIVE_CLASSES = REGISTRY.active_classes


def _active_run_dir():
    """Return the bundle directory for the currently selected ONNX model."""
    active = REGISTRY.active
    if not active:
        return None
    return Path(active["path"]).parent


def _available_model_classes():
    """Return sign labels in the active model vocabulary."""
    return [
        label for label in REGISTRY.active_classes
        if label not in NON_SIGN_CLASSES
    ]


# ─────────────────────────────────────────────
# FASTAPI APP
# ─────────────────────────────────────────────

def _build_catalog():
    classes = _available_model_classes()
    run_dir = _active_run_dir()
    avatar_dir = run_dir / "avatar" if run_dir else None
    catalog = [
        {
            "id": str(i),
            "label": c,
            "bengali_meaning": c.replace("_", " ").title(),
            "category": "Alphabet" if len(c) == 1 and c.isalpha() else "Word",
            "type": "word",
            "has_landmarks": bool(avatar_dir and (avatar_dir / c).is_dir()),
            "has_avatar": bool(avatar_dir and (avatar_dir / c).is_dir()),
            "language": "ISL",
        }
        for i, c in enumerate(classes)
    ]
    return catalog


def _coverage_summary():
    """Report avatar-data coverage for the active model vocabulary."""
    recognized = [c for c in REGISTRY.active_classes if c not in NON_SIGN_CLASSES]
    run_dir = _active_run_dir()
    avatar_dir = run_dir / "avatar" if run_dir else None
    available = (
        {folder.name.upper() for folder in avatar_dir.iterdir() if folder.is_dir()}
        if avatar_dir and avatar_dir.is_dir()
        else set()
    )
    covered = [label for label in recognized if label in available]
    missing = [label for label in recognized if label not in available]
    return {
        "total_classes": len(recognized),
        "with_avatar_data": len(covered),
        "missing_avatar_data": missing,
        "with_landmark_sequences": len(covered),
        "missing_sequences": missing,
    }


def _sync_model_globals():
    """Rebind module-level inference handles from the registry.

    Called at startup and after every admin reload, so the frame/clip routes,
    /api/system/health and the sign catalog never disagree with the panel."""
    global session, INPUT_NAME, CLASSES, unified_session, UNIFIED_INPUT
    global UNIFIED_CLASSES, ACTIVE_MODEL, ACTIVE_CLASSES, sign_catalog
    session = REGISTRY.session
    INPUT_NAME = REGISTRY.input_name
    CLASSES = REGISTRY.classes
    unified_session = REGISTRY.temporal_session
    UNIFIED_INPUT = REGISTRY.temporal_input
    UNIFIED_CLASSES = REGISTRY.temporal_classes
    ACTIVE_MODEL = REGISTRY.active
    ACTIVE_CLASSES = REGISTRY.active_classes
    sign_catalog = _build_catalog()     # catalog mirrors the running model


sign_catalog = _build_catalog()
_sync_model_globals()


def _warm_recognition():
    """JIT-warm the DTW kernels and run one dummy recognition so the first
    real sign is not slow (numba cache=True keeps this cheap)."""
    try:
        dtw_engine.kernel_warmup()
        if REGISTRY.session is not None and REGISTRY.active_classes:
            dummy = np.zeros((1, N_FRAMES, N_FEATURES), np.float32)
            dtw_engine.hybrid_recognize(
                dummy,
                REGISTRY.session,
                REGISTRY.input_name,
                REGISTRY.active_classes,
            )
        print("[WBSL Backend] recognition warmup complete.")
    except Exception as exc:
        print(f"[WBSL Backend] recognition warmup skipped: {exc}")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _warm_recognition()
    yield


app = FastAPI(title="WBSL Bridge Backend", version="0.2.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def _check_model_available(path):
    """Ensure the selected graph matches the active 64x98 feature contract."""
    desc = next((m for m in REGISTRY.models if m["path"] == path), None)
    if desc is None:
        return f"Model not in registry: {path}"
    if (
        desc.get("input_rank") == 3
        and desc.get("frames") == SEQ_T
        and desc.get("input_width") == FEATURE_WIDTH
    ):
        return None
    return (
        f"'{desc['name']}' does not match the required "
        f"(batch, {SEQ_T}, {FEATURE_WIDTH}) model input."
    )


@app.get("/api/system/health")
def health(response: Response):
    ai = get_ai_config()
    active = REGISTRY.active or {}
    response.headers["Cache-Control"] = "public, max-age=5"
    return {
        "api": True,
        "model": REGISTRY.session is not None,
        "tts": True,
        "llm": is_llm_available(),
        "inference_mode": ai["provider"],
        "ai_mode": ai["mode"],
        "llm_model": ai["model"],
        "dataset_version": "v0.1",
        "model_version": active.get("name", "unavailable"),
        "unified": REGISTRY.temporal_session is not None,
        "active_classes": len(REGISTRY.active_classes),
        "vocabulary_classes": len(_available_model_classes()),
        "active_model": REGISTRY.active["name"] if REGISTRY.active else None,
        "model_run": REGISTRY.active["run"] if REGISTRY.active else None,
        "model_path": REGISTRY.active_id(),
        "model_error": REGISTRY.error,
        # Publish the temporal model contract so clients can match their stream
        # buffers to the exact input expected by the active model.
        "contract": {
            "kind": "temporal",
            "input_rank": active.get("input_rank"),
            "frames": active.get("frames", SEQ_T),
            "feature_width": active.get("input_width"),
            "feature_kind": "shoulder_box_98",
            "endpoint": active.get("endpoint", "/api/stream/frame"),
            "ws_endpoint": "/api/stream/ws",
        },
        "recognition_config": dtw_engine.get_recognition_config(),
        "sequence_coverage": _coverage_summary(),
        "emotion_available": emotion_available(),
    }


# ─────────────────────────────────────────────
# MODEL REGISTRY (admin panel)
# ─────────────────────────────────────────────
class ModelSelectRequest(BaseModel):
    path: str


@app.get("/api/admin/models")
def admin_list_models():
    """Every discovered model plus which one is currently serving predictions."""
    return {
        "models": REGISTRY.public_models(),
        "active": REGISTRY.active,
        "active_path": REGISTRY.active_id(),
        "scan_dir": str(RUNS_DIR),
        "error": REGISTRY.error,
    }


@app.post("/api/admin/models/rescan")
def admin_rescan_models():
    """Re-scan models/onnx_models and hot-load the newest / configured model."""
    result = REGISTRY.reload()
    if not result["ok"]:
        raise HTTPException(status_code=404, detail=result["detail"])
    _sync_model_globals()
    return {"models": REGISTRY.public_models(), "active": REGISTRY.active}


@app.post("/api/admin/models/activate")
def admin_activate_model(payload: ModelSelectRequest):
    """Switch the serving model at runtime (no restart required)."""
    was_active = REGISTRY.active_id()
    availability = _check_model_available(payload.path)
    if availability:
        raise HTTPException(status_code=409, detail=availability)
    result = REGISTRY.reload(payload.path)
    if not result["ok"]:
        REGISTRY.reload(was_active)     # roll back to the model that was serving
        return {"ok": False, "detail": result["detail"],
                "models": REGISTRY.public_models()}
    _sync_model_globals()
    return {"ok": True, "active": REGISTRY.active,
            "models": REGISTRY.public_models()}


@app.get("/api/admin/model/report")
def admin_model_report():
    return REGISTRY.report or {}


@app.get("/api/admin/model/confusion")
def admin_model_confusion():
    return REGISTRY.confusion or {}


@app.get("/api/admin/model/avatar-list")
def admin_avatar_list():
    run_dir = _active_run_dir()
    avatar_dir = run_dir / "avatar" if run_dir else None
    if not avatar_dir or not avatar_dir.is_dir():
        return {"glosses": []}
    return {
        "glosses": sorted(folder.name for folder in avatar_dir.iterdir() if folder.is_dir())
    }


@app.get("/api/admin/model/training-data")
def admin_training_data(
    page: int = 1,
    limit: int = 12,
    search: str = "",
    category: str = "",
    dialect: str = "",
):
    """Paginate the training clips archived with the active model."""
    if category and category.lower() not in {"alphabet", "word"}:
        raise HTTPException(422, "category must be 'Alphabet' or 'Word'.")
    run_dir = _active_run_dir()
    feature_dir = run_dir / "training_data" / "features" if run_dir else None
    metadata_file = feature_dir / "extract_report.json" if feature_dir else None
    metadata = {}
    if metadata_file and metadata_file.is_file():
        try:
            metadata = json.loads(metadata_file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            logging.exception("Could not read archived extraction report %s", metadata_file)
            raise HTTPException(500, "Could not read the active model's training-data metadata.") from exc

    dataset_name = re.split(r"[\\/]", str(metadata.get("dataset", "")))[-1]
    dataset_dialect = (
        dataset_name[:-6]
        if dataset_name.upper().endswith("_VIDEO")
        else dataset_name or "Unspecified"
    )
    clips_by_gloss = {}
    for source in metadata.get("videos", []):
        if source.get("status") != "kept":
            continue
        gloss = source.get("gloss")
        if not gloss:
            continue
        clips_by_gloss.setdefault(gloss, []).append({
            "row": source.get("row"),
            "source_video": source.get("path"),
            "dialect": source.get("dialect") or dataset_dialect,
        })

    available = []
    if feature_dir and feature_dir.is_dir():
        for gloss in _available_model_classes():
            path = feature_dir / f"{gloss}.npy"
            if not path.is_file():
                continue
            try:
                clips = np.load(path, mmap_mode="r", allow_pickle=False)
            except (OSError, ValueError) as exc:
                logging.exception("Could not read archived training data %s", path)
                raise HTTPException(500, f"Could not read archived training data for {gloss}.") from exc
            if clips.ndim != 3 or clips.shape[1:] != (N_FRAMES, N_FEATURES):
                raise HTTPException(500, f"Archived training data for {gloss} has an invalid shape.")
            sign_category = "Alphabet" if len(gloss) == 1 and gloss.isalpha() else "Word"
            gloss_dialects = sorted({
                source["dialect"] for source in clips_by_gloss.get(gloss, [])
            }) or [dataset_dialect]
            if (
                search.lower() in gloss.lower()
                and (not category or sign_category.lower() == category.lower())
                and (not dialect or dialect in gloss_dialects)
            ):
                available.append({
                    "gloss": gloss,
                    "category": sign_category,
                    "dialects": gloss_dialects,
                    "clip_count": int(clips.shape[0]),
                })

    available_dialects = sorted({
        source["dialect"]
        for sources in clips_by_gloss.values()
        for source in sources
    }) or [dataset_dialect]
    if dialect and dialect not in available_dialects:
        raise HTTPException(422, "dialect must match a dialect available in the active model's training data.")
    total = len(available)
    page = max(1, page)
    limit = max(1, min(limit, 1000))
    start = (page - 1) * limit
    return {
        "items": available[start : start + limit],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": max(1, (total + limit - 1) // limit),
        "model_id": run_dir.name if run_dir else None,
        "dialects": available_dialects,
    }


@app.get("/api/admin/model/training-data/{gloss}/clips/{clip_index}")
def admin_training_clip(gloss: str, clip_index: int):
    """Load one feature sequence from the active model's archived dataset."""
    if gloss not in _available_model_classes():
        raise HTTPException(404, "Training gloss not found for the active model.")
    run_dir = _active_run_dir()
    path = run_dir / "training_data" / "features" / f"{gloss}.npy" if run_dir else None
    if not path or not path.is_file():
        raise HTTPException(404, "This model does not have archived training data.")
    try:
        clips = np.load(path, mmap_mode="r", allow_pickle=False)
    except (OSError, ValueError) as exc:
        logging.exception("Could not read archived training data %s", path)
        raise HTTPException(500, f"Could not read archived training data for {gloss}.") from exc
    if clips.ndim != 3 or clips.shape[1:] != (N_FRAMES, N_FEATURES):
        raise HTTPException(500, f"Archived training data for {gloss} has an invalid shape.")
    if clip_index < 0 or clip_index >= clips.shape[0]:
        raise HTTPException(404, "Training clip not found.")
    frames = np.asarray(clips[clip_index], dtype=np.float32)
    if not np.isfinite(frames).all():
        raise HTTPException(500, "Archived training clip contains invalid feature values.")
    if REGISTRY.temporal_session is None or not REGISTRY.temporal_classes:
        raise HTTPException(409, "The active model cannot classify training clips.")
    try:
        logits = REGISTRY.temporal_session.run(
            None,
            {REGISTRY.temporal_input: frames[np.newaxis].astype(np.float32)},
        )[0][0]
    except Exception as exc:
        logging.exception("Could not classify archived training clip %s[%d]", gloss, clip_index)
        raise HTTPException(500, "Could not classify this training clip with the active model.") from exc
    if (
        logits.ndim != 1
        or len(logits) != len(REGISTRY.temporal_classes)
        or not np.isfinite(logits).all()
    ):
        raise HTTPException(500, "The active model returned an invalid training-clip prediction.")
    probabilities = np.exp(logits - logits.max())
    probabilities /= probabilities.sum()
    order = np.argsort(probabilities)[::-1][:3]
    predicted = REGISTRY.temporal_classes[int(order[0])]
    sources = []
    source_report = run_dir / "training_data" / "features" / "extract_report.json"
    if source_report.is_file():
        try:
            sources = json.loads(source_report.read_text(encoding="utf-8")).get("videos", [])
        except (OSError, json.JSONDecodeError) as exc:
            logging.exception("Could not read archived extraction report %s", source_report)
            raise HTTPException(500, "Could not read the active model's training-data metadata.") from exc
    source_video = next(
        (
            source.get("path")
            for source in sources
            if source.get("gloss") == gloss
            and source.get("status") == "kept"
            and source.get("row") == clip_index
        ),
        None,
    )
    return {
        "gloss": gloss,
        "clip_index": clip_index,
        "clip_count": int(clips.shape[0]),
        "frame_count": int(frames.shape[0]),
        "feature_width": int(frames.shape[1]),
        "frames": frames.tolist(),
        "source_video": source_video,
        "prediction": predicted,
        "correct": predicted == gloss,
        "confidence": float(probabilities[order[0]]),
        "top3": [
            {
                "label": REGISTRY.temporal_classes[int(index)],
                "confidence": float(probabilities[index]),
            }
            for index in order
        ],
    }


# ─────────────────────────────────────────────
# PREDICTION: frame stream → span state machine → temporal model
# ─────────────────────────────────────────────


def _span_duration(timestamps):
    if len(timestamps) < 2:
        return 1.0 / 30.0
    intervals = np.diff(np.asarray(timestamps, dtype=np.float64))
    intervals = intervals[np.isfinite(intervals) & (intervals > 0)]
    if not len(intervals):
        return len(timestamps) / 30.0
    return float(len(timestamps) * np.median(intervals))


def _recognize_stream_clip(clip, emotion, hands_detected, fps=None):
    t0 = time.perf_counter()
    res = dtw_engine.hybrid_recognize(
        clip,
        REGISTRY.session,
        REGISTRY.input_name,
        REGISTRY.active_classes,
    )
    infer_ms = (time.perf_counter() - t0) * 1000.0

    dbg = res.get("debug") or {}
    cands = dbg.get("candidates", [])
    dl_top = " ".join(cands[i] for i in dbg.get("dl_order", [])[:5])
    dtw_top = " ".join(cands[i] for i in dbg.get("dtw_order", [])[:5])
    rb = res.get("r_best")
    rb_txt = f"{rb:.2f}" if isinstance(rb, (int, float)) else "--"
    fps_txt = (
        f" | fps {fps:.1f}" if isinstance(fps, (int, float)) and fps else ""
    )

    # Mirrors dl_nondl_recognize_v2.py console output.
    print(
        f"[{time.strftime('%H:%M:%S')}] {res['label']} "
        f"conf {res['confidence']*100:3.0f} | {res.get('flag')} | "
        f"DL: {dl_top} | DTW: {dtw_top} | "
        f"{infer_ms:.0f} ms | p1 {dbg.get('p1', 0)*100:3.0f}% "
        f"rbest {rb_txt} | {res.get('note')}{fps_txt}"
    )

    return {
        "ready": True,
        "label": res["label"],
        "confidence": res["confidence"],
        "margin": res["margin"],
        "frames_used": N_FRAMES,
        "state": "IDLE",
        "emotion": emotion,
        "hands_detected": hands_detected,
        "top3": res["top3"],
        "flag": res.get("flag"),
        "low": res.get("low", False),
        "note": res.get("note", "ok"),
        "tta_stability": res.get("tta_stability"),
        "r_best": res.get("r_best"),
        "dtw_active": res.get("dtw_active", False),
        "infer_ms": round(infer_ms, 1),
        "debug": res.get("debug"),
    }


def _pack_skeleton(frame_data: dict | None) -> dict | None:
    """v2-parity skeleton: 8 pose points, 2x21 hand points, full face cache."""
    if frame_data is None:
        return None
    pose = frame_data["pose"]
    hands = frame_data["hands"]
    face = frame_data["face"]
    face_ok = bool(frame_data["face_ok"])

    def _pt(arr):
        if not np.isfinite(arr[0]) or not np.isfinite(arr[1]):
            return None
        return [round(float(arr[0]), 4), round(float(arr[1]), 4)]

    # 0=LSH 1=RSH 2=LEL 3=REL 4=LWR 5=RWR 6=LHIP 7=RHIP  (v2 draws all 8)
    pose_pts = [
        [round(float(pose[i, 0]), 4), round(float(pose[i, 1]), 4), round(float(pose[i, 3]), 2)]
        if np.isfinite(pose[i, 0]) and np.isfinite(pose[i, 1])
        else None
        for i in range(8)
    ]
    hand_pts = [
        [_pt(hands[h, k]) for k in range(21)]
        if np.isfinite(hands[h, 0, 0])
        else None
        for h in (0, 1)
    ]
    face_full = [_pt(p) for p in face] if face_ok else []
    face_key = []
    if face_ok and len(face) >= 21:
        f_mouth = (
            [round(float((face[19, 0] + face[20, 0]) / 2), 4), round(float((face[19, 1] + face[20, 1]) / 2), 4)]
            if np.isfinite(face[19, 0]) and np.isfinite(face[20, 0])
            else None
        )
        face_key = [_pt(face[0]), f_mouth, _pt(face[1])]

    held = frame_data.get("held", np.zeros(2, bool))
    return {
        "pose": pose_pts,
        "hands": hand_pts,
        "face": face_key,
        "face_full": face_full,
        "face_ok": face_ok,
        "hands_present": [bool(np.isfinite(hands[h, 0, 0])) for h in (0, 1)],
        "held": [bool(held[0]), bool(held[1])],
        "W": int(frame_data["W"]),
        "H": int(frame_data["H"]),
    }


def _process_decoded_frame_inner(
    sess,
    fr: np.ndarray,
    mode: str,
    recording: bool,
    timestamp: float,
) -> dict:
    """Run v2 landmark extraction, span state machine, and hybrid recognition."""
    if sess.mode != mode:
        sess.reset(mode)

    sess.emotion_tick += 1
    emotion_fresh = bool(EMOTION_EVERY_N) and (
        sess.emotion_tick % EMOTION_EVERY_N == 0
    )
    if emotion_fresh:
        sess.last_emotion = detect_emotion_from_frame(fr)
    sess._last_emotion_fresh = emotion_fresh
    emotion = sess.last_emotion
    with _HOLISTIC_LOCK:
        frame_data = process_holistic_frame(fr)
    skeleton = _pack_skeleton(frame_data)
    if frame_data is None:
        pose = hands = face = None
        in_use = np.zeros(2, dtype=bool)
        features = None
        complete = False
        hands_detected = 0
        raised_now = False
        lowered_now = True
        sess._last_raised = False
    else:
        pose = frame_data["pose"]
        hands, held_flags = sess.hand_holder(pose, frame_data["hands"])
        frame_data["hands"] = hands
        frame_data["held"] = held_flags
        skeleton = _pack_skeleton(frame_data)
        face = frame_data["face"]
        w_proc, h_proc = frame_data["W"], frame_data["H"]
        in_use = frame_data["in_use"]
        features = None  # recomputed by build_clip2 at span end
        complete = False
        hands_detected = int(in_use.sum())
        raised_now, lowered_now = raise_state(pose, w_proc, h_proc)
        sess._last_raised = bool(raised_now)

    if mode == "manual":
        if recording:
            if not sess.manual_recording:
                sess.reset("manual")
                sess.manual_recording = True
            sess.frames.append(frame_data)
            sess.features.append((len(sess.features), features, complete))
            sess.timestamps.append(timestamp)
            return {
                "ready": False,
                "buffered": len(sess.frames),
                "state": "SIGN",
                "emotion": emotion,
                "hands_detected": hands_detected,
                "skeleton": skeleton,
            }
        if not sess.manual_recording:
            return {
                "ready": False,
                "buffered": 0,
                "state": "IDLE",
                "emotion": emotion,
                "hands_detected": hands_detected,
                "skeleton": skeleton,
            }
        sess.manual_recording = False
        frames_buf = list(sess.frames)
        duration = _span_duration(sess.timestamps)
        sess.frames = []
        sess.features = []
        sess.timestamps = []
        if len(frames_buf) < MIN_SPAN_FRAMES:
            return {
                "ready": False,
                "buffered": 0,
                "state": "IDLE",
                "detail": "span_too_short",
                "emotion": emotion,
                "hands_detected": hands_detected,
                "skeleton": skeleton,
            }
        clip = dtw_engine.build_clip2(frames_buf, duration, n_tta=4)
        if clip is None:
            return {
                "ready": False,
                "buffered": 0,
                "state": "IDLE",
                "detail": "incomplete_span",
                "emotion": emotion,
                "hands_detected": hands_detected,
                "skeleton": skeleton,
            }
        if EMOTION_ON_SPAN_END:
            emotion = detect_emotion_from_frame(fr) or emotion
            sess.last_emotion = emotion
            sess._last_emotion_fresh = True
        res = _recognize_stream_clip(
            clip, emotion, hands_detected,
            fps=getattr(sess, "last_process_fps", None),
        )
        res["skeleton"] = skeleton
        return res

    prev_state = sess.state
    state = update_span_state(
        sess, raised_now, lowered_now, frame_data, features, complete, timestamp
    )
    if state != prev_state or state == "SPAN_COMPLETE":
        print(
            f"[STREAM] {time.strftime('%H:%M:%S')} state={state} "
            f"buf={len(sess.frames)} raised={raised_now} mode={mode}"
        )

    if state == "SPAN_COMPLETE":
        frames_buf = list(sess.frames)
        duration = _span_duration(sess.timestamps)
        sess.frames = []
        sess.features = []
        sess.timestamps = []
        sess.pre_roll.clear()
        if len(frames_buf) < MIN_SPAN_FRAMES:
            return {
                "ready": False,
                "buffered": 0,
                "state": "IDLE",
                "detail": "span_too_short",
                "emotion": emotion,
                "hands_detected": hands_detected,
                "skeleton": skeleton,
            }
        clip = dtw_engine.build_clip2(frames_buf, duration, n_tta=4)
        if clip is None:
            return {
                "ready": False,
                "buffered": 0,
                "state": "IDLE",
                "detail": "incomplete_span",
                "emotion": emotion,
                "hands_detected": hands_detected,
                "skeleton": skeleton,
            }
        if EMOTION_ON_SPAN_END:
            emotion = detect_emotion_from_frame(fr) or emotion
            sess.last_emotion = emotion
            sess._last_emotion_fresh = True
        res = _recognize_stream_clip(
            clip, emotion, hands_detected,
            fps=getattr(sess, "last_process_fps", None),
        )
        res["skeleton"] = skeleton
        return res

    return {
        "ready": False,
        "buffered": len(sess.frames),
        "state": state,
        "detail": "no_pose" if frame_data is None else None,
        "emotion": emotion,
        "hands_detected": hands_detected,
        "skeleton": skeleton,
    }


def _process_decoded_frame(sess, fr, mode, recording, timestamp) -> dict:
    out = _process_decoded_frame_inner(sess, fr, mode, recording, timestamp)
    sk = out.get("skeleton") or {}
    present = sk.get("hands_present") or [False, False]
    out["raised"] = bool(getattr(sess, "_last_raised", False))
    out["face_ok"] = bool(sk.get("face_ok", False))
    out["hands_visible"] = int(sum(1 for p in present if p))
    out["hands_raised"] = int(out.get("hands_detected", 0))
    out["rec_n"] = len(sess.frames)
    out["rec_s"] = (
        round(float(timestamp - sess.timestamps[0]), 2) if sess.timestamps else 0.0
    )
    out["emotion_fresh"] = bool(getattr(sess, "_last_emotion_fresh", False))
    return out


@app.post("/api/stream/frame")
async def stream_frame(
    session_id: str = "default",
    file: UploadFile = File(...),
    mode: str = Form(default="auto"),
    recording: bool = Form(default=False),
    capture_time: float | None = Form(default=None),
):
    if REGISTRY.session is None:
        raise HTTPException(409, "No model loaded.")
    if mode not in {"auto", "manual"}:
        raise HTTPException(422, "mode must be 'auto' or 'manual'")
    if capture_time is not None and not math.isfinite(capture_time):
        raise HTTPException(400, "capture_time must be finite")

    raw = await file.read()
    fr = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
    if fr is None:
        raise HTTPException(400, detail="Could not decode image")
    sess = get_session(session_id)
    timestamp = capture_time if capture_time is not None else time.monotonic()
    return _process_decoded_frame(sess, fr, mode, recording, timestamp)


_WS_HEADER_FMT = "<IB3xd"
_WS_HEADER_SIZE = struct.calcsize(_WS_HEADER_FMT)  # 16 bytes


@app.websocket("/api/stream/ws")
async def stream_ws(websocket: WebSocket, session_id: str = "default"):
    """Persistent WebSocket stream with bounded latest-frame queue (drops stale frames)."""
    await websocket.accept()
    if REGISTRY.session is None:
        await websocket.close(code=1013, reason="No model loaded.")
        return

    sess = get_session(session_id)
    latest_lock = asyncio.Lock()
    has_frame = asyncio.Event()
    latest_item: dict | None = None
    dropped_frames = 0
    closed = False

    async def receiver():
        nonlocal latest_item, dropped_frames, closed
        try:
            while True:
                msg = await websocket.receive()
                if msg.get("type") == "websocket.disconnect":
                    break
                data = msg.get("bytes")
                if not data or len(data) <= _WS_HEADER_SIZE:
                    continue
                seq, flags, capture_time = struct.unpack_from(_WS_HEADER_FMT, data, 0)
                mode = "manual" if (flags & 1) else "auto"
                recording = bool(flags & 2)
                if not math.isfinite(capture_time):
                    capture_time = time.monotonic()
                jpeg_bytes = data[_WS_HEADER_SIZE:]
                async with latest_lock:
                    if latest_item is not None:
                        dropped_frames += 1
                    latest_item = {
                        "seq": seq,
                        "mode": mode,
                        "recording": recording,
                        "capture_time": capture_time,
                        "jpeg": jpeg_bytes,
                    }
                    has_frame.set()
        except WebSocketDisconnect:
            pass
        except Exception:
            pass
        finally:
            closed = True
            has_frame.set()

    async def processor():
        nonlocal latest_item
        ema_proc_dt = 0.05
        last_done = time.perf_counter()
        while True:
            await has_frame.wait()
            async with latest_lock:
                item = latest_item
                latest_item = None
                has_frame.clear()
                dropped = dropped_frames
            if item is None:
                if closed:
                    break
                continue

            def _run_one():
                fr = cv2.imdecode(
                    np.frombuffer(item["jpeg"], np.uint8), cv2.IMREAD_COLOR
                )
                if fr is None:
                    return None
                try:
                    return _process_decoded_frame(
                        sess,
                        fr,
                        item["mode"],
                        item["recording"],
                        item["capture_time"],
                    )
                except Exception as exc:
                    import traceback
                    traceback.print_exc()
                    print(f"[STREAM] frame error: {exc}")
                    return None

            result = await asyncio.to_thread(_run_one)
            if result is None:
                # Still reply, so the client's seq ledger advances instead of
                # pinning pendingFramesRef at the ceiling forever.
                result = {"ready": False, "state": sess.state, "detail": "frame_error"}

            now = time.perf_counter()
            dt = now - last_done
            last_done = now
            if 0.0 < dt < 2.0:
                ema_proc_dt = 0.85 * ema_proc_dt + 0.15 * dt

            result["seq"] = item["seq"]
            result["process_fps"] = round(1.0 / max(ema_proc_dt, 1e-4), 1)
            result["dropped_frames"] = dropped
            sess.last_process_fps = result["process_fps"]

            try:
                await websocket.send_json(result)
            except WebSocketDisconnect:
                break
            except Exception as send_exc:
                # A serialization hiccup must not kill the stream; only a real
                # disconnect stops it. The receiver's `closed` flag terminates
                # the loop on genuine teardown.
                print(f"[STREAM] send failed: {send_exc}")

    recv_task = asyncio.create_task(receiver())
    proc_task = asyncio.create_task(processor())
    try:
        await asyncio.gather(recv_task, proc_task)
    finally:
        for t in (recv_task, proc_task):
            if not t.done():
                t.cancel()


@app.get("/api/coverage")
def coverage():
    """Vocabulary and avatar-data coverage for the active model."""
    summary = _coverage_summary()
    return {
        **summary,
        "by_category": {
            cat: {
                "total": sum(1 for s in sign_catalog if s["category"] == cat),
                "with_avatar_data": sum(
                    1 for s in sign_catalog
                    if s["category"] == cat and s["has_avatar"]
                ),
            }
            for cat in sorted({s["category"] for s in sign_catalog})
        },
        "items": [
            {
                "label": s["label"],
                "bengali": s["bengali_meaning"],
                "category": s["category"],
                "has_landmarks": s["has_avatar"],
                "has_avatar": s["has_avatar"],
            }
            for s in sign_catalog
        ],
        "active_model": REGISTRY.active["name"] if REGISTRY.active else None,
        "endpoint": (REGISTRY.active or {}).get("endpoint", "/api/stream/frame"),
    }


@app.get("/api/simulation/frames")
def simulation_frames(label: str = ""):
    """Serve the active model's per-sign avatar arrays."""
    run_dir = _active_run_dir()
    if not run_dir:
        raise HTTPException(status_code=404, detail="No active model")

    normalized = label.upper().replace(" ", "_")
    if normalized not in _available_model_classes():
        raise HTTPException(status_code=404, detail=f"No avatar data for '{label}'")
    avatar_dir = run_dir / "avatar" / normalized
    if not avatar_dir.is_dir():
        raise HTTPException(status_code=404, detail=f"No avatar data for '{label}'")

    try:
        hands = np.load(avatar_dir / "hands.npy", allow_pickle=False)
        pose = np.load(avatar_dir / "pose.npy", allow_pickle=False)
        timestamps = np.load(avatar_dir / "t.npy", allow_pickle=False)
        face_path = avatar_dir / "face.npy"
        face = np.load(face_path, allow_pickle=False) if face_path.is_file() else None
    except (OSError, ValueError) as exc:
        raise HTTPException(
            status_code=500, detail=f"Could not load avatar data for '{normalized}': {exc}"
        ) from exc

    frame_count = hands.shape[0] if hands.ndim else 0
    if (
        hands.ndim != 3
        or hands.shape[1:] != (42, 3)
        or frame_count == 0
        or pose.shape != (frame_count, 8, 4)
        or timestamps.shape != (frame_count,)
        or (face is not None and face.shape != (frame_count, 19, 3))
    ):
        raise HTTPException(
            status_code=422, detail=f"Avatar data for '{normalized}' has invalid shapes"
        )

    result = {
        "frames": hands.tolist(),
        "pose": pose.tolist(),
        "times": timestamps.tolist(),
        "points": 42,
        "count": frame_count,
        "source": f"avatar:{normalized}",
        "width": FEATURE_WIDTH,
    }
    if face is not None:
        result["face_avatar"] = face.tolist()
    return result


# ─────────────────────────────────────────────
# NLG: Gloss → Bengali via Gemma 4 E4B
# ─────────────────────────────────────────────
class NLGRequest(BaseModel):
    gloss: str
    emotion: dict | None = None

    def meta(self) -> dict:
        return {"emotion": self.emotion}


class NLGSequenceRequest(BaseModel):
    sequence: list[dict]


@app.get("/api/nlg/status")
def nlg_status():
    ai = get_ai_config()
    return {
        "llm_available": is_llm_available(),
        "engine": ai["model"],
        "endpoint": ai["base_url"],
        "inference_mode": ai["provider"],
        "stream": ai["stream"],
        "reasoning": ai["reasoning"],
    }


@app.post("/api/nlg/generate")
def nlg_generate(payload: NLGRequest):
    result = generate_bengali(payload.gloss, meta=payload.meta())
    return result


@app.post("/api/nlg/stream")
def nlg_stream(payload: NLGRequest):
    """Server-Sent Events stream of the Bengali translation as it is written."""
    ai = get_ai_config()

    def event_source():
        for event in stream_bengali(payload.gloss, meta=payload.meta()):
            yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_source(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "X-Engine": ai["model"],
        },
    )


@app.post("/api/nlg/generate-sequence")
def nlg_generate_sequence(payload: NLGSequenceRequest):
    result = generate_bengali_with_uncertainty(payload.sequence)
    return result


# ─────────────────────────────────────────────
# TEXT TO SIGN (simple mapping for demo)
# ─────────────────────────────────────────────
class TextToSignRequest(BaseModel):
    text: str


@app.get("/api/text-to-sign/vocabulary")
def text_to_sign_vocabulary():
    glosses = _available_model_classes()
    return {"glosses": glosses, "available_signs": len(glosses)}


def _clean_token_boundary(t: str) -> str:
    """Strip leading and trailing punctuation (ASCII & Unicode) while keeping word content and marks."""
    s = t.strip()
    while s and unicodedata.category(s[0])[0] in ("P", "S"):
        s = s[1:].strip()
    while s and unicodedata.category(s[-1])[0] in ("P", "S"):
        s = s[:-1].strip()
    return s


def _normalize_label(s: str) -> str:
    """Normalize whitespace, underscores, and hyphens to single spaces."""
    return re.sub(r"[\s_-]+", " ", s).lower().strip()


def _match_offline_vocabulary(text: str, available_classes: list[str]) -> dict:
    """Matches input text against the active model's vocabulary without hardcoded maps.

    Applies exact matching, generic normalization, and ambiguity-checked fuzzy matching.
    Preserves token boundaries and handles surrounding punctuation.
    """
    if not available_classes:
        return {
            "gloss_sequence": [],
            "unsupported_concepts": [text.strip()] if text.strip() else [],
            "status": "unresolved",
        }

    # Build normalized lookups from active model labels
    norm_to_label = {}
    label_word_counts = {}
    for lbl in available_classes:
        norm = _normalize_label(lbl)
        if not norm:
            continue
        norm_to_label[norm] = lbl
        label_word_counts[norm] = len(norm.split())
        condensed = norm.replace(" ", "")
        if condensed not in norm_to_label:
            norm_to_label[condensed] = lbl

    raw_tokens = text.split()
    if not raw_tokens:
        return {
            "gloss_sequence": [],
            "unsupported_concepts": [],
            "status": "unresolved",
        }

    # Extract cleaned and normalized representation for each token
    tokens_info = []
    for raw_t in raw_tokens:
        clean_t = _clean_token_boundary(raw_t)
        norm_t = _normalize_label(clean_t) if clean_t else _normalize_label(raw_t)
        tokens_info.append({"raw": raw_t, "clean": clean_t, "norm": norm_t})

    meaningful_tokens = [t for t in tokens_info if t["norm"]]
    if not meaningful_tokens:
        return {
            "gloss_sequence": [],
            "unsupported_concepts": [],
            "status": "unresolved",
        }

    max_n = max(label_word_counts.values(), default=1)
    gloss_sequence = []
    unsupported_concepts = []
    i = 0

    while i < len(meaningful_tokens):
        matched_label = None
        consumed = 1

        # 1. Try exact multi-word phrase match first (longest phrase first)
        for n in range(min(max_n, len(meaningful_tokens) - i), 1, -1):
            phrase = " ".join(t["norm"] for t in meaningful_tokens[i : i + n])
            if phrase in norm_to_label:
                matched_label = norm_to_label[phrase]
                consumed = n
                break

        # 2. Try fuzzy multi-word phrase match with ambiguity checking
        if matched_label is None and (len(meaningful_tokens) - i) >= 2:
            multi_word_targets = [
                norm for norm, count in label_word_counts.items() if count > 1
            ]
            if multi_word_targets:
                for n in range(min(max_n, len(meaningful_tokens) - i), 1, -1):
                    phrase = " ".join(t["norm"] for t in meaningful_tokens[i : i + n])
                    scored = []
                    for target in multi_word_targets:
                        ratio = difflib.SequenceMatcher(None, phrase, target).ratio()
                        if ratio >= 0.88:
                            scored.append((ratio, target))
                    if scored:
                        scored.sort(key=lambda x: x[0], reverse=True)
                        best_ratio, best_target = scored[0]
                        # Ambiguity check: top score must be distinct from runner-up
                        if len(scored) == 1 or (best_ratio - scored[1][0] >= 0.08):
                            matched_label = norm_to_label[best_target]
                            consumed = n
                            break

        # 3. Try single-word exact match
        if matched_label is None:
            w_norm = meaningful_tokens[i]["norm"]
            if w_norm in norm_to_label:
                matched_label = norm_to_label[w_norm]
            # 4. Try single-word fuzzy match (for words with length >= 4)
            elif len(w_norm) >= 4:
                single_targets = [
                    norm for norm, count in label_word_counts.items() if count == 1
                ]
                scored = []
                for target in single_targets:
                    if len(target) >= 4:
                        ratio = difflib.SequenceMatcher(None, w_norm, target).ratio()
                        if ratio >= 0.85:
                            scored.append((ratio, target))
                if scored:
                    scored.sort(key=lambda x: x[0], reverse=True)
                    best_ratio, best_target = scored[0]
                    if len(scored) == 1 or (best_ratio - scored[1][0] >= 0.10):
                        matched_label = norm_to_label[best_target]

        if matched_label:
            gloss_sequence.append(matched_label)
        else:
            concept_name = meaningful_tokens[i]["clean"] or meaningful_tokens[i]["raw"]
            if concept_name:
                unsupported_concepts.append(concept_name)

        i += consumed

    status = (
        "success"
        if (gloss_sequence and not unsupported_concepts)
        else ("partial" if gloss_sequence else "unresolved")
    )

    return {
        "gloss_sequence": gloss_sequence,
        "unsupported_concepts": unsupported_concepts,
        "status": status,
    }


@app.post("/api/text-to-sign")
def text_to_sign(payload: TextToSignRequest):
    vocabulary = _available_model_classes()
    if not vocabulary:
        raise HTTPException(
            status_code=503,
            detail="The active model has no bundled landmark sequences.",
        )
    result = _match_offline_vocabulary(payload.text, vocabulary)
    return {
        "input_text": payload.text,
        "gloss_sequence": result["gloss_sequence"],
        "unsupported_concepts": result["unsupported_concepts"],
        "unmapped_words": result["unsupported_concepts"],
        "status": result["status"],
        "available_signs": len(vocabulary),
        "engine": "nlp",
    }


@app.post("/api/text-to-sign/llm")
def text_to_sign_llm(payload: TextToSignRequest):
    """Plan a signable gloss sequence with the LLM using the active model's vocabulary."""
    vocab = _available_model_classes()
    if not vocab:
        raise HTTPException(
            status_code=503,
            detail="The active model has no bundled landmark sequences.",
        )
    res = break_into_glosses(payload.text, vocab)

    if res.get("status") == "error":
        error_detail = res.get("error", "llm_error")
        raise HTTPException(status_code=503, detail=f"LLM error: {error_detail}")

    return {
        "input_text": payload.text,
        "gloss_sequence": res.get("gloss_sequence", []),
        "unsupported_concepts": res.get("unsupported_concepts", []),
        "unmapped_words": res.get("unsupported_concepts", []),
        "status": res.get("status", "unresolved"),
        "available_signs": len(vocab),
        "engine": "llm",
    }


# ─────────────────────────────────────────────
# TTS (Independent Free & ElevenLabs Premium)
# ─────────────────────────────────────────────
@app.post("/api/tts/generate")
def generate_tts(payload: dict):
    text = payload.get("text", "")
    voice_id = str(payload.get("voice", "1"))
    engine = str(payload.get("engine", "free")).strip().lower()
    if not text:
        return {"text": "", "audio_url": None, "engine": engine, "duration_ms": 0, "status": "no_text"}
    try:
        from backend.tts_engine import speak
        result = speak(text, voice_id=voice_id, engine=engine)
        result["text"] = text
        return result
    except Exception as e:
        return {
            "text": text,
            "audio_url": None,
            "engine": engine,
            "duration_ms": 0,
            "status": f"tts_error: {str(e)}",
            "error": str(e),
        }


@app.get("/api/tts/audio/{filename}")
def serve_tts_audio(filename: str):
    filepath = TTS_DIR / filename
    if not filepath.exists():
        raise HTTPException(status_code=404, detail="Audio file not found")
    media_type = "audio/mpeg" if filename.endswith(".mp3") else "audio/wav"
    return FileResponse(str(filepath), media_type=media_type)


@app.get("/api/tts/voices")
def list_tts_voices():
    from backend.tts_engine import VOICES_FREE, VOICES_ELEVENLABS, is_elevenlabs_configured
    voices_list = []
    for k, v in VOICES_FREE.items():
        voices_list.append({
            "id": k,
            "label": v[0],
            "engine": "free",
            "tier": "free",
            "engine_voice": v[1],
        })
    for k, v in VOICES_ELEVENLABS.items():
        voices_list.append({
            "id": k,
            "label": v[0],
            "engine": "elevenlabs",
            "tier": "premium",
            "engine_voice": v[1],
        })
    return {
        "voices": voices_list,
        "elevenlabs_configured": is_elevenlabs_configured(),
    }


# ─────────────────────────────────────────────
# SPEECH TO TEXT (Local faster-whisper + ElevenLabs Scribe)
# ─────────────────────────────────────────────
from backend.stt_engine import transcribe_bytes, is_elevenlabs_configured  # noqa: E402


@app.get("/api/stt/status")
def get_stt_status():
    return {
        "default_engine": "local",
        "engines": ["local", "elevenlabs"],
        "elevenlabs_configured": is_elevenlabs_configured(),
        "vad_modes": ["silero_vad"],
        "default_vad_mode": "silero_vad",
    }


@app.post("/api/stt")
async def speech_to_text(
    file: UploadFile = File(...),
    language: str = Form(default=""),
    engine: str = Form(default="local"),
    vad_mode: str = Form(default="silero_vad"),
    silence_threshold: float = Form(default=0.5),
    min_silence_ms: int = Form(default=500),
    speech_pad_ms: int = Form(default=400),
    max_segment_s: float = Form(default=15.0),
    is_final: bool = Form(default=False),
    previous_context: str = Form(default=""),
):
    try:
        data = await file.read()
        if not data:
            raise HTTPException(status_code=400, detail="Empty audio recording")

        vad_config = {
            "threshold": silence_threshold,
            "min_silence_duration_ms": min_silence_ms,
            "speech_pad_ms": speech_pad_ms,
            "max_speech_duration_s": max_segment_s,
        }

        return transcribe_bytes(
            data=data,
            filename=file.filename or "rec.webm",
            language=language,
            engine=engine,
            vad_mode=vad_mode,
            vad_config=vad_config,
            is_final=is_final,
            previous_context=previous_context,
        )
    except HTTPException:
        raise
    except ValueError as val_err:
        print(f"[STT Error] {val_err}")
        raise HTTPException(status_code=400, detail=str(val_err)) from val_err
    except Exception as exc:
        print(f"[STT Error] {exc}")
        raise HTTPException(
            status_code=500,
            detail=f"Speech-to-text transcription failed: {exc}",
        ) from exc



@app.get("/api/admin/stats")
def admin_stats():
    ai = get_ai_config()
    coverage = _coverage_summary()
    return {
        "total_signs": len(_available_model_classes()),
        "avatar_classes": coverage["with_avatar_data"],
        "model_active": REGISTRY.active["name"] if REGISTRY.active else None,
        "model_classes": len(REGISTRY.active_classes),
        "contract": {
            "kind": "temporal",
            "feature_width": FEATURE_WIDTH,
            "frames": SEQ_T,
        },
        "llm_available": is_llm_available(),
        "llm_model": ai["model"],
        "inference_mode": ai["provider"],
        "ai_mode": ai["mode"],
        "dataset_version": "v0.1",
    }


# ─────────────────────────────────────────────
# RUN
# ─────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8200)
```

---

# FILE: `backend/streaming.py`

```python
"""Per-session state for continuous sign detection."""

from collections import OrderedDict, deque

import numpy as np

from backend.extract import (
    HOLD_MAX_AGE,
    KEEP_TAIL,
    LOWER_CONFIRM_FRAMES,
    MAX_SPAN_S,
    PRE_ROLL,
    RAISE_CONFIRM_FRAMES,
    make_hand_holder,
)

MAX_SESSIONS = 64
REFERENCE_FPS = 30.0


class StreamSession:
    """State and buffered frames for one client's sign stream."""

    def __init__(self):
        self.reset()

    def reset(self, mode: str = "auto"):
        self.mode = mode
        self.state = "IDLE"
        self.up_count = 0
        self.down_count = 0
        self.last_up_idx = 0
        self.up_started_at = None
        self.down_started_at = None
        self.span_t0 = 0.0
        self.frame_index = 0
        self.pre_roll = deque(maxlen=PRE_ROLL + RAISE_CONFIRM_FRAMES)
        self.frames = []
        self.features = []
        self.timestamps = []
        self.miss = 0
        self.manual_recording = False
        self.hand_holder = make_hand_holder(HOLD_MAX_AGE)
        self.emotion_tick = 0
        self.last_emotion = None
        self._last_emotion_fresh = False
        self.need_lower = False
        self.last_process_fps = None


SESSIONS: "OrderedDict[str, StreamSession]" = OrderedDict()


def get_session(sid: str) -> StreamSession:
    sess = SESSIONS.get(sid)
    if sess is None:
        sess = StreamSession()
        SESSIONS[sid] = sess
    else:
        SESSIONS.move_to_end(sid)
    while len(SESSIONS) > MAX_SESSIONS:
        SESSIONS.popitem(last=False)
    return sess


def reset_session(sid: str) -> None:
    SESSIONS.pop(sid, None)


def update_span_state(
    sess: StreamSession,
    raised_now: bool,
    lowered_now: bool,
    frame_data: dict | None,
    feature_vec: np.ndarray | None,
    is_complete: bool = False,
    timestamp: float = 0.0,
) -> str:
    """Advance the v2 span state machine (matches dl_nondl_recognize_v2.py).

    Two app-only guards are added on top of the v2 logic; neither changes the
    span constants or the decision math:

    * time-based lowering — at low throughput, LOWER_CONFIRM_FRAMES can take
      ~1.7 s, so a sustained partial lower (3 frames held for >= 0.55 s) also
      closes the span;
    * re-arm guard — after SPAN_COMPLETE the hand must lower once before a new
      span can start, so a still-raised hand does not re-trigger instantly.
    """
    sess.frame_index += 1

    if sess.state == "IDLE":
        if sess.need_lower:
            if lowered_now:
                sess.need_lower = False
            else:
                return "IDLE"
        sess.pre_roll.append((frame_data, feature_vec, is_complete, timestamp))
        if raised_now:
            sess.up_count += 1
        elif lowered_now:
            sess.up_count = 0
        if sess.up_count >= RAISE_CONFIRM_FRAMES:
            sess.state = "SIGN"
            sess.down_count = 0
            sess.down_started_at = None
            sess.span_t0 = timestamp
            sess.frames = [fd for fd, _, _, _ in sess.pre_roll]
            sess.features = [
                (i, feat, comp)
                for i, (_, feat, comp, _) in enumerate(sess.pre_roll)
            ]
            sess.timestamps = [ts for _, _, _, ts in sess.pre_roll]
            sess.last_up_idx = len(sess.frames) - 1
            sess.up_started_at = None
            return "SIGN"
        return "IDLE"

    sess.frames.append(frame_data)
    rel_idx = len(sess.frames) - 1
    sess.features.append((rel_idx, feature_vec, is_complete))
    sess.timestamps.append(timestamp)

    if raised_now:
        sess.last_up_idx = rel_idx
        sess.down_count = 0
        sess.down_started_at = None
    elif lowered_now:
        if sess.down_count == 0:
            sess.down_started_at = timestamp
        sess.down_count += 1

    timed_out = (timestamp - sess.span_t0) >= MAX_SPAN_S
    lowered_done = sess.down_count >= LOWER_CONFIRM_FRAMES
    if (
        not lowered_done
        and sess.down_count >= 3
        and sess.down_started_at is not None
        and (timestamp - sess.down_started_at) >= 0.55
    ):
        lowered_done = True

    if lowered_done or timed_out:
        end_idx = min(sess.last_up_idx + KEEP_TAIL, rel_idx)
        sess.frames = sess.frames[: end_idx + 1]
        sess.features = sess.features[: end_idx + 1]
        sess.timestamps = sess.timestamps[: end_idx + 1]
        sess.state = "IDLE"
        sess.up_count = 0
        sess.down_count = 0
        sess.down_started_at = None
        sess.pre_roll.clear()
        sess.need_lower = True
        return "SPAN_COMPLETE"
    return "SIGN"
```

---

# FILE: `frontend/src/app/sign-to-text/page.tsx`

```tsx
"use client";

import React, { useState, useEffect, useRef } from "react";
import { CameraFramingGuide } from "@/components/camera/CameraFramingGuide";
import { FramingWarningArea } from "@/components/camera/FramingWarningArea";
import { HolisticSkeletonOverlay } from "@/components/camera/HolisticSkeletonOverlay";
import { V2DebugPanel } from "@/components/camera/V2DebugPanel";
import { live, setLive, emitResult, resetLive } from "@/lib/liveStore";
import {
  Camera,
  CameraOff,
  Volume2,
  Trash2,
  Loader2,
  Delete,
  Plus,
  ShieldAlert,
  Sparkles,
  Activity,
  SlidersHorizontal,
  ScanFace,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { toast } from "sonner";
import axios from "axios";

const API_BASE = "http://localhost:8200";
const WS_BASE = "ws://localhost:8200";
const CAPTURE_INTERVAL_MS = 33; // 30 FPS target
const JPEG_QUALITY = 0.95;
const MAX_PENDING_FRAMES = 3;
const LIVE_UI_FLUSH_MS = 100;

interface Prediction {
  detected: boolean;
  label: string;
  confidence: number;
  top5: { label: string; confidence: number }[];
  emotion?: EmotionResult | null;
  flag?: string;
  low?: boolean;
  note?: string;
  dtw_active?: boolean;
  tta_stability?: number;
}

interface EmotionResultShape {
  dominant: string;
  confidence: number;
  scores: Record<string, number>;
}

type EmotionResult = EmotionResultShape;

function summarizeEmotionCounts(
  counts: Record<string, number>
): EmotionResult | null {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (!total) return null;
  const scores = Object.fromEntries(
    Object.entries(counts).map(([name, count]) => [name, count / total])
  );
  const [dominant, confidence] = Object.entries(counts).sort(
    (left, right) => right[1] - left[1]
  )[0];
  return { dominant, confidence: confidence / total, scores };
}

interface DetectedSign {
  gloss: string;
}

interface StreamResult {
  ready: boolean;
  type?: string;
  label?: string;
  confidence?: number;
  margin?: number;
  emotion?: EmotionResult | null;
  detail?: string;
  buffered?: number;
  state?: string;
  hands_detected?: number;
  top3?: { label: string; confidence: number }[];
  flag?: string;
  low?: boolean;
  note?: string;
  dtw_active?: boolean;
  tta_stability?: number;
  infer_ms?: number;
  r_best?: number | null;
  debug?: any;
  raised?: boolean;
  face_ok?: boolean;
  hands_visible?: number;
  hands_raised?: number;
  rec_s?: number;
  rec_n?: number;
  seq?: number;
  process_fps?: number;
  dropped_frames?: number;
  skeleton?: any;
  emotion_fresh?: boolean;
}

interface CatalogSign {
  label: string;
  bengali_meaning?: string;
}

const floatPanelCls =
  "rounded-2xl bg-[#0C0D10]/85 backdrop-blur-xl shadow-2xl";
const insetCls = "rounded-xl bg-black/35";
const softPillBtn =
  "inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:bg-white/10 hover:text-text-primary active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40";
const softPrimaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-accent-primary/15 px-4 py-1.5 text-xs font-semibold text-accent-primary transition-colors hover:bg-accent-primary/25 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40";
const softDangerBtn =
  "inline-flex items-center gap-1.5 rounded-lg bg-status-error/10 px-3 py-1.5 text-xs font-semibold text-status-error transition-colors hover:bg-status-error/20 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40";
const segCls = "flex rounded-lg bg-black/40 p-1";
const segBtnCls = "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors";
const segActiveCls = "bg-white/10 text-text-primary";
const segIdleCls = "text-text-muted hover:text-text-secondary";

const EMOTION_ORDER = [
  "happy",
  "sad",
  "angry",
  "fear",
  "surprise",
  "disgust",
  "neutral",
];

function emotionScore(
  scores: Record<string, number> | undefined,
  name: string
) {
  if (!scores) return 0;
  const key = Object.keys(scores).find((k) => k.toLowerCase() === name);
  return key ? scores[key] : 0;
}

export default function SignToTextPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const wsReconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsReconnectAttemptRef = useRef(0);
  const cameraActiveRef = useRef(false);
  const pendingFramesRef = useRef(0);
  const frameSeqRef = useRef(0);
  const lastWsMsgAtRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const lastCaptureAtRef = useRef(0);
  const captureEmaDtRef = useRef(1 / 30);
  const isProcessingRef = useRef(false);
  const historyScrollRef = useRef<HTMLDivElement | null>(null);
  const bengaliScrollRef = useRef<HTMLDivElement | null>(null);
  const liveUiRef = useRef<{
    buffered: number;
    hands: number;
    fps: number;
  } | null>(null);
  const lastStateRef = useRef("IDLE");

  const sessionIdRef = useRef<string>(
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : "pending-session"
  );

  const newSessionId = () =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  useEffect(() => {
    sessionIdRef.current = newSessionId();
  }, []);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [showThreshold, setShowThreshold] = useState(false);
  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const [detectedHistory, setDetectedHistory] = useState<DetectedSign[]>([]);
  const [, setIsProcessing] = useState(false);
  const [backendOnline, setBackendOnline] = useState(false);
  const [handsDetected, setHandsDetected] = useState(0);

  const [, setLivePrediction] = useState<{
    label: string;
    confidence: number;
    margin: number;
  } | null>(null);

  const [autoDetect, setAutoDetect] = useState(true);
  const autoDetectRef = useRef(autoDetect);
  const [recognitionMode, setRecognitionMode] = useState<"auto" | "manual">(
    "auto"
  );
  const recognitionModeRef = useRef(recognitionMode);
  const [manualRecording, setManualRecording] = useState(false);
  const manualRecordingRef = useRef(false);
  const [streamState, setStreamState] = useState("IDLE");
  const [recognitionNotice, setRecognitionNotice] = useState<string | null>(
    null
  );
  const [catalog, setCatalog] = useState<CatalogSign[]>([]);
  const [pickSign, setPickSign] = useState("");
  const [emotion, setEmotion] = useState<EmotionResult | null>(null);
  const [emotionAvailable, setEmotionAvailable] = useState(true);
  const [emotionCounts, setEmotionCounts] = useState<Record<string, number>>(
    {}
  );
  const emotionCountsRef = useRef<Record<string, number>>({});
  const emotionCollectionActiveRef = useRef(false);
  const emotionSummary = summarizeEmotionCounts(emotionCounts);
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.15);
  const confidenceThresholdRef = useRef(confidenceThreshold);

  const [buffered, setBuffered] = useState(0);
  const [captureFps, setCaptureFps] = useState(0);
  const [processFps, setProcessFps] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [hudView, setHudView] = useState<"simple" | "detailed">("simple");

  const [bengaliOutput, setBengaliOutput] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [voiceId, setVoiceId] = useState<string>("1");
  const [ttsEngine, setTtsEngine] = useState<"free" | "elevenlabs">("free");
  const [showTtsPremiumModal, setShowTtsPremiumModal] = useState(false);
  const [contract, setContract] = useState<{
    frames: number;
    feature_width?: number | null;
  }>({
    frames: 64,
    feature_width: 98,
  });

  useEffect(() => {
    autoDetectRef.current = autoDetect;
  }, [autoDetect]);
  useEffect(() => {
    confidenceThresholdRef.current = confidenceThreshold;
  }, [confidenceThreshold]);
  useEffect(() => {
    recognitionModeRef.current = recognitionMode;
  }, [recognitionMode]);

  useEffect(() => {
    if (historyScrollRef.current) {
      historyScrollRef.current.scrollTo({
        left: historyScrollRef.current.scrollWidth,
        behavior: "smooth",
      });
    }
  }, [detectedHistory.length]);

  useEffect(() => {
    if (bengaliScrollRef.current && bengaliOutput) {
      bengaliScrollRef.current.scrollTo({
        left: bengaliScrollRef.current.scrollWidth,
        behavior: "smooth",
      });
    }
  }, [bengaliOutput]);

  useEffect(() => {
    const id = setInterval(() => {
      const u = liveUiRef.current;
      if (!u) return;
      liveUiRef.current = null;
      setBuffered(u.buffered);
      setHandsDetected(u.hands);
      if (u.fps) setProcessFps(u.fps);
    }, LIVE_UI_FLUSH_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;

    axios
      .get(`${API_BASE}/api/system/health`)
      .then((res) => {
        if (cancelled) return;
        setBackendOnline(true);
        setEmotionAvailable(!!res.data.emotion_available);
        if (res.data.contract) {
          setContract(res.data.contract);
        }
      })
      .catch(() => {
        if (!cancelled) setBackendOnline(false);
      });

    axios
      .get(`${API_BASE}/api/coverage`)
      .then((res) => {
        if (cancelled) return;
        const items: CatalogSign[] = res.data.items ?? [];
        setCatalog(items);
        if (items.length) {
          setPickSign(items[0].label);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const closeStreamSocket = () => {
    if (wsReconnectTimerRef.current) {
      clearTimeout(wsReconnectTimerRef.current);
      wsReconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    pendingFramesRef.current = 0;
    setWsConnected(false);
  };

  const connectStreamSocket = () => {
    if (!cameraActiveRef.current) return;
    closeStreamSocket();
    pendingFramesRef.current = 0;
    try {
      const ws = new WebSocket(
        `${WS_BASE}/api/stream/ws?session_id=${encodeURIComponent(
          sessionIdRef.current
        )}`
      );
      ws.binaryType = "arraybuffer";
      ws.onopen = () => {
        wsReconnectAttemptRef.current = 0;
        pendingFramesRef.current = 0;
        lastWsMsgAtRef.current = performance.now();
        setWsConnected(true);
      };
      ws.onmessage = (event) => {
        lastWsMsgAtRef.current = performance.now();
        try {
          const data: StreamResult = JSON.parse(String(event.data));

          // Authoritative backpressure: pending = frames sent after the last acked seq.
          // The server only replies to frames it actually processes (stale frames are
          // dropped with no reply), so counting replies would leak +1 per dropped frame.
          if (typeof data.seq === "number") {
            const d = (frameSeqRef.current - data.seq) >>> 0;
            pendingFramesRef.current = d < 1_000_000 ? d : 0;
          }

          if (data.type === "result" || data.ready) {
            live.inferMs = data.infer_ms ?? live.inferMs;
            live.result = {
              label: data.label ?? "",
              confidence: data.confidence ?? 0,
              flag: data.flag,
              low: data.low,
              note: data.note,
              tta_stability: data.tta_stability,
              r_best: data.r_best,
              dtw_active: data.dtw_active,
              infer_ms: data.infer_ms,
              debug: data.debug ?? null,
            };
            live.resultAt = performance.now();
            emitResult();
          }

          setLive({
            skeleton: data.skeleton ?? live.skeleton,
            skeletonAt: data.skeleton ? performance.now() : live.skeletonAt,
            state: data.state ?? live.state,
            mode: recognitionModeRef.current,
            raised: !!data.raised,
            faceOk: !!data.face_ok,
            handsVisible: data.hands_visible ?? 0,
            handsRaised: data.hands_raised ?? 0,
            recS: data.rec_s ?? 0,
            recN: data.rec_n ?? 0,
            processFps:
              typeof data.process_fps === "number"
                ? data.process_fps
                : live.processFps,
            droppedFrames: data.dropped_frames ?? live.droppedFrames,
          });

          queueLiveUi(data);
          handleStateAndEmotion(data);
          if (data.ready || data.detail) commitFromStream(data);
        } catch {
          // Ignore malformed message
        }
      };
      ws.onerror = () => {
        // onclose handles reconnect
      };
      ws.onclose = () => {
        wsRef.current = null;
        pendingFramesRef.current = 0;
        setWsConnected(false);
        if (cameraActiveRef.current) {
          const attempt = wsReconnectAttemptRef.current;
          wsReconnectAttemptRef.current = Math.min(attempt + 1, 5);
          const delay = Math.min(3000, 400 * Math.pow(1.6, attempt));
          wsReconnectTimerRef.current = setTimeout(() => {
            connectStreamSocket();
          }, delay);
        }
      };
      wsRef.current = ws;
    } catch {
      setWsConnected(false);
    }
  };

  const changeRecognitionMode = (mode: "auto" | "manual") => {
    if (manualRecordingRef.current) return;
    resetLive();
    recognitionModeRef.current = mode;
    setRecognitionMode(mode);
    sessionIdRef.current = newSessionId();
    setBuffered(0);
    setStreamState("IDLE");
    setLivePrediction(null);
    setRecognitionNotice(null);
    if (cameraActiveRef.current) {
      connectStreamSocket();
    }
  };

  const toggleManualRecording = () => {
    if (!cameraActive) return;
    const next = !manualRecordingRef.current;
    manualRecordingRef.current = next;
    setManualRecording(next);
    if (next) {
      setPrediction(null);
      setLivePrediction(null);
      setBuffered(0);
    }
    setRecognitionNotice(null);
  };

  const startCamera = async () => {
    setCameraError(null);

    try {
      sessionIdRef.current = newSessionId();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 1280 },
          height: { ideal: 720 },
          aspectRatio: { ideal: 16 / 9 },
          frameRate: { ideal: 30, max: 30 },
        },
        audio: false,
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }

      cameraActiveRef.current = true;
      lastVideoTimeRef.current = -1;
      lastCaptureAtRef.current = 0;
      frameSeqRef.current = 0;
      lastWsMsgAtRef.current = performance.now();
      setCameraActive(true);
      connectStreamSocket();

      if (!intervalRef.current) {
        intervalRef.current = setInterval(
          () => void doStreamTick(performance.now() / 1000),
          CAPTURE_INTERVAL_MS
        );
      }
    } catch {
      cameraActiveRef.current = false;
      setCameraError(
        "Camera unavailable. Check browser permissions and try again."
      );
      setCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (manualRecordingRef.current) {
      setRecognitionNotice(
        "Stop the manual recording before turning off the camera."
      );
      return;
    }
    cameraActiveRef.current = false;
    closeStreamSocket();
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setCameraActive(false);
    setCaptureFps(0);
    setProcessFps(0);
    resetLive();
    sessionIdRef.current = newSessionId();
    setBuffered(0);
    setStreamState("IDLE");
  };

  useEffect(() => {
    return () => {
      cameraActiveRef.current = false;
      closeStreamSocket();
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const buildGlossString = (history: DetectedSign[]) => {
    if (history.length === 0) return "";
    return history.map((sign) => `[${sign.gloss.toLowerCase()}]`).join(" + ");
  };

  const resetEmotionCollection = () => {
    emotionCountsRef.current = {};
    setEmotionCounts({});
  };

  const recordEmotionSample = (sample: EmotionResult | null | undefined) => {
    if (!sample?.dominant) return;
    const next = {
      ...emotionCountsRef.current,
      [sample.dominant]: (emotionCountsRef.current[sample.dominant] ?? 0) + 1,
    };
    emotionCountsRef.current = next;
    setEmotionCounts(next);
  };

  const handleStreamAndSpeak = async () => {
    if (detectedHistory.length === 0 || isGenerating) {
      return;
    }

    setIsGenerating(true);
    setBengaliOutput("");

    let full = "";
    const translationEmotion = summarizeEmotionCounts(emotionCountsRef.current);
    emotionCollectionActiveRef.current = false;
    resetEmotionCollection();

    try {
      const gloss = buildGlossString(detectedHistory);

      const response = await fetch(`${API_BASE}/api/nlg/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gloss, emotion: translationEmotion }),
      });

      if (!response.ok || !response.body) {
        throw new Error("stream unavailable");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") continue;
          try {
            const parsed = JSON.parse(data);
            if (parsed.type === "delta" && parsed.text) {
              full += parsed.text;
              setBengaliOutput(full);
            } else if (parsed.type === "done" && parsed.bengali_text) {
              full = parsed.bengali_text;
              setBengaliOutput(full);
            } else if (parsed.type === "error") {
              toast.error(parsed.error || "LLM error");
            }
          } catch {
            // Ignore malformed SSE chunk.
          }
        }
      }
    } catch {
      toast.error("Streaming failed — check LLM configuration in .env");
    } finally {
      setIsGenerating(false);
    }

    const text = full.trim();
    if (!text) return;

    setIsPlayingAudio(true);

    try {
      const res = await axios.post<{
        audio_url: string | null;
        engine: string;
        status: string;
        error?: string;
      }>(`${API_BASE}/api/tts/generate`, {
        text,
        voice: voiceId,
        engine: ttsEngine,
      });

      if (res.data.status === "success" && res.data.audio_url) {
        const audio = new Audio(`${API_BASE}${res.data.audio_url}`);
        audio.onended = () => setIsPlayingAudio(false);
        audio.onerror = () => setIsPlayingAudio(false);
        await audio.play();
        return;
      } else if (ttsEngine === "elevenlabs") {
        toast.error(
          res.data.error || "ElevenLabs TTS failed to generate audio."
        );
        setIsPlayingAudio(false);
        return;
      }
    } catch (err: unknown) {
      if (ttsEngine === "elevenlabs") {
        const errorMsg = axios.isAxiosError(err)
          ? err.response?.data?.detail || err.message
          : "ElevenLabs TTS request failed";
        toast.error(`ElevenLabs TTS Error: ${errorMsg}`);
        setIsPlayingAudio(false);
        return;
      }
    }

    if (ttsEngine === "free" && "speechSynthesis" in window) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "bn-IN";
      u.onend = () => setIsPlayingAudio(false);
      u.onerror = () => setIsPlayingAudio(false);
      window.speechSynthesis.speak(u);
    } else {
      setIsPlayingAudio(false);
    }
  };

  const appendGloss = (gloss: string) => {
    if (!emotionCollectionActiveRef.current) {
      resetEmotionCollection();
      emotionCollectionActiveRef.current = true;
    }
    setDetectedHistory((prev) => [...prev, { gloss }]);
  };

  const handleBackspace = () => {
    if (detectedHistory.length === 0) return;
    emotionCollectionActiveRef.current = false;
    resetEmotionCollection();
    setDetectedHistory((prev) => prev.slice(0, -1));
    setBengaliOutput("");
  };

  const handleAddPick = () => {
    if (!pickSign) return;
    appendGloss(pickSign);
    setBengaliOutput("");
  };

  const handleClear = () => {
    setDetectedHistory([]);
    emotionCollectionActiveRef.current = false;
    resetEmotionCollection();
    resetLive();
    setPrediction(null);
    setBengaliOutput("");
    setLivePrediction(null);
    setRecognitionNotice(null);
    manualRecordingRef.current = false;
    setManualRecording(false);
    sessionIdRef.current = newSessionId();
    setBuffered(0);
    setStreamState("IDLE");
  };

  const queueLiveUi = (data: StreamResult) => {
    liveUiRef.current = {
      buffered: data.buffered ?? 0,
      hands: data.hands_detected ?? 0,
      fps: typeof data.process_fps === "number" ? data.process_fps : 0,
    };
  };

  const handleStateAndEmotion = (data: StreamResult) => {
    const st = data.state ?? "IDLE";
    if (st !== lastStateRef.current) {
      lastStateRef.current = st;
      setStreamState(st);
    }
    if (st === "SIGN" && !emotionCollectionActiveRef.current) {
      resetEmotionCollection();
      emotionCollectionActiveRef.current = true;
    }
    if (data.emotion_fresh) {
      setEmotion(data.emotion ?? null);
      if (emotionCollectionActiveRef.current) recordEmotionSample(data.emotion);
    }
  };

  const commitFromStream = (data: StreamResult) => {
    if (data.detail === "incomplete_span") {
      setRecognitionNotice("Hands not clear, try again.");
    } else if (data.detail === "span_too_short") {
      setRecognitionNotice("Sign too brief — hold slightly longer.");
    } else {
      setRecognitionNotice(null);
    }

    if (!data.ready || !data.label) {
      setLivePrediction(null);
      return;
    }

    const label = data.label;
    const confidence = data.confidence ?? 0;
    const margin = data.margin ?? 0;
    const top3 = data.top3 ?? [];
    const isSign = !["NOT_SURE", "NONE", "BACKGROUND"].includes(label);

    setPrediction({
      detected: isSign,
      label,
      confidence,
      top5: top3.map((t) => ({ label: t.label, confidence: t.confidence })),
      emotion: data.emotion ?? null,
      flag: data.flag,
      low: data.low,
      note: data.note,
      dtw_active: data.dtw_active,
      tta_stability: data.tta_stability,
    });

    setLivePrediction(isSign ? { label, confidence, margin } : null);
    if (
      isSign &&
      confidence >= confidenceThresholdRef.current &&
      autoDetectRef.current
    ) {
      appendGloss(label);
    }
  };

  const doStreamTick = async (captureTime: number) => {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video || !canvas || !video.videoWidth || video.readyState < 2) return;
    if (video.currentTime === lastVideoTimeRef.current) return;

    const ws = wsRef.current;
    const useWs = ws !== null && ws.readyState === WebSocket.OPEN;

    if (useWs) {
      // If the server has gone quiet while the ledger is full, reset the ledger
      // instead of stalling forever.
      if (
        pendingFramesRef.current >= MAX_PENDING_FRAMES &&
        performance.now() - lastWsMsgAtRef.current > 1500
      ) {
        pendingFramesRef.current = 0;
      }
      if (
        pendingFramesRef.current >= MAX_PENDING_FRAMES ||
        ws.bufferedAmount > 256 * 1024
      ) {
        return; // Drop stale frame instead of building backlog
      }
    } else if (isProcessingRef.current) {
      return;
    }

    lastVideoTimeRef.current = video.currentTime;
    const nowPerf = performance.now();
    if (lastCaptureAtRef.current > 0) {
      const dtSec = (nowPerf - lastCaptureAtRef.current) / 1000;
      if (dtSec > 0 && dtSec < 1) {
        captureEmaDtRef.current = 0.85 * captureEmaDtRef.current + 0.15 * dtSec;
        setCaptureFps(Math.round(1 / Math.max(captureEmaDtRef.current, 1e-4)));
      }
    }
    lastCaptureAtRef.current = nowPerf;

    const scale = Math.min(1, 480 / video.videoWidth);
    const targetW = Math.round(video.videoWidth * scale);
    const targetH = Math.round(video.videoHeight * scale);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
    );
    if (!blob) return;

    if (useWs && ws.readyState === WebSocket.OPEN) {
      const seq = (frameSeqRef.current = (frameSeqRef.current + 1) >>> 0);
      const flags =
        (recognitionModeRef.current === "manual" ? 1 : 0) |
        (manualRecordingRef.current ? 2 : 0);
      const jpegBuf = await blob.arrayBuffer();
      const packet = new ArrayBuffer(16 + jpegBuf.byteLength);
      const view = new DataView(packet);
      view.setUint32(0, seq, true);
      view.setUint8(4, flags);
      view.setFloat64(8, captureTime, true);
      new Uint8Array(packet, 16).set(new Uint8Array(jpegBuf));

      pendingFramesRef.current += 1;
      try {
        ws.send(packet);
      } catch {
        if (pendingFramesRef.current > 0) pendingFramesRef.current -= 1;
      }
      return;
    }

    // Fallback to HTTP POST if WebSocket is unavailable
    isProcessingRef.current = true;
    setIsProcessing(true);
    try {
      const fd = new FormData();
      fd.append("file", blob, "f.jpg");
      fd.append("mode", recognitionModeRef.current);
      fd.append("recording", String(manualRecordingRef.current));
      fd.append("capture_time", String(captureTime));

      const res = await axios.post<StreamResult>(
        `${API_BASE}/api/stream/frame?session_id=${sessionIdRef.current}`,
        fd,
        {
          headers: { "Content-Type": "multipart/form-data" },
          timeout: 5000,
        }
      );

      queueLiveUi(res.data);
      handleStateAndEmotion(res.data);
      commitFromStream(res.data);
    } catch (err) {
      console.warn("Recognition stream request failed:", err);
      const detail = axios.isAxiosError(err)
        ? err.response?.data?.detail || err.message
        : err instanceof Error
        ? err.message
        : "Recognition request failed.";
      setRecognitionNotice(`Recognition unavailable: ${detail}`);
    } finally {
      isProcessingRef.current = false;
      setIsProcessing(false);
    }
  };

  const glossPreview = detectedHistory.length
    ? buildGlossString(detectedHistory)
    : "—";

  return (
    <div className="relative h-[100dvh] w-full p-2 sm:p-3">
      {!backendOnline && (
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard
              ?.writeText("uvicorn backend.main:app --reload --port 8200")
              .then(() => toast.success("Start command copied"))
              .catch(() => {});
          }}
          title="Backend is not running. Click to copy: uvicorn backend.main:app --reload --port 8200"
          className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-full border border-status-error/30 bg-surface/90 px-4 py-2 text-xs font-medium text-status-error shadow-lg backdrop-blur-xl transition-colors hover:bg-status-error/20"
        >
          <span className="h-2 w-2 rounded-full bg-status-error" />
          Backend offline
        </button>
      )}

      {/* IMMERSIVE WIDE-ANGLE CAMERA STAGE (FULL HEIGHT, EQUAL PADDING) */}
      <div className="relative flex h-full w-full flex-col overflow-hidden rounded-2xl bg-white/[0.035]">
        {/* Hidden capture canvas for backend streaming */}
        <canvas ref={canvasRef} className="hidden" />

        {/* Live wide-angle video */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`absolute inset-0 h-full w-full scale-x-[-1] object-cover ${
            cameraActive ? "" : "hidden"
          }`}
        />

        {/* MediaPipe Holistic Skeleton Overlay */}
        <HolisticSkeletonOverlay
          videoRef={videoRef}
          cameraActive={cameraActive}
          visible={showSkeleton}
          showRestLine={true}
        />

        {/* Initial framing guide (fades out after 5s) */}
        <CameraFramingGuide cameraActive={cameraActive} />

        {/* Subtle edge vignette only when camera is active */}
        {cameraActive && (
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_50%,rgba(8,11,18,0.5)_100%)]"
            aria-hidden="true"
          />
        )}

        {/* CAMERA STANDBY / ERROR OVERLAY */}
        {!cameraActive && cameraError && (
          <div className="relative z-20 flex flex-1 items-center justify-center p-6">
            <div className="max-w-sm space-y-3 rounded-2xl bg-black/25 p-6 text-center backdrop-blur-xl">
              <CameraOff size={26} className="mx-auto text-status-error" />
              <p className="text-sm font-semibold text-text-primary">
                Camera unavailable
              </p>
              <p className="text-xs leading-relaxed text-text-secondary">
                {cameraError}
              </p>
              <button onClick={startCamera} className={softPrimaryBtn}>
                <Camera size={14} />
                Allow camera access
              </button>
            </div>
          </div>
        )}

        {!cameraActive && !cameraError && (
          <div className="relative z-20 flex flex-1 flex-col items-center justify-center p-6 text-center">
            <button
              onClick={startCamera}
              disabled={!backendOnline}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent-secondary px-5 py-2.5 text-xs font-semibold text-white transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Camera size={14} />
              Start camera
            </button>
          </div>
        )}

        {/* TOP-LEFT FLOATING CONTROLS & FRAMING BAR */}
        <div className="pointer-events-none relative z-30 flex flex-col items-start gap-2.5 p-3 lg:absolute lg:left-3 lg:top-3 lg:max-w-[calc(100%-21rem)] lg:p-0">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl bg-[#0C0D10]/85 px-3 py-1.5 backdrop-blur-xl shadow-2xl">
            <span
              className={`ml-1 h-2 w-2 rounded-full ${
                cameraActive
                  ? "bg-accent-primary shadow-[0_0_8px_rgba(34,197,94,0.8)]"
                  : "bg-white/25"
              }`}
              title={cameraActive ? "Camera live" : "Camera standby"}
            />

            {cameraActive ? (
              <button
                onClick={stopCamera}
                disabled={manualRecording}
                title={
                  manualRecording
                    ? "Stop the recording before stopping the camera"
                    : undefined
                }
                className={softDangerBtn}
              >
                <CameraOff size={13} />
                Stop
              </button>
            ) : (
              <button
                onClick={startCamera}
                disabled={!backendOnline}
                className={softPrimaryBtn}
              >
                <Camera size={13} />
                Start
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSkeleton((v) => !v)}
              className={`${softPillBtn} ${
                showSkeleton
                  ? "border-accent-primary/30 bg-accent-primary/15 text-accent-primary"
                  : ""
              }`}
              title="Toggle MediaPipe Holistic skeleton overlay"
            >
              <Activity size={13} />
              Skeleton {showSkeleton ? "On" : "Off"}
            </button>

            {emotionAvailable && (
              <div className="flex items-center gap-2 rounded-lg bg-black/35 px-2.5 py-1">
                <ScanFace size={13} className="text-text-muted" />
                {cameraActive && emotion ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium capitalize text-text-primary">
                      {emotion.dominant}
                      <span className="ml-1 font-mono text-[11px] text-text-muted">
                        {Math.round(emotion.confidence * 100)}%
                      </span>
                    </span>
                    <div
                      className="flex h-3 items-end gap-[2px]"
                      aria-hidden="true"
                    >
                      {EMOTION_ORDER.map((name) => {
                        const score = emotionScore(emotion.scores, name);
                        const isTop = name === emotion.dominant.toLowerCase();
                        return (
                          <span
                            key={name}
                            title={`${name} ${Math.round(score * 100)}%`}
                            className={`w-[2.5px] rounded-sm ${
                              isTop ? "bg-emerald-400" : "bg-white/25"
                            }`}
                            style={{
                              height: `${Math.max(15, Math.round(score * 100))}%`,
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <span className="text-xs text-text-muted">—</span>
                )}
              </div>
            )}
          </div>

          {cameraActive && (
            <div className="pointer-events-auto">
              <FramingWarningArea cameraActive={cameraActive} />
            </div>
          )}
        </div>

        {/* BOTTOM-LEFT UNIFIED RECOGNITION PANEL (simple / detailed) */}
        <div
          className={`relative z-30 mx-3 mb-3 flex flex-col lg:absolute lg:bottom-4 lg:left-4 lg:mx-0 lg:mb-0 ${
            hudView === "detailed"
              ? "gap-3 p-3.5 lg:w-[390px]"
              : "gap-2 p-2.5 lg:w-[340px]"
          } ${floatPanelCls}`}
        >
          {/* Header: mode | view switch | auto-append | threshold */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className={segCls}>
              {(["auto", "manual"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => changeRecognitionMode(mode)}
                  disabled={manualRecording}
                  className={`${segBtnCls} capitalize ${
                    recognitionMode === mode ? segActiveCls : segIdleCls
                  } disabled:opacity-40`}
                >
                  {mode}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className={segCls} title="Switch between simple and detailed HUD">
                {(["simple", "detailed"] as const).map((view) => (
                  <button
                    key={view}
                    type="button"
                    onClick={() => setHudView(view)}
                    className={`${segBtnCls} capitalize ${
                      hudView === view ? segActiveCls : segIdleCls
                    }`}
                  >
                    {view}
                  </button>
                ))}
              </div>
              {recognitionMode === "auto" && (
                <div className="flex items-center gap-1.5 text-xs text-text-secondary">
                  <span className="text-[11px]">Auto</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoDetect}
                    aria-label="Auto-append"
                    onClick={() => setAutoDetect((v) => !v)}
                    className={`relative h-5 w-9 rounded-full transition-colors ${
                      autoDetect ? "bg-emerald-500/80" : "bg-white/15"
                    }`}
                  >
                    <span
                      className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                        autoDetect ? "translate-x-4" : ""
                      }`}
                    />
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() => setShowThreshold((v) => !v)}
                className="flex items-center gap-1 rounded-full border border-white/[0.07] bg-white/[0.06] px-2.5 py-1 text-[11px] text-text-secondary transition hover:bg-white/[0.12]"
                title="Confidence threshold"
              >
                <SlidersHorizontal size={11} />
                {Math.round(confidenceThreshold * 100)}%
                {showThreshold ? <ChevronDown size={11} /> : <ChevronUp size={11} />}
              </button>
            </div>
          </div>

          {showThreshold && (
            <div className={`px-3 py-2.5 ${insetCls}`}>
              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                <label htmlFor="confidence-threshold" className="text-text-secondary">
                  Auto-append threshold ({contract.frames}f window)
                </label>
                <span className="font-mono font-semibold text-emerald-300">
                  {Math.round(confidenceThreshold * 100)}%
                </span>
              </div>
              <input
                id="confidence-threshold"
                type="range"
                min={0}
                max={0.8}
                step={0.05}
                value={confidenceThreshold}
                onChange={(event) => setConfidenceThreshold(Number(event.target.value))}
                className="w-full accent-emerald-400"
              />
            </div>
          )}

          {recognitionMode === "manual" && (
            <div className={`flex items-center justify-between gap-3 p-2.5 ${insetCls}`}>
              <span className="text-[11px] text-text-muted">
                Record one sign, then stop.
              </span>
              <button
                type="button"
                onClick={() => toggleManualRecording()}
                disabled={!cameraActive}
                className={manualRecording ? softDangerBtn : softPrimaryBtn}
              >
                {manualRecording ? "Stop & recognize" : "Start recording"}
              </button>
            </div>
          )}

          {recognitionNotice && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-400/20 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              <ShieldAlert size={13} className="shrink-0" />
              <span>{recognitionNotice}</span>
            </div>
          )}

          {/* Body: simple readout OR detailed debug HUD, never both */}
          {hudView === "simple" ? (
            <div className={`px-3 py-2 ${insetCls}`}>
              {prediction && prediction.detected ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-lg font-semibold leading-tight tracking-tight text-text-primary">
                        {prediction.label}
                      </span>
                      {prediction.flag && (
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-medium ${
                            prediction.low
                              ? "bg-amber-400/15 text-amber-300"
                              : "bg-emerald-500/15 text-emerald-300"
                          }`}
                        >
                          {prediction.flag}
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold text-emerald-300">
                      {Math.round(prediction.confidence * 100)}%
                    </span>
                  </div>

                  <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                      style={{
                        width: `${Math.round(prediction.confidence * 100)}%`,
                      }}
                    />
                  </div>

                  {prediction.top5.length > 1 && (
                    <div className="flex items-center gap-2 pt-0.5 text-[10px] text-text-muted">
                      {prediction.top5.slice(1, 3).map((item, idx) => (
                        <span
                          key={idx}
                          className="inline-flex min-w-0 items-center gap-1 truncate rounded bg-white/[0.04] px-1.5 py-0.5"
                        >
                          <span className="truncate text-text-secondary">
                            {item.label}
                          </span>
                          <span className="font-mono">
                            {Math.round(item.confidence * 100)}%
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="py-1.5 text-center text-[11px] font-medium text-text-secondary">
                  {cameraActive
                    ? "Raise hands above rest line to sign"
                    : "Camera is off"}
                </p>
              )}
            </div>
          ) : (
            <div className={`p-3 ${insetCls}`}>
              <V2DebugPanel embedded visible />
            </div>
          )}
        </div>

        {/* RIGHT-SIDE FLOATING TRANSLATION & SPEECH PANEL */}
        <aside className="relative z-30 mx-3 mb-3 flex flex-col justify-between gap-5 bg-transparent p-1 lg:absolute lg:bottom-3 lg:right-3 lg:top-3 lg:mx-0 lg:mb-0 lg:h-[calc(100%-1.5rem)] lg:w-[295px] lg:overflow-y-auto">
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-end gap-1.5">
              <button
                onClick={handleBackspace}
                disabled={detectedHistory.length === 0}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0C0D10]/85 px-2.5 py-1.5 text-[11px] text-text-secondary backdrop-blur-xl transition-colors hover:bg-white/10 hover:text-text-primary disabled:opacity-35"
                title="Remove last detected sign"
              >
                <Delete size={11} />
                Back
              </button>
              <button
                onClick={handleClear}
                disabled={detectedHistory.length === 0 && !bengaliOutput}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0C0D10]/85 px-2.5 py-1.5 text-[11px] text-text-secondary backdrop-blur-xl transition-colors hover:bg-white/10 hover:text-text-primary disabled:opacity-35"
                title="Clear all recognized signs and output"
              >
                <Trash2 size={11} />
                Clear
              </button>
            </div>

            {/* Recognized signs (anchored TOP) */}
            <div className={`flex flex-col gap-2.5 p-3.5 ${floatPanelCls}`}>
            <div
              ref={historyScrollRef}
              className="w-full min-w-0 overflow-x-auto overflow-y-hidden py-0.5 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.2)_transparent]"
            >
              {detectedHistory.length === 0 ? (
                <span className="text-[11px] text-text-muted">
                  Signs appear here as you sign.
                </span>
              ) : (
                <div className="flex w-max items-center gap-1.5">
                  {detectedHistory.map((s, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        setDetectedHistory((prev) => prev.slice(0, idx));
                        emotionCollectionActiveRef.current = false;
                        resetEmotionCollection();
                        setBengaliOutput("");
                      }}
                      title="Click to remove signs from here"
                      className="shrink-0 whitespace-nowrap rounded-lg bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-text-primary transition-colors hover:bg-white/[0.15]"
                    >
                      {s.gloss}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex gap-1.5">
              <select
                value={pickSign}
                onChange={(e) => setPickSign(e.target.value)}
                className="min-w-0 flex-1 rounded-lg bg-black/35 px-3 py-1.5 text-[11px] text-text-primary [color-scheme:dark] focus:bg-black/50 focus:outline-none"
              >
                {catalog.map((c) => (
                  <option
                    key={c.label}
                    value={c.label}
                    className="bg-[#0C0D10] text-slate-100"
                  >
                    {c.label}{" "}
                    {c.bengali_meaning ? `— ${c.bengali_meaning}` : ""}
                  </option>
                ))}
              </select>

              <button
                onClick={handleAddPick}
                disabled={!pickSign}
                className="inline-flex items-center gap-1 rounded-lg bg-white/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-text-primary transition-colors hover:bg-white/[0.14] disabled:opacity-40"
              >
                <Plus size={11} />
                Add
              </button>
            </div>

            {(detectedHistory.length > 0 || emotionSummary) && (
              <div className="min-w-0 space-y-0.5 text-[10px] text-text-muted">
                {detectedHistory.length > 0 && (
                  <div className="truncate font-mono text-text-secondary">
                    {glossPreview}
                  </div>
                )}
                {emotionSummary && (
                  <div>
                    Tone:{" "}
                    <span className="capitalize text-text-secondary">
                      {emotionSummary.dominant}
                    </span>{" "}
                    · {Math.round(emotionSummary.confidence * 100)}%
                  </div>
                )}
              </div>
            )}
            </div>
          </div>

          {/* Bengali sentence (VERTICAL CENTER) */}
          <div className={`flex flex-col p-3.5 ${floatPanelCls}`}>
            <div
              ref={bengaliScrollRef}
              className="w-full min-w-0 overflow-x-auto overflow-y-hidden py-1 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.2)_transparent]"
            >
              {bengaliOutput ? (
                <p className="w-max whitespace-nowrap font-bengali text-lg font-semibold leading-relaxed text-text-primary">
                  {bengaliOutput}
                </p>
              ) : (
                <span className="text-[11px] text-text-muted">
                  Translated Bengali sentence appears here.
                </span>
              )}
            </div>
          </div>

          {/* Voice & Speak */}
          <div className={`flex flex-col gap-2.5 p-3.5 ${floatPanelCls}`}>
            <div className="flex items-center justify-end">
              <div className={`${segCls} w-full`}>
                <button
                  type="button"
                  onClick={() => {
                    setTtsEngine("free");
                    setVoiceId("1");
                  }}
                  className={`flex-1 ${segBtnCls} ${
                    ttsEngine === "free" ? segActiveCls : segIdleCls
                  }`}
                >
                  Edge TTS
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (ttsEngine !== "elevenlabs") {
                      setShowTtsPremiumModal(true);
                    }
                  }}
                  className={`flex-1 ${segBtnCls} ${
                    ttsEngine === "elevenlabs"
                      ? "bg-amber-400/20 text-amber-300"
                      : segIdleCls
                  }`}
                >
                  ElevenLabs
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(ttsEngine === "free"
                ? [
                    { id: "1", label: "Female · Nabanita" },
                    { id: "2", label: "Male · Pradeep" },
                  ]
                : [
                    { id: "eleven_1", label: "Female · Sarah" },
                    { id: "eleven_2", label: "Male · George" },
                  ]
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setVoiceId(v.id)}
                  className={`h-8 rounded-lg text-[11px] font-medium transition-colors ${
                    voiceId === v.id
                      ? ttsEngine === "free"
                        ? "bg-accent-primary/15 text-accent-primary"
                        : "bg-amber-400/20 text-amber-300"
                      : "bg-white/[0.06] text-text-secondary hover:bg-white/10 hover:text-text-primary"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            {ttsEngine === "elevenlabs" && (
              <p className="text-[10px] text-amber-300/80">
                Emotion tags preserved: [excited], [sad], [whispers], [happy]
              </p>
            )}

            <button
              onClick={handleStreamAndSpeak}
              disabled={detectedHistory.length === 0 || isGenerating}
              className="flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-accent-secondary text-xs font-semibold text-white transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {isGenerating ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  Generating...
                </>
              ) : isPlayingAudio ? (
                <>
                  <Volume2 size={13} className="animate-pulse" />
                  Speaking...
                </>
              ) : (
                <>
                  <Volume2 size={13} />
                  Speak in Bengali
                </>
              )}
            </button>
          </div>
        </aside>
      </div>

      {showTtsPremiumModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-white/[0.08] bg-surface p-6 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
                <ShieldAlert size={20} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-text-primary">
                  Switch to ElevenLabs premium voice?
                </h3>
                <span className="text-xs text-text-muted">
                  Expressive multilingual speech with emotion tags
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2 rounded-xl bg-black/25 p-4 text-xs leading-relaxed text-text-secondary">
              <p>
                Speech uses the ElevenLabs eleven_v3 model through your backend
                ELEVENLABS_API_KEY.
              </p>
              <p>Cloud API credits are used for every character generated.</p>
              <p className="font-medium text-amber-300">
                There is no automatic fallback. If the key is invalid or the
                quota runs out, you get an error instead of switching back to
                free mode.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowTtsPremiumModal(false)}
                className={softPillBtn}
              >
                Stay on free
              </button>
              <button
                type="button"
                onClick={() => {
                  setTtsEngine("elevenlabs");
                  setVoiceId("eleven_1");
                  setShowTtsPremiumModal(false);
                  toast.success("Switched to ElevenLabs premium voice.");
                }}
                className="rounded-full border border-amber-400/35 bg-amber-400/20 px-4 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-400/30"
              >
                Use ElevenLabs
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
```

---

# FILE: `frontend/src/components/camera/CameraFramingGuide.tsx`

```tsx
"use client";
import React, { useEffect, useRef, useState } from "react";
import { live } from "@/lib/liveStore";

type Status = "offline" | "no_person" | "no_face" | "hands_low" | "good";

const MESSAGE: Record<Status, string> = {
  offline: "Camera offline",
  no_person: "Step back — keep shoulders and hips in frame",
  no_face: "Keep your face inside the frame",
  hands_low: "Raise your hands above the green rest line to start",
  good: "Framing good — sign above the green line",
};

export function CameraFramingGuide({ cameraActive }: { cameraActive: boolean }) {
  const [status, setStatus] = useState<Status>("offline");
  const [visible, setVisible] = useState(false);
  const introUntilRef = useRef(0);
  const badSinceRef = useRef(0);

  useEffect(() => {
    if (!cameraActive) {
      setVisible(false);
      setStatus("offline");
      return;
    }
    introUntilRef.current = performance.now() + 4500;
    setVisible(true);

    const id = setInterval(() => {
      const sk = live.skeleton;
      const fresh = sk && performance.now() - live.skeletonAt < 500;
      let next: Status;
      if (!fresh || !sk?.pose?.[0] || !sk?.pose?.[1]) next = "no_person";
      else if (!live.faceOk) next = "no_face";
      else if (!live.raised) next = "hands_low";
      else next = "good";

      setStatus(next);
      const now = performance.now();
      if (next === "good") {
        badSinceRef.current = 0;
      } else if (!badSinceRef.current) {
        badSinceRef.current = now;
      }

      const inIntro = now < introUntilRef.current;
      const persistentlyBad =
        badSinceRef.current > 0 && now - badSinceRef.current > 1200;
      setVisible(inIntro || persistentlyBad);
    }, 200);

    return () => clearInterval(id);
  }, [cameraActive]);

  if (!cameraActive) return null;

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-20 flex items-end justify-center pb-24 transition-opacity duration-500 ${
        visible ? "opacity-100" : "opacity-0"
      }`}
      aria-hidden="true"
    >
      <div
        className={`rounded-full px-4 py-1.5 text-xs font-medium backdrop-blur-md ${
          status === "good"
            ? "bg-emerald-500/20 text-emerald-200"
            : "bg-black/55 text-text-primary"
        }`}
      >
        {MESSAGE[status]}
      </div>
    </div>
  );
}
```

---

# FILE: `frontend/src/components/camera/FramingWarningArea.tsx`

```tsx
"use client";
import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, AlertCircle, Info } from "lucide-react";
import { live } from "@/lib/liveStore";

type Kind = "good" | "info" | "warning";

export function FramingWarningArea({ cameraActive }: { cameraActive: boolean }) {
  const [msg, setMsg] = useState("Framing looks good.");
  const [kind, setKind] = useState<Kind>("good");
  const missRef = useRef(0);
  const lastChangeRef = useRef(0);

  useEffect(() => {
    if (!cameraActive) return;
    const id = setInterval(() => {
      const fresh = live.skeleton && performance.now() - live.skeletonAt < 600;
      let next = "Framing looks good.";
      let nextKind: Kind = "good";

      if (!fresh) {
        missRef.current += 1;
        if (missRef.current >= 3) {
          next = "Tracking lost — hold still.";
          nextKind = "warning";
        } else return;
      } else if (!live.faceOk) {
        missRef.current += 1;
        if (missRef.current >= 3) {
          next = "Face may be outside the frame.";
          nextKind = "warning";
        } else return;
      } else {
        missRef.current = 0;
        if (live.handsVisible === 1) {
          next = "One hand not detected — keep both hands in view.";
          nextKind = "info";
        } else if (live.handsVisible === 0) {
          next = "No hands detected — keep your upper body in view.";
          nextKind = "info";
        } else if (!live.raised) {
          next = "Raise hands above the green line to sign.";
          nextKind = "info";
        }
      }

      const now = Date.now();
      if (
        next !== msg &&
        (now - lastChangeRef.current > 2000 || nextKind === "good")
      ) {
        setMsg(next);
        setKind(nextKind);
        lastChangeRef.current = now;
      }
    }, 250);
    return () => clearInterval(id);
  }, [cameraActive, msg]);

  if (!cameraActive) return null;
  const cls =
    kind === "good"
      ? "bg-accent-primary/10 text-accent-primary"
      : kind === "warning"
      ? "bg-status-error/10 text-status-error"
      : "bg-black/20 text-text-secondary";

  return (
    <div
      className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-medium transition-colors duration-300 ${cls}`}
      role="status"
      aria-live="polite"
    >
      {kind === "good" ? (
        <CheckCircle2 size={14} className="shrink-0" />
      ) : kind === "warning" ? (
        <AlertCircle size={14} className="shrink-0" />
      ) : (
        <Info size={14} className="shrink-0 text-text-muted" />
      )}
      <span className="truncate">{msg}</span>
    </div>
  );
}
```

---

# FILE: `frontend/src/components/camera/HolisticSkeletonOverlay.tsx`

```tsx
"use client";
import React, { useEffect, useRef } from "react";
import { live, V2Skeleton } from "@/lib/liveStore";

// v2 constants (extract.py / dl_nondl_recognize_v2.py)
const RAISE_START_MARGIN = 0.1;
const RAISE_STOP_MARGIN = 0.05;
const REST_SHOULDER_FACTOR = 1.3;
const VIS_MIN = 0.5;

const SMOOTH_TAU_MS = 45;
const MAX_HOLD_MS = 160;

const POSE_EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [2, 4],
  [1, 3],
  [3, 5],
];
const HAND_EDGES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
];

// Soft, fine overlay styling: small dots, thin low-alpha strokes
const POSE_DOT_R = 3;
const POSE_LINE_W = 1.2;
const HAND_DOT_R = 1.6;
const HAND_WRIST_DOT_R = 2.2;
const HAND_LINE_W = 1.0;
const FACE_DOT_R = 1.2;
const COL_POSE_LINE = "rgba(255, 255, 255, 0.20)";
const COL_POSE_OK = "rgba(0, 255, 0, 0.75)";
const COL_POSE_LOW = "rgba(255, 165, 0, 0.75)";
const COL_HAND_LINE = "rgba(134, 239, 172, 0.35)";
const COL_HAND_DOT = "rgba(134, 239, 172, 0.80)";
const COL_FACE = "rgba(96, 165, 250, 0.55)";

type Pt = number[] | null;

function lerpPt(a: Pt, b: Pt, k: number): Pt {
  if (!a) return b;
  if (!b) return a;
  return a.map((v, i) => v + ((b[i] ?? v) - v) * k);
}

function lerpSk(a: V2Skeleton, b: V2Skeleton, k: number): V2Skeleton {
  return {
    ...b,
    pose: b.pose.map((p, i) => lerpPt(a.pose[i] ?? null, p, k)),
    hands: b.hands.map((hb, h) => {
      const ha = a.hands[h];
      if (!hb) return null;
      if (!ha) return hb;
      return hb.map((p, i) => lerpPt(ha[i] ?? null, p, k));
    }),
    face_full: b.face_full ?? a.face_full,
  };
}

/** Exact rest-line geometry from raise_levels() in the research script. */
function restGeometry(sk: V2Skeleton, w: number, h: number) {
  const L = sk.pose[0],
    R = sk.pose[1];
  if (!L || !R) return null;
  const slx = L[0] * w,
    sly = L[1] * h,
    srx = R[0] * w,
    sry = R[1] * h;
  const sw = Math.hypot(slx - srx, sly - sry);
  if (!(sw > 1e-6)) return null;
  const lh = sk.pose[6],
    rh = sk.pose[7];
  let restY: number;
  if (lh && rh && (lh[2] ?? 0) >= VIS_MIN && (rh[2] ?? 0) >= VIS_MIN) {
    restY = ((lh[1] + rh[1]) / 2) * h;
  } else {
    restY = (sly + sry) / 2 + REST_SHOULDER_FACTOR * sw;
  }
  return {
    restY,
    startY: restY - RAISE_START_MARGIN * sw,
    stopY: restY - RAISE_STOP_MARGIN * sw,
    sw,
  };
}

interface Props {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  cameraActive: boolean;
  visible: boolean;
  showRestLine?: boolean;
}

export function HolisticSkeletonOverlay({
  videoRef,
  cameraActive,
  visible,
  showRestLine = true,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const smoothRef = useRef<V2Skeleton | null>(null);
  const lastDrawRef = useRef(0);

  useEffect(() => {
    if (!cameraActive || !visible) {
      const c = canvasRef.current;
      c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
      smoothRef.current = null;
      return;
    }
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const cvs = canvasRef.current;
      const video = videoRef.current;
      if (!cvs || !video || !video.videoWidth) return;
      const ctx = cvs.getContext("2d");
      if (!ctx) return;

      const w = video.videoWidth,
        h = video.videoHeight;
      if (cvs.width !== w || cvs.height !== h) {
        cvs.width = w;
        cvs.height = h;
      }
      ctx.clearRect(0, 0, w, h);

      const now = performance.now();
      const sk = live.skeleton;
      if (!sk || now - live.skeletonAt > MAX_HOLD_MS) {
        smoothRef.current = null;
        return;
      }

      const dt = lastDrawRef.current ? now - lastDrawRef.current : 16;
      lastDrawRef.current = now;
      const alpha = 1 - Math.exp(-dt / SMOOTH_TAU_MS);
      smoothRef.current = smoothRef.current
        ? lerpSk(smoothRef.current, sk, alpha)
        : sk;
      const s = smoothRef.current;

      // Video element is CSS-mirrored; mirror coordinates here so text stays readable.
      const X = (nx: number) => (1 - nx) * w;
      const Y = (ny: number) => ny * h;
      const u = w / 480; // keep apparent sizes constant
      const dot = (p: Pt, r: number, fill: string) => {
        if (!p) return;
        ctx.beginPath();
        ctx.arc(X(p[0]), Y(p[1]), r * u, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
      };
      const line = (a: Pt, b: Pt, color: string, lw: number) => {
        if (!a || !b) return;
        ctx.beginPath();
        ctx.moveTo(X(a[0]), Y(a[1]));
        ctx.lineTo(X(b[0]), Y(b[1]));
        ctx.strokeStyle = color;
        ctx.lineWidth = lw * u;
        ctx.lineCap = "round";
        ctx.stroke();
      };

      // ── rest line + hysteresis margins (v2 framing contract) ──
      if (showRestLine) {
        const g = restGeometry(s, w, h);
        if (g) {
          ctx.save();
          ctx.setLineDash([6 * u, 6 * u]);
          ctx.strokeStyle = live.raised
            ? "rgba(0,255,0,0.85)"
            : "rgba(0,255,0,0.45)";
          ctx.lineWidth = 1.2 * u;
          ctx.beginPath();
          ctx.moveTo(0, g.restY);
          ctx.lineTo(w, g.restY);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = "rgba(255,255,255,0.30)";
          ctx.lineWidth = 1.0 * u;
          ctx.beginPath();
          ctx.moveTo(0, g.startY);
          ctx.lineTo(w, g.startY);
          ctx.stroke();
          ctx.font = `${11 * u}px ui-monospace, monospace`;
          ctx.fillStyle = live.raised ? "#00ff00" : "rgba(255,255,255,0.65)";
          ctx.fillText(
            live.raised ? "RAISED" : "RAISE ABOVE",
            8 * u,
            g.startY - 6 * u
          );
          ctx.restore();
        }
      }

      // ── face: fine, low-alpha blue points ──
      for (const p of s.face_full ?? []) dot(p, FACE_DOT_R, COL_FACE);

      // ── pose: thin lines, small dots (anchor wrists to hand[0] when hand is present) ──
      const posePt = (idx: number): Pt => {
        if (idx === 4 && s.hands[0]?.[0]) return s.hands[0][0];
        if (idx === 5 && s.hands[1]?.[0]) return s.hands[1][0];
        return s.pose[idx] ?? null;
      };
      for (const [i, j] of POSE_EDGES) {
        line(posePt(i), posePt(j), COL_POSE_LINE, POSE_LINE_W);
      }
      s.pose.forEach((p, idx) => {
        if (!p) return;
        if ((idx === 4 && s.hands[0]?.[0]) || (idx === 5 && s.hands[1]?.[0])) {
          return; // wrist is drawn once as the hand's wrist anchor
        }
        dot(p, POSE_DOT_R, (p[2] ?? 0) >= VIS_MIN ? COL_POSE_OK : COL_POSE_LOW);
      });

      // ── hands: soft pastel wire, tiny dots, slightly larger wrist anchor ──
      s.hands.forEach((hand) => {
        if (!hand) return;
        for (const [i, j] of HAND_EDGES)
          line(hand[i], hand[j], COL_HAND_LINE, HAND_LINE_W);
        hand.forEach((p, k) =>
          dot(p, k === 0 ? HAND_WRIST_DOT_R : HAND_DOT_R, COL_HAND_DOT)
        );
      });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cameraActive, visible, showRestLine, videoRef]);

  if (!cameraActive || !visible) return null;
  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 z-10 h-full w-full object-cover"
      aria-hidden="true"
    />
  );
}
```

---

# FILE: `frontend/src/components/camera/V2DebugPanel.tsx`

```tsx
"use client";
import React, { useEffect, useState } from "react";
import { live, subscribeResult, V2Result } from "@/lib/liveStore";

const pct = (v: number) => Math.round(v * 100);
const fx = (v: number | null | undefined, d = 2) =>
  v === null || v === undefined || !Number.isFinite(v) ? "--" : v.toFixed(d);

export function V2DebugPanel({
  visible,
  embedded = false,
}: {
  visible: boolean;
  embedded?: boolean;
}) {
  const [, force] = useState(0);
  const [res, setRes] = useState<V2Result | null>(live.result);

  useEffect(() => subscribeResult(() => setRes(live.result)), []);
  useEffect(() => {
    if (!visible) return;
    const id = setInterval(() => force((n) => n + 1), 100);
    return () => clearInterval(id);
  }, [visible]);

  if (!visible) return null;
  const d = res?.debug;
  const tag = `HYBRID ${d?.part_on === false ? "JOINT" : "PART"}`;
  const top = d ? Math.max(d.fused[d.ranking[0]] ?? 0, 1e-9) : 1;
  const ageS = live.resultAt ? (performance.now() - live.resultAt) / 1000 : 0;

  const Row = ({ children }: { children: React.ReactNode }) => (
    <div className="whitespace-pre-wrap break-words">{children}</div>
  );

  const shell = embedded
    ? "w-full font-mono text-[11px] leading-[1.45] text-text-secondary"
    : "pointer-events-auto w-full max-w-[390px] overflow-hidden rounded-2xl bg-[#0C0D10]/90 p-3 font-mono text-[11px] leading-[1.45] text-text-secondary shadow-2xl backdrop-blur-xl sm:w-[390px]";
  return (
    <div className={shell}>
      <Row>
        <span className="text-sky-300">
          mode {live.mode.toUpperCase()} state {live.state}
        </span>
        <span className="text-text-muted"> [{tag}]</span>
      </Row>
      <Row>
        fps {live.processFps.toFixed(1)} infer {live.inferMs.toFixed(1)} ms
      </Row>
      <Row>
        hand raise:{" "}
        <span className={live.raised ? "text-emerald-400" : "text-text-muted"}>
          {live.raised ? "YES" : "no"}
        </span>
        <span className="text-text-muted"> hands {live.handsVisible}/2</span>
      </Row>
      {live.state === "SIGN" && (
        <Row>
          <span className="text-rose-400">
            REC {live.recS.toFixed(1)}s frames {String(live.recN).padStart(3, " ")}
          </span>
        </Row>
      )}

      {res && d && (
        <>
          <div className="my-2 h-px bg-white/10" />
          <div
            className={`text-[15px] font-semibold ${
              res.low ? "text-sky-300" : "text-emerald-300"
            }`}
          >
            {res.label}
            {res.low ? " (low)" : ""}
          </div>
          <Row>
            conf {pct(res.confidence)}% {res.flag}
            <span className="text-text-muted"> {ageS.toFixed(1)}s ago</span>
          </Row>

          <div className="mt-1.5 space-y-0.5">
            {d.ranking.slice(0, 3).map((i, k) => (
              <Row key={i}>
                <span className="text-text-primary">
                  {k + 1}. {d.candidates[i].padEnd(14).slice(0, 14)}
                </span>
                {String(Math.round((d.fused[i] / top) * 100)).padStart(4)}
                <span className="text-emerald-300">
                  {" "}
                  DL {String(pct(d.p[i])).padStart(3)}%
                </span>
                <span className="text-amber-300"> r={fx(d.r[i])}x</span>
              </Row>
            ))}
          </div>

          {d.part_r.some((v) => v !== null) && (
            <Row>
              <span className="text-amber-300">
                parts:{" "}
                {d.part_names
                  .map((n, i) =>
                    d.part_r[i] === null ? null : `${n} ${fx(d.part_r[i])}`
                  )
                  .filter(Boolean)
                  .join("  ")}
              </span>
            </Row>
          )}

          <Row>
            DL : {d.dl_order.slice(0, 5).map((i) => d.candidates[i]).join(" ")}
          </Row>
          <Row>
            DTW:{" "}
            {d.dtw_order.slice(0, 5).map((i) => d.candidates[i]).join(" ") ||
              "--"}
          </Row>
          <Row>
            tta {pct(res.tta_stability ?? 0)}% p1 {pct(d.p1)}% rbest{" "}
            {fx(res.r_best)}
            {d.deep ? <span className="text-sky-300"> [deep]</span> : null}
          </Row>
          {res.note && res.note !== "ok" && (
            <Row>
              <span className="text-orange-400">QUALITY: {res.note}</span>
            </Row>
          )}
          {!res.dtw_active && (
            <Row>
              <span className="text-status-error">
                DTW INACTIVE — ONNX only
              </span>
            </Row>
          )}
        </>
      )}
    </div>
  );
}
```

---

# FILE: `frontend/src/lib/liveStore.ts`

```typescript
export interface V2Skeleton {
  pose: (number[] | null)[];
  hands: ((number[] | null)[] | null)[];
  face: (number[] | null)[];
  face_full?: (number[] | null)[];
  face_ok?: boolean;
  hands_present?: boolean[];
  held?: boolean[];
  W?: number;
  H?: number;
}

export interface V2Debug {
  rule: string;
  part_on: boolean;
  win: number;
  candidates: string[];
  ranking: number[];
  dl_order: number[];
  dtw_order: number[];
  fused: number[];
  p: number[];
  r: (number | null)[];
  part_names: string[];
  part_r: (number | null)[];
  p1: number;
  dl_margin: number;
  d_margin: number;
  gap: number;
  deep: boolean;
  mask_fallback: boolean;
}

export interface V2Result {
  label: string;
  confidence: number;
  flag?: string;
  low?: boolean;
  note?: string;
  tta_stability?: number;
  r_best?: number | null;
  dtw_active?: boolean;
  infer_ms?: number;
  debug?: V2Debug | null;
}

export interface LiveState {
  skeleton: V2Skeleton | null;
  skeletonAt: number;
  state: string;
  mode: string;
  raised: boolean;
  faceOk: boolean;
  handsVisible: number;
  handsRaised: number;
  recS: number;
  recN: number;
  processFps: number;
  captureFps: number;
  droppedFrames: number;
  inferMs: number;
  result: V2Result | null;
  resultAt: number;
}

export const live: LiveState = {
  skeleton: null,
  skeletonAt: 0,
  state: "IDLE",
  mode: "auto",
  raised: false,
  faceOk: false,
  handsVisible: 0,
  handsRaised: 0,
  recS: 0,
  recN: 0,
  processFps: 0,
  captureFps: 0,
  droppedFrames: 0,
  inferMs: 0,
  result: null,
  resultAt: 0,
};

export function setLive(patch: Partial<LiveState>) {
  Object.assign(live, patch);
}

type Listener = () => void;
const listeners = new Set<Listener>();

/** Called only when a finished recognition arrives (low frequency). */
export function emitResult() {
  listeners.forEach((l) => l());
}

export function subscribeResult(l: Listener) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function resetLive() {
  setLive({
    skeleton: null,
    skeletonAt: 0,
    state: "IDLE",
    raised: false,
    faceOk: false,
    handsVisible: 0,
    handsRaised: 0,
    recS: 0,
    recN: 0,
    processFps: 0,
    droppedFrames: 0,
    inferMs: 0,
    result: null,
    resultAt: 0,
  });
  emitResult();
}
```

---

