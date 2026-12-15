import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "perception"))
import numpy as np

from wake import WakeDetector, WakeDiagnostic, WakeStream, dbfs


class FakeModel:
    def __init__(self):
        self.score = 0.0

    def predict(self, frame):
        assert frame.shape == (1280,)
        return {"cornelius": self.score}


class WakeStreamTest(unittest.TestCase):
    def test_threshold_cooldown_and_frame_size(self):
        stream = WakeStream(FakeModel(), 0.5)
        with patch("wake.time.monotonic", side_effect=[10.0, 10.5, 11.0, 12.6]):
            stream.model.score = 0.49
            self.assertIsNone(stream.process(bytes(2560)))
            stream.model.score = 0.8
            self.assertEqual(stream.process(bytes(2560)), 0.8)
            self.assertIsNone(stream.process(bytes(2560)))
            self.assertEqual(stream.process(bytes(2560)), 0.8)
        self.assertIsNone(stream.process(bytes(1024)))

    def test_missing_dependencies_explain_the_wake_option_for_the_server(self):
        detector = WakeDetector.__new__(WakeDetector)
        detector.path = detector.embedding = Path(__file__)
        for platform, option in [("win32", "-Wake"), ("linux", "--wake")]:
            with patch("wake.sys.platform", platform):
                detector.mel = Path(__file__).with_suffix(".absent")
                self.assertFalse(detector.prepare())
                self.assertIn(option, detector.detail)
                detector.mel = Path(__file__)
                with patch.object(detector, "load", side_effect=ModuleNotFoundError):
                    self.assertFalse(detector.prepare())
                    self.assertIn(option, detector.detail)

    def test_each_stream_has_its_own_model_and_cooldown(self):
        detector = WakeDetector.__new__(WakeDetector)
        detector.threshold = 0.5
        detector.load = FakeModel
        mirror, satellite = detector.stream(), detector.stream()
        self.assertIsNot(mirror.model, satellite.model)
        mirror.model.score = satellite.model.score = 0.9
        with patch("wake.time.monotonic", side_effect=[10.0, 10.1]):
            self.assertEqual(mirror.process(bytes(2560)), 0.9)
            self.assertEqual(satellite.process(bytes(2560)), 0.9)

    def test_a_finished_stream_lends_its_reset_model_to_the_next_one(self):
        class Model(FakeModel):
            resets = 0

            def reset(self):
                self.resets += 1

        loads = []
        detector = WakeDetector.__new__(WakeDetector)
        detector.threshold = 0.5
        detector.load = lambda: loads.append(Model()) or loads[-1]
        detector.path = detector.mel = detector.embedding = Path(__file__)
        self.assertTrue(detector.prepare())
        # Le modèle chargé au démarrage sert au premier flux : il n’est pas qu’un témoin.
        mirror = detector.stream()
        self.assertIs(mirror.model, detector.model)
        satellite = detector.stream()
        self.assertIsNot(mirror.model, satellite.model)
        self.assertEqual(len(loads), 2)
        # Retour en veille : le modèle rendu ressert, tampons audio remis à zéro, sans relecture.
        detector.release(mirror)
        again = detector.stream()
        self.assertIs(again.model, mirror.model)
        self.assertIsNot(again, mirror)
        self.assertEqual(again.model.resets, 1)
        self.assertEqual(len(loads), 2)
        # Un modèle en service n’est jamais prêté à un second flux.
        self.assertIsNot(detector.stream().model, again.model)
        self.assertEqual(len(loads), 3)
        # Après une panne, la réserve est jetée ; prepare() recharge.
        detector.fail("Inférence du mot d’appel indisponible (RuntimeError).")
        self.assertFalse(detector.status()["ready"])
        detector.release(again)
        self.assertTrue(detector.prepare())
        self.assertTrue(detector.status()["ready"])
        self.assertIsNone(detector.status()["detail"])


class WakeDiagnosticTest(unittest.TestCase):
    def test_nothing_is_measured_until_the_admin_asks(self):
        stream = WakeStream(FakeModel(), 0.5)
        stream.process(bytes(2560))
        self.assertIsNone(stream.diagnostic)

    def test_window_level_best_score_and_frame_rate(self):
        stream = WakeStream(FakeModel(), 0.5)
        stream.diagnostic = WakeDiagnostic(0.5, 0.0)
        loud = np.full(1280, 3277, dtype="<i2").tobytes()
        times = [0.08 * index for index in range(1, 63)] + [20.0]
        with patch("wake.time.monotonic", side_effect=times):
            for index in range(62):
                stream.model.score = 0.2 if index != 30 else 0.3
                stream.process(loud if index % 2 else bytes(2560))
            summary = stream.diagnostic.summary(5.0)
            self.assertEqual(summary["framesPerSecond"], 12.4)
            self.assertEqual(summary["bestScore"], 0.3)
            # Une trame sur deux à -20 dBFS : moyenne quadratique à -23 dBFS, pic à -20.
            self.assertEqual(summary["peakDbfs"], -20.0)
            self.assertAlmostEqual(summary["rmsDbfs"], -23.0, delta=0.1)
            # Au-delà de la fenêtre, tout est oublié.
            stream.process(bytes(2560))
        summary = stream.diagnostic.summary(20.0)
        self.assertEqual(summary["framesPerSecond"], 0.2)
        self.assertEqual(summary["rmsDbfs"], -96.0)
        self.assertEqual(dbfs(0), -96.0)

    def test_near_misses_are_episodes_below_the_threshold(self):
        diagnostic = WakeDiagnostic(0.5, 0.0)
        # Un quasi-réveil (0,31 puis 0,42), un vrai réveil, puis un quasi-réveil encore ouvert.
        for index, score in enumerate([0.1, 0.31, 0.42, 0.2, 0.3, 0.7, 0.4, 0.1, 0.35]):
            diagnostic.add(index * 0.08, score, 100.0)
        summary = diagnostic.summary(1.0)
        self.assertEqual(summary["nearMisses"], [0.42])
        self.assertEqual(summary["bestScore"], 0.7)
        # Rendus une seule fois ; l’épisode ouvert compte à sa fin.
        diagnostic.add(1.0, 0.0, 100.0)
        self.assertEqual(diagnostic.summary(1.1)["nearMisses"], [0.35])
        self.assertEqual(diagnostic.summary(1.2)["nearMisses"], [])


if __name__ == "__main__":
    unittest.main()
