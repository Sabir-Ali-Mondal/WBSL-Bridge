"""Parity tests: web pipeline vs model_training_zone/dl_nondl_recognize_v2.py.
Run from project root:
    & ".venv\\Scripts\\python.exe" -m pytest backend/tests/test_parity.py -v -s
"""
import argparse
import importlib
import os
import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parents[2]
TZ = ROOT / "model_training_zone"
sys.path.insert(0, str(TZ))


@pytest.fixture(scope="module")
def R():
    return importlib.import_module("dl_nondl_recognize_v2")


@pytest.fixture(scope="module")
def engine(R):
    import backend.dtw_engine as de
    model_dir = R.find_model_dir(None)
    sess, in_name, out_name, classes = R.load_model(model_dir)
    os.environ["WBSL_DTW_FEATURES_DIR"] = str(R.find_features_dir("3"))
    if R.PART_MAP_FILE.exists():
        os.environ["WBSL_DTW_PART_MAP"] = str(R.PART_MAP_FILE)
    assert de.init_engine(model_dir, classes), "DTW engine failed to initialise"
    return de, sess, in_name, out_name, classes


@pytest.fixture(scope="module")
def rbank(R, engine):
    de, sess, in_name, out_name, classes = engine
    args = argparse.Namespace(
        parts="auto", part_map=os.environ.get("WBSL_DTW_PART_MAP"),
        rediscover=False, n_content=R.N_CONTENT,
    )
    pmap = R.get_part_map(args)
    base_w = R.parse_part_w(None, pmap["names"])
    pr = dict(R.PR)
    bank = R.PartBank(R.find_features_dir("3"), classes, pmap, base_w, pr, preload=True)
    return bank, pr, base_w


def _synth_frames(R, F, seed, gaps=True):
    pose0, hands0, face0, iu0, W, H = R._synth_base()
    rng = np.random.default_rng(seed)
    out = []
    for i in range(F):
        t = i / max(F - 1, 1)
        pose, hands, face = pose0.copy(), hands0.copy(), face0.copy()
        hands[:, :, 0] += 0.02 * np.sin(2 * np.pi * t)
        pose[:, 0] += 0.005 * rng.normal(size=8)
        held = np.zeros(2, bool)
        if gaps and i % 7 == 3:
            hands[0] = np.nan
            held[0] = True
        if gaps and i % 11 == 5:
            pose[2] = np.nan
        if gaps and i % 13 == 7:
            face[:] = np.nan
        fok = bool(np.isfinite(face).all())
        out.append((pose, hands, face, fok, iu0.copy(), held))
    return out, W, H


# 1 ── _hold_valid must be nearest-valid, not ffill/bfill
def test_hold_valid_nearest_fill(R):
    import backend.dtw_engine as de
    rng = np.random.default_rng(7)
    for shape in [(20, 8, 4), (15, 2, 21, 3)]:
        a = rng.normal(size=shape).astype(np.float32)
        a[[2, 3, 9]] = np.nan
        np.testing.assert_array_equal(de._hold_valid(a), R._hold_valid(a))


# 2 ── build_clip2 feature-level parity (also catches complete_mask divergence)
@pytest.mark.parametrize("seed,F", [(1, 24), (2, 40), (3, 18)])
def test_build_clip2_feature_parity(R, seed, F):
    import backend.dtw_engine as de
    from backend.extract import FACE_CACHE_IDX as WEB_FACE
    assert len(WEB_FACE) == len(R.EX.FACE_CACHE_IDX), (
        "FACE_CACHE_IDX differs between backend and training extract — align them first"
    )
    frames, W, H = _synth_frames(R, F, seed)
    rbuf = [R.Fr(p, h, f, ok, iu, i / 30.0, hd) for i, (p, h, f, ok, iu, hd) in enumerate(frames)]
    wbuf = [dict(pose=p, hands=h, face=f, face_ok=ok, in_use=iu, held=hd, W=W, H=H)
            for (p, h, f, ok, iu, hd) in frames]
    rb = R.build_clip2(rbuf, W, H, 30.0, 4)
    wb = de.build_clip2(wbuf, F / 30.0, 4)
    assert rb["note"] == wb["note"], (rb["note"], wb["note"])
    np.testing.assert_allclose(rb["feats"], wb["feats"], atol=1e-5, rtol=1e-4)
    for a, b in zip(rb["variants"], wb["variants"]):
        np.testing.assert_allclose(a, b, atol=1e-5, rtol=1e-4)
    for k in rb["parts"]:
        np.testing.assert_array_equal(rb["parts"][k], wb["parts"][k], err_msg=k)


# 3 ── DL top-N must span ALL classes (NONE must be able to win)
def test_dl_top_over_all_classes(engine, monkeypatch):
    de, sess, in_name, out_name, classes = engine
    if "NONE" not in classes:
        pytest.skip("model has no NONE class")
    p = np.full(len(classes), 0.01)
    p[classes.index("NONE")] = 0.9
    p /= p.sum()
    monkeypatch.setattr(de, "_dl_probs", lambda *a, **k: (p, 1.0))
    feats = np.random.default_rng(0).normal(0, 0.1, (1, 64, 98)).astype(np.float32)
    parts = {k: np.ones(64, bool) for k in de.PART_ORDER + ["ALL"]}
    clip = dict(feats=feats, variants=[feats], note="ok", real=parts["ALL"], parts=parts)
    res = de.hybrid_recognize(clip, sess, in_name, classes)
    assert res["label"] == "NONE", res


# 4 ── End-to-end decision parity on research recordings
def test_recorded_decision_parity(R, engine, rbank):
    rec_dir = TZ / "hybrid_recordings"
    files = sorted(rec_dir.glob("*.npz"))[:25] if rec_dir.exists() else []
    if not files:
        pytest.skip("no labelled recordings — run research script and label some signs first")
    de, sess, in_name, out_name, classes = engine
    bank, pr, base_w = rbank
    mismatches = []
    for f in files:
        z = np.load(f, allow_pickle=False)
        feats = np.asarray(z["final_features"], np.float32)[None]
        if "part_masks" in z and "part_names" in z:
            pn = [str(s) for s in z["part_names"]]
            parts = {k: np.asarray(v, bool) for k, v in zip(pn, z["part_masks"])}
            parts.setdefault("ALL", np.ones(64, bool))
        else:
            real = np.asarray(z["real_mask"], bool) if "real_mask" in z else np.ones(64, bool)
            parts = {k: real for k in de.PART_ORDER + ["ALL"]}
        note = str(z["quality"]) if "quality" in z else "ok"
        clip = dict(feats=feats, variants=[feats], note=note, real=parts["ALL"], parts=parts)
        rres = R.evidence(sess, in_name, out_name, classes, bank, clip, pr, base_w, True, True)
        dec = R.decide(rres["ev"], pr, rule="v2")
        if dec["want_deep"] and len(dec["finalists"]) > 1:
            dd = R.deep_pair(bank, rres, pr, dec["finalists"])
            dec = R.decide(rres["ev"], pr, dd, rule="v2")
        wres = de.hybrid_recognize(clip, sess, in_name, classes)
        rlabel = rres["cands"][dec["win"]]
        if (wres["label"] != rlabel or wres["flag"] != dec["flag"]
                or abs(wres["confidence"] * 100 - dec["conf"]) > 0.5):
            mismatches.append((f.name, rlabel, dec["flag"], wres["label"], wres["flag"]))
    assert not mismatches, mismatches


# 5 ── Span state machine parity on identical synthetic input
def test_state_machine_parity(R):
    from backend.streaming import StreamSession, update_span_state
    seq = ([False] * 20 + [True] * 43 + [False] * 10)
    # Reference: research auto-mode loop
    up = down = 0
    state = "IDLE"
    pre, buf = [], []
    ref_trigger = ref_end = None
    last_up = 0
    for i, raised in enumerate(seq):
        lowered = not raised
        if state == "IDLE":
            pre.append(i)
            pre = pre[-(R.EX.PRE_ROLL + R.RAISE_CONFIRM_FRAMES):]
            up = up + 1 if raised else (0 if lowered else up)
            if up >= R.RAISE_CONFIRM_FRAMES:
                state, down, buf = "SIGN", 0, list(pre)
                last_up = len(buf) - 1
                ref_trigger = i
        else:
            buf.append(i)
            rel = len(buf) - 1
            if raised:
                last_up, down = rel, 0
            elif lowered:
                down += 1
            if down >= R.LOWER_CONFIRM_FRAMES:
                ref_end = min(last_up + R.EX.KEEP_TAIL, rel) + 1
                break
    sess = StreamSession()
    web_trigger = web_end = None
    for i, raised in enumerate(seq):
        st = update_span_state(sess, raised, not raised, {"i": i}, None, False, i / 30.0)
        if st == "SIGN" and web_trigger is None and sess.state == "SIGN":
            web_trigger = i
        if st == "SPAN_COMPLETE":
            web_end = len(sess.frames)
            break
    assert web_trigger == ref_trigger
    assert web_end == ref_end


# 6 ── Engine configuration guard
def test_engine_config(engine):
    de = engine[0]
    cfg = de.get_recognition_config()
    assert cfg["dtw_ready"], cfg
    assert cfg["numba"], "numba missing"
    assert cfg["part_names"] != ["ALL"], "single-channel DTW — copy part_map.json (Phase 5)"


def test_debug_payload_matches_research(R, engine, rbank):
    rec_dir = TZ / "hybrid_recordings"
    files = sorted(rec_dir.glob("*.npz"))[:10] if rec_dir.exists() else []
    if not files:
        pytest.skip("no recordings")
    de, sess, in_name, out_name, classes = engine
    bank, pr, base_w = rbank
    for f in files:
        z = np.load(f, allow_pickle=False)
        feats = np.asarray(z["final_features"], np.float32)[None]
        if "part_names" in z and "part_masks" in z:
            pn = [str(s) for s in z["part_names"]]
            parts = {k: np.asarray(v, bool) for k, v in zip(pn, z["part_masks"])}
        else:
            rm = np.asarray(z["real_mask"], bool) if "real_mask" in z else np.ones(64, bool)
            parts = {n: rm for n in bank.names}
        parts.setdefault("ALL", np.ones(64, bool))
        note = str(z["quality"]) if "quality" in z else "ok"
        clip = dict(feats=feats, variants=[feats], note=note,
                    real=parts["ALL"], parts=parts)
        rres = R.evidence(sess, in_name, out_name, classes, bank, clip,
                          pr, base_w, True, True)
        dec = R.decide(rres["ev"], pr, rule="v2")
        if dec["want_deep"] and len(dec["finalists"]) > 1:
            dd = R.deep_pair(bank, rres, pr, dec["finalists"])
            dec = R.decide(rres["ev"], pr, dd, rule="v2")
        dbg = de.hybrid_recognize(clip, sess, in_name, classes)["debug"]
        assert dbg["candidates"] == rres["cands"], f.name
        assert dbg["dl_order"] == dec["dl_order"], f.name
        assert dbg["dtw_order"] == dec["dtw_order"], f.name
        assert dbg["deep"] == dec["deep"], f.name
        np.testing.assert_allclose(dbg["fused"], dec["fused"], atol=1e-6)
        np.testing.assert_allclose(dbg["p"], rres["p"], atol=1e-6)
        rw = rres["ev"]["rch"][dec["win"]]
        got = np.array([np.nan if v is None else v for v in dbg["part_r"]])
        np.testing.assert_allclose(got, rw, atol=1e-6, equal_nan=True)


def test_skeleton_payload_is_v2_complete():
    import backend.main as m
    from backend.extract import FACE_CACHE_IDX
    fd = {
        "pose": np.tile(np.array([0.5, 0.5, 0.0, 1.0], np.float32), (8, 1)),
        "hands": np.zeros((2, 21, 3), np.float32),
        "face": np.zeros((len(FACE_CACHE_IDX), 3), np.float32),
        "face_ok": True,
        "held": np.zeros(2, bool),
        "W": 480,
        "H": 360,
    }
    sk = m._pack_skeleton(fd)
    assert len(sk["pose"]) == 8
    assert len(sk["hands"][0]) == 21
    assert len(sk["face_full"]) == len(FACE_CACHE_IDX)
    assert sk["hands_present"] == [True, True]

