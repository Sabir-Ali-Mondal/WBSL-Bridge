"""Per-session state for continuous sign detection."""

from collections import OrderedDict, deque

import numpy as np

from backend.extract import (
    HOLD_MAX_AGE,
    KEEP_TAIL,
    MAX_SPAN_S,
    PRE_ROLL,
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
        self.max_span_s = getattr(self, "max_span_s", 6.0)
        self.state = "IDLE"
        self.last_up_idx = 0
        self.span_t0 = 0.0
        self.frame_index = 0
        self.pre_roll = deque(maxlen=PRE_ROLL + 1)
        self.frames = []
        self.features = []
        self.timestamps = []
        self.miss = 0
        self.manual_recording = False
        self.hand_holder = make_hand_holder(HOLD_MAX_AGE)
        self.last_emotion = None
        self.last_emotion_at = None
        self.browser_emotion_last_at = None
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
    """Start on the first raised frame; finish on both-down or the time limit."""
    sess.frame_index += 1

    if sess.state == "IDLE":
        if sess.need_lower:
            if lowered_now:
                sess.need_lower = False
            else:
                return "IDLE"
        sess.pre_roll.append((frame_data, feature_vec, is_complete, timestamp))
        if raised_now:
            sess.state = "SIGN"
            sess.span_t0 = timestamp
            sess.frames = [fd for fd, _, _, _ in sess.pre_roll]
            sess.features = [
                (i, feat, comp)
                for i, (_, feat, comp, _) in enumerate(sess.pre_roll)
            ]
            sess.timestamps = [ts for _, _, _, ts in sess.pre_roll]
            sess.last_up_idx = len(sess.frames) - 1
            return "SIGN"
        return "IDLE"

    sess.frames.append(frame_data)
    rel_idx = len(sess.frames) - 1
    sess.features.append((rel_idx, feature_vec, is_complete))
    sess.timestamps.append(timestamp)

    if raised_now:
        sess.last_up_idx = rel_idx

    timed_out = (timestamp - sess.span_t0) >= getattr(sess, "max_span_s", MAX_SPAN_S)
    if lowered_now or timed_out:
        end_idx = min(sess.last_up_idx + KEEP_TAIL, rel_idx)
        sess.frames = sess.frames[: end_idx + 1]
        sess.features = sess.features[: end_idx + 1]
        sess.timestamps = sess.timestamps[: end_idx + 1]
        sess.state = "IDLE"
        sess.pre_roll.clear()
        sess.need_lower = not lowered_now
        return "SPAN_COMPLETE"
    return "SIGN"
