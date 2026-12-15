import asyncio
import base64
import json
import sys
import threading
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock, patch

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "perception"))
from satellite_camera import SatelliteCamera
from vision import Vision
from worker import Worker


def encoded(width=320, height=240):
    pixels = np.random.default_rng(42).integers(60, 190, (height, width, 3), dtype=np.uint8)
    return base64.b64encode(cv2.imencode(".jpg", pixels)[1]).decode("ascii")


JPEG = encoded()


def frame(sequence, source="salon", minimum=48, jpeg=JPEG):
    return {"type": "satellite_frame", "sequence": sequence, "sourceId": source,
            "minFacePixels": minimum, "jpeg": jpeg}


class SatelliteTests(unittest.TestCase):
    def test_quality_limit_and_votes_are_isolated_by_source(self):
        # Détection et descripteur simulés. Le contrôle qualité et le vote sont réels.
        face = np.array([[14, 14, 48, 52, 23, 30, 53, 30, 38, 40, 30, 52, 46, 52, .99]], np.float32)
        feature = np.ones(128, np.float32) / np.sqrt(128)
        profiles = [("alice", [feature])]
        camera = SatelliteCamera("salon", 48)
        other = SatelliteCamera("bureau", 72)
        with patch("vision.cv2.FaceDetectorYN.create") as detector, \
                patch("vision.cv2.FaceRecognizerSF.create") as recognizer, \
                patch("vision.time.monotonic") as clock:
            detector.return_value.detect.return_value = (None, face)
            recognizer.return_value.feature.return_value = feature
            mirror = Vision(Path("."))
            mirror.set_profiles(profiles)
            pixels = cv2.imdecode(np.frombuffer(base64.b64decode(JPEG), np.uint8), cv2.IMREAD_COLOR)
            for i in range(4):
                clock.return_value = 10 + i * .125
                people = camera.analyze(frame(i), Path("."), profiles, .42)
                self.assertEqual(people[0]["profileId"], "alice" if i == 3 else None)
                self.assertIsNone(camera.analyze(frame(i), Path("."), profiles, .42))
                self.assertIsNone(other.analyze(frame(i, "bureau", 72), Path("."), profiles, .42)[0]["profileId"])
                self.assertIsNone(mirror.analyze(pixels)[0][0]["profileId"])
            self.assertEqual(mirror.min_face_pixels, 72)
            self.assertEqual(camera.vision.identity_hold, 0)
            self.assertIsNone(camera.analyze(frame(5, minimum=72), Path("."), profiles, .42))
            self.assertIsNone(camera.analyze(frame(5, "bureau"), Path("."), profiles, .42))
            new = SatelliteCamera("suivante", 48)
            self.assertIsNone(new.analyze(frame(0, "suivante"), Path("."), profiles, .42)[0]["profileId"])
            face[0, 2:4] = [72, 72]
            for i in range(4):
                clock.return_value = 12 + i * .125
                identity = mirror.analyze(pixels)[0][0]["profileId"]
            self.assertEqual(identity, "alice")

    def test_reject_before_decode(self):
        camera = SatelliteCamera("salon", 48)
        with patch("browser_camera.cv2.imdecode", side_effect=AssertionError("image inattendue")):
            for jpeg in ["!", "YQ==", "a" * 350000, encoded(641, 480), encoded(640, 481)]:
                self.assertIsNone(camera.analyze(frame(1, jpeg=jpeg), Path("."), [], .42))
            self.assertIsNone(camera.analyze(frame(-1), Path("."), [], .42))
            self.assertIsNone(camera.analyze(frame(2**32), Path("."), [], .42))
            self.assertIsNone(SatelliteCamera("salon", 32).analyze(frame(1, minimum=32), Path("."), [], .42))


class WorkerTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.socket = AsyncMock()
        self.worker = Worker.__new__(Worker)
        self.worker.profile_templates = []
        self.worker.recognition_threshold = .42
        self.worker.satellite_camera = self.worker.satellite_job = None
        self.worker.vision = Mock()
        self.worker.camera = Mock()

    async def test_result_is_scoped_and_contains_no_image(self):
        people = [{"trackId": "piste", "profileId": "alice"}]
        with patch.object(SatelliteCamera, "analyze", return_value=people):
            await self.worker.command(self.socket, frame(1))
            await self.worker.satellite_job
        self.assertEqual(json.loads(self.socket.send.call_args.args[0]), {
            "type": "satellite_result", "sourceId": "salon", "sequence": 1,
            "accepted": True, "people": people,
        })
        await self.worker.command(self.socket, {"type": "satellite_stop", "sourceId": "autre"})
        self.assertIsNotNone(self.worker.satellite_camera)
        await self.worker.command(self.socket, {"type": "satellite_stop", "sourceId": "salon"})
        self.assertIsNone(self.worker.satellite_camera)
        self.assertEqual(self.worker.vision.mock_calls, [])
        self.assertEqual(self.worker.camera.mock_calls, [])

    async def test_busy_and_stop_discard_pending_frames(self):
        started = threading.Event()
        release = threading.Event()

        def slow(*args):
            started.set()
            release.wait(3)
            return [{"trackId": "piste", "profileId": "alice"}]

        with patch.object(SatelliteCamera, "analyze", side_effect=slow) as analyze:
            await self.worker.command(self.socket, frame(1))
            try:
                self.assertTrue(await asyncio.to_thread(started.wait, 2))
                await self.worker.command(self.socket, frame(2))
                await self.worker.command(self.socket, {"type": "satellite_stop", "sourceId": "salon"})
            finally:
                release.set()
            await self.worker.satellite_job
            analyze.assert_called_once()
            self.socket.send.assert_awaited_once()
            response = json.loads(self.socket.send.call_args.args[0])
            self.assertEqual(response["sequence"], 2)
            self.assertFalse(response["accepted"])
            self.assertEqual(response["people"], [])
