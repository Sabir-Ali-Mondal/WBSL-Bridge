"""Versioned binary protocol for experimental browser-extracted landmarks.

Packet v1 is little-endian:
  fixed header, UTF-8 session ID, then float32 landmark values.
Landmark payload order is pose (8 x 5), left hand (21 x 5), right hand
(21 x 5), and selected face points (21 x 5). Each point is x, y, z,
visibility, presence; an unavailable presence score is -1. Missing groups
have count 0.
"""

from dataclasses import dataclass
import math
import struct

import numpy as np


MAGIC = b"WBLS"
VERSION = 1
FLAG_MANUAL = 1
FLAG_RECORDING = 2
HEADER = struct.Struct("<4sBBHIdfHHBBBBHf")
MAX_SESSION_ID_BYTES = 64
VALUES_PER_POINT = 5
MAX_PACKET_BYTES = HEADER.size + MAX_SESSION_ID_BYTES + (
    8 + 2 * 21 + 21
) * VALUES_PER_POINT * 4


@dataclass(frozen=True)
class LandmarkPacket:
    session_id: str
    seq: int
    capture_time: float
    max_span_s: float
    width: int
    height: int
    pose: np.ndarray | None
    left_hand: np.ndarray | None
    right_hand: np.ndarray | None
    face: np.ndarray | None
    inference_ms: float
    mode: str
    recording: bool


def parse_landmark_packet(data: bytes, expected_session_id: str) -> LandmarkPacket:
    if len(data) < HEADER.size or len(data) > MAX_PACKET_BYTES:
        raise ValueError("Invalid landmark packet size.")

    (
        magic,
        version,
        flags,
        header_size,
        seq,
        capture_time,
        max_span_s,
        width,
        height,
        pose_count,
        left_count,
        right_count,
        face_count,
        session_id_size,
        inference_ms,
    ) = HEADER.unpack_from(data)

    if magic != MAGIC:
        raise ValueError("Invalid landmark packet magic.")
    if version != VERSION:
        raise ValueError("Unsupported landmark protocol version.")
    if flags & ~(FLAG_MANUAL | FLAG_RECORDING):
        raise ValueError("Unknown landmark packet flags.")
    if flags & FLAG_RECORDING and not flags & FLAG_MANUAL:
        raise ValueError("Recording flag requires manual mode.")
    if not 1 <= session_id_size <= MAX_SESSION_ID_BYTES:
        raise ValueError("Invalid session ID length.")
    if header_size != HEADER.size + session_id_size or header_size > len(data):
        raise ValueError("Invalid landmark packet header size.")

    try:
        session_id = data[HEADER.size:header_size].decode("utf-8", errors="strict")
    except UnicodeDecodeError as exc:
        raise ValueError("Session ID is not valid UTF-8.") from exc
    if session_id != expected_session_id:
        raise ValueError("Session ID does not match the WebSocket session.")

    if pose_count not in (0, 8):
        raise ValueError("Pose landmark count must be 0 or 8.")
    if left_count not in (0, 21) or right_count not in (0, 21):
        raise ValueError("Hand landmark counts must be 0 or 21.")
    if face_count not in (0, 21):
        raise ValueError("Face landmark count must be 0 or 21.")
    if not (1 <= width <= 4096 and 1 <= height <= 4096):
        raise ValueError("Invalid frame dimensions.")
    if not math.isfinite(capture_time) or capture_time < 0:
        raise ValueError("Invalid capture timestamp.")
    if not math.isfinite(max_span_s) or not 2.0 <= max_span_s <= 12.0:
        raise ValueError("Invalid sign timeout.")
    if not math.isfinite(inference_ms) or not 0 <= inference_ms <= 60000:
        raise ValueError("Invalid browser inference duration.")

    value_count = (
        pose_count + left_count + right_count + face_count
    ) * VALUES_PER_POINT
    expected_size = header_size + value_count * 4
    if len(data) != expected_size:
        raise ValueError("Landmark packet length does not match its counts.")

    values = np.frombuffer(data, dtype="<f4", count=value_count, offset=header_size)
    if not np.isfinite(values).all() or (np.abs(values) > 100).any():
        raise ValueError("Landmark values must be finite and within range.")

    offset = 0

    def take(count: int, shape: tuple[int, ...]) -> np.ndarray | None:
        nonlocal offset
        if count == 0:
            return None
        size = int(np.prod(shape))
        result = values[offset : offset + size].reshape(shape).copy()
        offset += size
        return result

    pose = take(pose_count, (8, VALUES_PER_POINT))
    left_hand = take(left_count, (21, VALUES_PER_POINT))
    right_hand = take(right_count, (21, VALUES_PER_POINT))
    face = take(face_count, (21, VALUES_PER_POINT))
    for group in (pose, left_hand, right_hand, face):
        if group is None:
            continue
        visibility = group[:, 3]
        presence = group[:, 4]
        if ((visibility < 0).any() or (visibility > 1).any()):
            raise ValueError("Landmark visibility must be between 0 and 1.")
        if ((presence != -1) & ((presence < 0) | (presence > 1))).any():
            raise ValueError("Landmark presence must be -1 or between 0 and 1.")

    return LandmarkPacket(
        session_id=session_id,
        seq=seq,
        capture_time=capture_time,
        max_span_s=float(max_span_s),
        width=width,
        height=height,
        pose=pose,
        left_hand=left_hand,
        right_hand=right_hand,
        face=face,
        inference_ms=float(inference_ms),
        mode="manual" if flags & FLAG_MANUAL else "auto",
        recording=bool(flags & FLAG_RECORDING),
    )


def is_newer_sequence(seq: int, previous: int | None) -> bool:
    if previous is None:
        return True
    delta = (seq - previous) & 0xFFFFFFFF
    return 0 < delta < 0x80000000
