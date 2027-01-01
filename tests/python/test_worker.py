import asyncio
import json
import os
import sys
import tempfile
import unittest
from unittest.mock import AsyncMock, Mock, patch
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "perception"))
import download_models
from worker import Worker, load_environment


class EnvironmentTests(unittest.TestCase):
    def test_worker_reads_the_same_port_and_token_as_the_server(self):
        with tempfile.TemporaryDirectory() as root, patch("worker.ROOT", Path(root)), \
                patch.dict(os.environ, {"CORNELIUS_CAMERA_INDEX": "2"}, clear=True):
            (Path(root) / ".env").write_text(
                "\ufeffCORNELIUS_PERCEPTION_TOKEN = 'jeton#privé'  # miroir\r\n"
                "PORT=3000\r\n"
                "export PORT = \"3100\" # nouveau port\r\n"
                "CORNELIUS_VISION_THREADS=4 # nombre de coeurs\r\n"
                "CORNELIUS_CAMERA_INDEX=0\r\n"
                "OTHER=\"texte\nPORT=9999\nfin\"",
                encoding="utf-8",
            )
            load_environment()
            self.assertEqual(os.environ["PORT"], "3100")
            self.assertEqual(os.environ["CORNELIUS_PERCEPTION_TOKEN"], "jeton#privé")
            self.assertEqual(os.environ["CORNELIUS_VISION_THREADS"], "4")
            self.assertEqual(os.environ["CORNELIUS_CAMERA_INDEX"], "2")


class EventQueueTests(unittest.TestCase):
    def test_callback_queued_before_disconnect_does_not_reach_next_socket(self):
        worker = Worker.__new__(Worker)
        old, current = asyncio.Queue(), asyncio.Queue()
        worker.vision_queue = current
        worker._queue_put(old, {"type": "vision_status", "status": "ready"})
        self.assertTrue(old.empty())
        self.assertTrue(current.empty())
        worker._queue_put(current, {"type": "vision_status", "status": "ready"})
        self.assertEqual(current.qsize(), 1)
        worker.vision_queue = None
        worker._queue_put(current, {})
        self.assertEqual(current.qsize(), 1)


class InstalledModelTests(unittest.TestCase):
    def test_auto_device_is_sent_before_camera_start(self):
        worker = Worker.__new__(Worker)
        worker.captioner = Mock()
        worker.captioner.auto_variant.return_value = "cpu"
        with patch("worker.connect", side_effect=asyncio.CancelledError) as connect:
            with self.assertRaises(asyncio.CancelledError):
                asyncio.run(worker.run("http://localhost:3000", "test-token"))
        options = connect.call_args.kwargs
        headers = options["additional_headers"]
        self.assertEqual(headers["X-Cornelius-Vision-Auto"], "cpu")
        self.assertEqual(headers["Authorization"], "Bearer test-token")
        # Un foyer de quatre personnes, visages et voix enregistrés, tient dans un message ; et le
        # proxy du système ne reçoit jamais ce lien, interne à la machine.
        self.assertGreaterEqual(options["max_size"], 4 * 1024 * 1024)
        self.assertIsNone(options["proxy"])

    def test_empty_optional_settings_do_not_stop_the_perception(self):
        from scene import SceneCaptioner, env_int
        empty = {"CORNELIUS_CAMERA_INDEX": "", "CORNELIUS_VISION_DEVICE_ID": " ", "CORNELIUS_VISION_DEVICE": ""}
        with patch.dict(os.environ, empty):
            self.assertEqual(env_int("CORNELIUS_CAMERA_INDEX", 0), 0)
            captioner = SceneCaptioner(Path("models"))
            self.assertEqual((captioner.device, captioner.device_id), ("auto", 0))
            # Le script de téléchargement aussi : un refus laissait l’installation sans visages.
            with patch("sys.argv", ["download_models.py", "--no-vision"]), \
                    patch("download_models.resolve_variant", side_effect=KeyboardInterrupt) as variant, \
                    self.assertRaises(KeyboardInterrupt):
                download_models.main()
            variant.assert_called_once_with("auto")
        with patch.dict(os.environ, {"CORNELIUS_CAMERA_INDEX": "2"}):
            self.assertEqual(env_int("CORNELIUS_CAMERA_INDEX", 0), 2)

    def test_installation_reloads_the_same_model_on_the_existing_thread(self):
        worker = Worker.__new__(Worker)
        worker.vision_device = "auto"
        worker.scene = Mock()
        with patch("worker.SceneCaptioner") as captioner:
            worker.set_vision_model("2b")
            worker.set_vision_model("unknown", reload=True)
            captioner.assert_not_called()
            worker.set_vision_model("2b", reload=True)
            captioner.assert_called_once()
            self.assertEqual(captioner.call_args.args[0].name, "lfm3-vl-2b")
            self.assertEqual(captioner.call_args.kwargs["device"], "auto")
            worker.scene.replace_captioner.assert_called_once_with(captioner.return_value)

    def test_device_change_reloads_the_same_model(self):
        worker = Worker.__new__(Worker)
        worker.vision_device = "auto"
        worker.scene = Mock()
        with patch("worker.SceneCaptioner") as captioner:
            worker.set_vision_model("2b", device="cpu")
            self.assertEqual(worker.vision_device, "cpu")
            self.assertEqual(captioner.call_args.kwargs["device"], "cpu")
            worker.scene.replace_captioner.assert_called_once_with(captioner.return_value)


class ObservationCadenceTests(unittest.IsolatedAsyncioTestCase):
    async def test_processing_time_is_subtracted_without_catch_up_bursts(self):
        for elapsed, expected_wait in [(0.025, 0.075), (0.16, 0.0)]:
            with self.subTest(elapsed=elapsed):
                worker = Worker.__new__(Worker)
                worker.sequence = 0
                worker.enrollment = None
                worker.frame = Mock()
                frame = (1234, [], False, [], "ok", "camera")
                socket = Mock(send=AsyncMock())
                with patch("worker.asyncio.to_thread", new=AsyncMock(return_value=frame)), \
                     patch("worker.time.monotonic", side_effect=[10.0, 10.0 + elapsed]), \
                     patch("worker.asyncio.sleep", new=AsyncMock(side_effect=asyncio.CancelledError)) as sleep:
                    with self.assertRaises(asyncio.CancelledError):
                        await worker.observations(socket)
                self.assertAlmostEqual(sleep.call_args.args[0], expected_wait)
                socket.send.assert_awaited_once()
                self.assertEqual(worker.sequence, 1)


class VisionQuestionCommandTests(unittest.IsolatedAsyncioTestCase):
    async def test_tracking_duration_updates_before_and_after_camera_activation(self):
        worker = Worker.__new__(Worker)
        worker.vision = None
        class Socket:
            async def __aiter__(self):
                yield json.dumps({"type": "tracking", "graceMs": 15000})
        await worker.commands(Socket())
        self.assertEqual(worker.tracking_grace_ms, 15000)
        worker.vision = Mock()
        await worker.commands(Socket())
        worker.vision.configure_tracking.assert_called_once_with(15000)
        worker.vision.configure_identity_hold.assert_called_once_with(8000)
        class Settings:
            async def __aiter__(self):
                yield json.dumps({"type": "tracking", "graceMs": 9000, "identityHoldMs": 3000})
        await worker.commands(Settings())
        self.assertEqual(worker.identity_hold_ms, 3000)
        worker.vision.configure_identity_hold.assert_called_with(3000)

    async def test_command_passes_the_question_to_the_inference_worker(self):
        worker = Worker.__new__(Worker)
        scene = Mock()
        worker.scene_worker = Mock(return_value=scene)
        class Socket:
            async def __aiter__(self):
                yield json.dumps({"type": "vision", "requestId": "cup", "trigger": "tool", "question": "De quelle couleur est ma tasse ?"})
                yield json.dumps({"type": "vision", "requestId": "opening", "trigger": "scene"})
        await worker.commands(Socket())
        self.assertEqual(scene.request.call_args_list[0].args, ("cup", "tool", "De quelle couleur est ma tasse ?"))
        self.assertEqual(scene.request.call_args_list[1].args, ("opening", "scene", None))


class CameraCommandTests(unittest.IsolatedAsyncioTestCase):
    async def test_slow_camera_opening_never_blocks_speech_detection(self):
        import threading
        import time
        worker = Worker.__new__(Worker)
        worker.interaction = "conversation"
        worker.last_speech, worker.last_vad_sent = None, 0
        worker.vad = Mock()
        worker.vad.process.return_value = True
        worker.scene = None
        worker.camera_enabled = False
        opened = threading.Event()

        def slow_enable(preferred=None, mode=None):
            time.sleep(0.5)
            worker.camera_enabled = True
            opened.set()
            return {"type": "camera_status", "selectedId": "one", "devices": [], "error": None}

        worker.enable_camera = slow_enable
        sent = []
        speech_while_opening = []

        class Socket:
            async def send(self, value):
                sent.append(value)
                if isinstance(value, str) and '"vad"' in value:
                    speech_while_opening.append(not opened.is_set())

            async def __aiter__(self):
                yield json.dumps({"type": "camera_enabled", "enabled": True})
                for _ in range(3):
                    yield bytes(1024)
                    await asyncio.sleep(0.05)

        await worker.commands(Socket())
        # Le son est analysé pendant que la caméra s’ouvre encore.
        self.assertTrue(speech_while_opening and speech_while_opening[0])
        await asyncio.gather(*worker.camera_tasks)
        self.assertTrue(any('"camera_status"' in value for value in sent if isinstance(value, str)))
        self.assertTrue(worker.camera_enabled)

    async def test_a_face_asked_while_the_camera_opens_is_not_lost(self):
        import time
        worker = self.failing_worker()
        worker.enrollment = worker.last_progress = None
        worker.profile_templates = []

        def slow_enable(preferred=None, mode=None):
            time.sleep(0.2)
            worker.camera_enabled = True
            return {"type": "camera_status", "selectedId": "one", "devices": [], "error": None}

        worker.enable_camera = slow_enable
        enrollment = {"id": "e1", "profileId": "sacha", "expiresAt": 0, "mode": "replace"}

        class Socket:
            async def send(self, value):
                pass

            async def __aiter__(self):
                # Caméra éteinte en veille : l’administration l’allume et lance aussitôt l’étape.
                yield json.dumps({"type": "camera_enabled", "enabled": True})
                yield json.dumps({"type": "enroll", "enrollment": enrollment})

        await worker.commands(Socket())
        self.assertFalse(worker.camera_enabled)
        await asyncio.gather(*worker.camera_tasks)
        self.assertEqual(worker.enrollment.request["id"], "e1")
        worker.disable_camera()
        self.assertIsNone(worker.enrollment)

    def test_a_camera_list_in_error_is_read_again_later(self):
        worker = self.failing_worker()
        worker.camera.enable.side_effect = OSError("énumération")
        with self.assertRaises(OSError):
            worker.enable_camera()
        self.assertTrue(worker.camera_enabled)

    async def test_a_driver_that_never_answers_stops_the_process(self):
        import threading
        worker = self.failing_worker()
        released = threading.Event()
        worker.disable_camera = lambda: released.wait(5)
        try:
            with patch("worker.CAMERA_CLOSE_TIMEOUT", 0.05), patch("worker.print"), \
                    patch("worker.os._exit", side_effect=SystemExit) as stop:
                with self.assertRaises(SystemExit):
                    await worker.close_camera()
            stop.assert_called_once_with(1)
        finally:
            released.set()

    def failing_worker(self):
        worker = Worker.__new__(Worker)
        worker.vision = None
        worker.scene = None
        worker.camera_enabled = False
        worker.recognition_threshold = 0.42
        worker.camera = Mock()
        status = {"type": "camera_status", "selectedId": "one", "devices": [], "error": None}
        worker.camera.enable.return_value = dict(status)
        worker.camera.status.side_effect = lambda: dict(status)
        return worker

    async def test_missing_face_models_are_reported_instead_of_closing_the_connection(self):
        worker = self.failing_worker()
        socket = Mock(send=AsyncMock())
        with patch("worker.Vision", side_effect=OSError("yunet.onnx")), \
             patch("worker.print") as log:
            # Caméra du navigateur : la commande est attendue dans la boucle des commandes.
            await worker.camera_command(socket, {"type": "camera_enabled", "enabled": True})
            # Caméra du serveur : la même commande part en tâche de fond.
            await worker.camera_job(
                lambda: worker.camera_command(socket, {"type": "camera_enabled", "enabled": True}))
        sent = [json.loads(call.args[0]) for call in socket.send.await_args_list]
        self.assertEqual(len(sent), 2)
        for status in sent:
            self.assertEqual(status["type"], "camera_status")
            self.assertIn("Reconnaissance des visages indisponible", status["error"])
        # Une ligne par cause dans le journal, pas une par tentative.
        log.assert_called_once()
        self.assertIn("OSError", log.call_args.args[0])

    async def test_failed_camera_request_still_answers_with_its_request_id(self):
        worker = self.failing_worker()
        worker.camera_enabled = True
        worker.camera.select.side_effect = RuntimeError("pilote")
        socket = Mock(send=AsyncMock())
        with patch("worker.print"):
            await worker.camera_command(socket, {"type": "camera_select", "id": "two", "requestId": "r1"})
        status = json.loads(socket.send.await_args.args[0])
        self.assertEqual(status["requestId"], "r1")
        self.assertIn("RuntimeError", status["error"])

    def test_vision_models_stay_loaded_between_two_camera_activations(self):
        worker = self.failing_worker()
        worker.enrollment = worker.last_progress = None
        worker.profile_templates = []
        worker.engagement = {"poseTolerance": 0.3, "minFaceRatio": 0.14}
        worker.tracking_grace_ms = worker.identity_hold_ms = 8000
        worker.detection_width = None
        with patch("worker.Vision") as vision:
            worker.enable_camera()
            worker.disable_camera()
            worker.enable_camera()
            vision.assert_called_once()
            # Les pistes ne survivent pas à l’extinction, comme avec une instance neuve.
            vision.return_value.reset_tracks.assert_called_once()
        worker.camera.disable.assert_called_once()


class ResilienceTests(unittest.IsolatedAsyncioTestCase):
    async def test_rejected_command_does_not_stop_the_following_ones(self):
        worker = Worker.__new__(Worker)
        worker.vision = Mock()
        worker.vision.configure.side_effect = ValueError("Seuil de reconnaissance invalide.")

        class Socket:
            async def __aiter__(self):
                yield "pas du JSON"
                yield json.dumps({"type": "recognition", "threshold": 3})
                yield json.dumps({"type": "recognition", "threshold": 3})
                yield json.dumps({"type": "tracking", "graceMs": 15000})

        with patch("worker.print") as log:
            await worker.commands(Socket())
        self.assertEqual(worker.tracking_grace_ms, 15000)
        # Le JSON illisible, puis le réglage refusé une seule fois malgré sa répétition.
        self.assertEqual(log.call_count, 2)

    async def test_failed_analysis_publishes_an_unavailable_presence(self):
        worker = Worker.__new__(Worker)
        worker.sequence = 0
        worker.enrollment = None
        worker.vision = Mock()
        worker.camera = Mock(boot="camera")
        worker.camera.take_status_change.return_value = None
        worker.camera.read.side_effect = RuntimeError("image illisible")
        socket = Mock(send=AsyncMock())
        with patch("worker.print") as log, \
             patch("worker.asyncio.sleep", new=AsyncMock(side_effect=[None, asyncio.CancelledError])):
            with self.assertRaises(asyncio.CancelledError):
                await worker.observations(socket)
        observations = [json.loads(call.args[0])["observation"] for call in socket.send.await_args_list]
        self.assertEqual([item["health"] for item in observations], ["unavailable", "unavailable"])
        self.assertEqual(observations[0]["producerBootId"], "camera")
        self.assertFalse(observations[0]["presence"])
        log.assert_called_once()
        worker.vision.reset_tracks.assert_called()


class BrowserFrameTests(unittest.TestCase):
    def test_a_browser_image_is_analysed_once_however_often_it_is_read(self):
        import cv2
        import numpy as np
        from browser_camera import BrowserCamera
        worker = Worker.__new__(Worker)
        worker.camera = BrowserCamera()
        worker.camera.enable()
        people = [{"trackId": "a", "profileId": "p"}]
        worker.vision = Mock()
        worker.vision.analyze.return_value = (people, True, ["visage"])
        image = cv2.imencode(".jpg", np.zeros((48, 64, 3), dtype=np.uint8))[1].tobytes()
        self.assertTrue(worker.camera.receive(image))
        first = worker.frame()
        self.assertFalse(worker.repeated_frame)
        # La boucle à 10 Hz relit la même image : même observation, aucun vote de plus.
        self.assertEqual(worker.frame(), first)
        self.assertTrue(worker.repeated_frame)
        self.assertEqual(worker.frame()[1], people)
        self.assertEqual(worker.vision.analyze.call_count, 1)
        self.assertTrue(worker.camera.receive(image))
        worker.frame()
        self.assertFalse(worker.repeated_frame)
        self.assertEqual(worker.vision.analyze.call_count, 2)
        # Pistes remises à zéro : l’analyse gardée ne vaut plus, même sans image nouvelle.
        worker.reset_tracks()
        worker.frame()
        self.assertEqual(worker.vision.analyze.call_count, 3)

    def test_a_repeated_image_adds_no_view_to_an_enrollment(self):
        worker = Worker.__new__(Worker)
        worker.sequence = 0
        worker.repeated_frame = True
        worker.enrollment = Mock(request={"id": "e", "expiresAt": 9999})
        socket = Mock(send=AsyncMock())
        frame = (1234, [], False, ["visage"], "ok", "camera")

        async def run():
            with patch("worker.asyncio.to_thread", new=AsyncMock(return_value=frame)), \
                 patch("worker.asyncio.sleep", new=AsyncMock(side_effect=asyncio.CancelledError)):
                with self.assertRaises(asyncio.CancelledError):
                    await worker.observations(socket)

        asyncio.run(run())
        worker.enrollment.add.assert_not_called()
        worker.repeated_frame = False
        worker.enrollment.add.return_value = None
        worker.enrollment.progress.return_value = {"step": 0, "collected": 0, "total": 5, "message": ""}
        worker.last_progress = None
        asyncio.run(run())
        worker.enrollment.add.assert_called_once()


class WakeCommandTests(unittest.IsolatedAsyncioTestCase):
    def worker(self, wake):
        worker = Worker.__new__(Worker)
        worker.wake = wake
        worker.wake_streams = {}
        return worker

    async def test_wake_word_is_retried_at_the_next_stream_after_a_failure(self):
        from wake import WakeDetector

        class Model:
            def __init__(self):
                self.broken = False

            def predict(self, frame):
                if self.broken:
                    raise RuntimeError("inférence")
                return {"cornelius": 0.0}

            def reset(self):
                pass

        loaded = []
        detector = WakeDetector.__new__(WakeDetector)
        detector.threshold = 0.5
        detector.load = lambda: loaded.append(Model()) or loaded[-1]
        detector.path = detector.mel = detector.embedding = Path(__file__)
        self.assertTrue(detector.prepare())
        worker = self.worker(detector)
        sent = []
        pcm = bytes([0x57, 0]) + bytes(2560)
        satellite = bytes([0x57, 1]) + bytes(2560)

        class Socket:
            async def send(self, value):
                sent.append(json.loads(value))

            async def __aiter__(self):
                yield json.dumps({"type": "wake_start", "streamId": "miroir", "slot": 0})
                yield json.dumps({"type": "wake_start", "streamId": "salon", "slot": 1})
                yield pcm
                loaded[0].broken = True
                yield pcm
                # En panne : le son est ignoré sans nouvelle erreur.
                yield satellite
                yield json.dumps({"type": "wake_end", "streamId": "miroir"})
                yield json.dumps({"type": "wake_start", "streamId": "miroir-2", "slot": 0})
                yield pcm
                yield satellite

        await worker.commands(Socket())
        self.assertEqual([(event["type"], event["ready"]) for event in sent],
                         [("wake_status", False), ("wake_status", True)])
        # Le satellite, resté inscrit pendant la panne, a retrouvé un modèle à lui.
        self.assertEqual({slot: entry[0] for slot, entry in worker.wake_streams.items()},
                         {0: "miroir-2", 1: "salon"})
        models = [entry[1].model for entry in worker.wake_streams.values()]
        self.assertIsNot(models[0], models[1])
        self.assertNotIn(loaded[0], models)

    async def test_a_failed_wake_word_comes_back_without_a_new_stream(self):
        worker = self.worker(Mock(model=None, detail="panne"))
        worker.wake_streams = {0: ("miroir", None)}

        def prepare():
            worker.wake.model = object()
            return True

        worker.wake.prepare.side_effect = prepare
        worker.wake.status.return_value = {"type": "wake_status", "ready": True}
        socket = Mock(send=AsyncMock())
        with patch("worker.WAKE_RETRY", 0.01):
            watch = asyncio.create_task(worker.watch_wake(socket))
            for _ in range(200):
                await asyncio.sleep(0.01)
                if worker.wake_streams[0][1] is not None:
                    break
            watch.cancel()
        # Le miroir attend cette annonce pour reprendre l’envoi du son.
        self.assertEqual(json.loads(socket.send.await_args.args[0])["ready"], True)
        self.assertIsNotNone(worker.wake_streams[0][1])
        worker.wake.prepare.assert_called_once()

    async def test_a_stream_ended_while_the_model_loads_does_not_come_back(self):
        worker = self.worker(Mock(model=object(), detail=None))
        worker.wake_streams = {0: ("miroir", None)}

        def load():
            # Le miroir se ferme pendant la lecture du modèle sur le disque.
            worker.wake_streams = {}
            return "flux"

        worker.wake.stream.side_effect = load
        await worker.restore_wake(Mock(send=AsyncMock()))
        self.assertEqual(worker.wake_streams, {})
        worker.wake.release.assert_called_once_with("flux")

    async def test_wake_diagnostic_is_sent_only_while_the_admin_reads_it(self):
        from wake import WakeStream

        class Model:
            def predict(self, frame):
                return {"cornelius": 0.3}

        worker = self.worker(SimpleNamespace(model=object(), threshold=0.5))
        mirror = WakeStream(Model(), 0.5)
        worker.wake_streams = {0: ("miroir", mirror)}
        sent = []
        pcm = bytes([0x57, 0]) + bytes(2560)
        clock = [100.0]

        class Socket:
            async def send(self, value):
                sent.append(json.loads(value))

            async def __aiter__(self):
                yield pcm
                yield json.dumps({"type": "wake_debug"})
                yield pcm
                clock[0] = 100.6
                yield pcm
                clock[0] = 106.0
                yield pcm

        with patch("worker.time.monotonic", side_effect=lambda: clock[0]), \
                patch("wake.time.monotonic", side_effect=lambda: clock[0]):
            await worker.commands(Socket())
        summaries = [event for event in sent if event["type"] == "wake_debug"]
        self.assertEqual(len(summaries), 2)
        self.assertEqual(summaries[0]["threshold"], 0.5)
        self.assertEqual(summaries[0]["streams"][0]["streamId"], "miroir")
        self.assertEqual(summaries[0]["streams"][0]["bestScore"], 0.3)
        # Le diagnostic expire : les mesures sont jetées.
        self.assertIsNone(mirror.diagnostic)


if __name__ == "__main__":
    unittest.main()
