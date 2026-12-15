"""Reconnaissance locale du satellite. Aucun accès aux images et pistes du miroir."""
import base64

import numpy as np

from browser_camera import MAX_BYTES, decode_jpeg
from vision import MIN_FACE_PIXELS, Vision


class SatelliteCamera:
    """Une instance par conversation. Les pistes disparaissent avec la session."""

    def __init__(self, source_id, minimum):
        self.source_id = source_id
        self.minimum = minimum
        self.vision = None
        self.last_sequence = -1

    def analyze(self, event, models, profiles, threshold):
        sequence, encoded = event.get("sequence"), event.get("jpeg")
        if (event.get("sourceId") != self.source_id
                or self.minimum not in (48, MIN_FACE_PIXELS)
                or event.get("minFacePixels") != self.minimum
                or type(sequence) is not int or not self.last_sequence < sequence <= 0xffffffff
                or not isinstance(encoded, str) or len(encoded) > 4 * ((MAX_BYTES + 2) // 3)):
            return None
        try:
            jpeg = base64.b64decode(encoded, validate=True)
        except ValueError:
            return None
        frame = decode_jpeg(jpeg, max_width=640, max_height=480)
        if frame is None:
            return None
        self.last_sequence = sequence
        if self.vision is None:
            vision = Vision(models, threshold, min_face_pixels=self.minimum)
            vision.set_profiles([(key, np.asarray(values, dtype=np.float32)) for key, values in profiles])
            # Pas de maintien d’une identité établie sur une image antérieure.
            vision.configure_identity_hold(0)
            self.vision = vision
        people, _, _ = self.vision.analyze(frame)
        return people
