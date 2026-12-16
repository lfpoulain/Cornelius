import sys
import io
import hashlib
import json
import tempfile
from unittest.mock import patch
import subprocess
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "perception"))
from download_models import resolve_variant, fetch, verify_file, verify_license


class ModelSelectorTests(unittest.TestCase):
    def test_cli_help_starts_without_loading_or_downloading_models(self):
        result = subprocess.run(
            [sys.executable, str(Path(__file__).resolve().parents[2] / "perception" / "download_models.py"), "--help"],
            capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("--model", result.stdout)

    def test_unknown_selector_fails_before_download(self):
        import download_models
        with patch("sys.argv", ["download_models.py", "--model", "unknown"]), \
                patch("download_models.fetch") as download, patch("sys.stderr", io.StringIO()):
            with self.assertRaises(SystemExit) as failure:
                download_models.main()
            self.assertEqual(failure.exception.code, 2)
            download.assert_not_called()

    def test_auto_prefers_a_supported_gpu_and_falls_back_to_cpu(self):
        self.assertEqual(resolve_variant("auto", ["CUDAExecutionProvider"]), "gpu")
        self.assertEqual(resolve_variant("auto", ["CPUExecutionProvider"]), "cpu")
        self.assertEqual(resolve_variant("cpu", ["CUDAExecutionProvider"]), "cpu")
        self.assertEqual(resolve_variant("gpu", ["CPUExecutionProvider"]), "gpu")

    def test_gpu_manifest_contains_every_decoder_sidecar(self):
        manifest = json.loads(
            (Path(__file__).resolve().parents[2] / "perception" / "models.json").read_text(
                encoding="utf-8"
            )
        )
        models = [entry for entry in manifest if "id" in entry]
        self.assertEqual([model["id"] for model in models], ["2b"])
        names = {entry["name"] for entry in models[0]["gpuFiles"]}
        self.assertIn("decoder_fp16.onnx_data", names)
        self.assertIn("decoder_fp16.onnx_data_1", names)
        self.assertIn("vision_encoder_fp16.onnx_data", names)


class DownloadIntegrityTests(unittest.TestCase):
    def response(self, data, size=None):
        response = io.BytesIO(data)
        response.headers = {"Content-Length": str(len(data) if size is None else size)}
        return response

    def test_corrupt_download_preserves_previous_model_and_removes_partial(self):
        with tempfile.TemporaryDirectory(prefix="cornelius-download-") as directory:
            target = Path(directory) / "weights.onnx"
            target.write_bytes(b"valid previous model")
            with patch("download_models.urlopen", return_value=self.response(b"corrupt")):
                with self.assertRaisesRegex(ValueError, "Empreinte"):
                    fetch("https://example.invalid/model", target, "0" * 64)
            self.assertEqual(target.read_bytes(), b"valid previous model")
            self.assertFalse(target.with_name(target.name + ".part").exists())

    def test_truncated_response_cannot_be_published(self):
        with tempfile.TemporaryDirectory(prefix="cornelius-download-") as directory:
            target = Path(directory) / "weights.onnx"
            with patch("download_models.urlopen", return_value=self.response(b"short", size=100)):
                with self.assertRaisesRegex(OSError, "incomplet"):
                    fetch("https://example.invalid/model", target)
            self.assertFalse(target.exists())
            self.assertFalse(target.with_name(target.name + ".part").exists())

    def test_verified_files_are_reused_without_network(self):
        with tempfile.TemporaryDirectory(prefix="cornelius-download-") as directory:
            target = Path(directory) / "weights.onnx"
            target.write_bytes(b"verified")
            entry = {"url": "https://example.invalid/model", "sha256": hashlib.sha256(b"verified").hexdigest()}
            with patch("download_models.urlopen") as network:
                self.assertFalse(verify_file(target, entry))
                network.assert_not_called()


class LicenseTests(unittest.TestCase):
    def test_missing_license_names_the_model_and_its_page_without_failing(self):
        url = "https://huggingface.co/LiquidAI/LFM3-VL-2B-ONNX/resolve/abc/LICENSE"
        with tempfile.TemporaryDirectory() as root:
            directory = Path(root) / "lfm3-vl-2b"
            directory.mkdir()
            stderr = io.StringIO()
            with patch("download_models.urlopen", side_effect=OSError("HTTP Error 404: Not Found")), \
                    patch("sys.stderr", stderr):
                verify_license(directory, url)
            self.assertFalse((directory / "LICENSE").exists())
        message = stderr.getvalue()
        self.assertIn("lfm3-vl-2b", message)
        self.assertIn("bien installé", message)
        self.assertIn("https://huggingface.co/LiquidAI/LFM3-VL-2B-ONNX ", message)


if __name__ == "__main__":
    unittest.main()


class VoiceModelTests(unittest.TestCase):
    """Le modèle de la voix se télécharge seulement avec --voice, pas avec les modèles de base."""

    def fetched_for(self, flags):
        import download_models as dm

        manifest = (Path(dm.__file__).resolve().parent / "models.json").read_text()
        got = []
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "perception").mkdir()
            (root / "perception" / "models.json").write_text(manifest)
            with patch.object(dm, "ROOT", root), \
                    patch("download_models.fetch", side_effect=lambda *a, **k: got.append(Path(a[1]).name)), \
                    patch("download_models.save_license"), \
                    patch("download_models.verify_license"), \
                    patch("download_models.verify_file", return_value=False), \
                    patch("sys.argv", ["download_models.py", *flags]):
                dm.main()
        return got

    def test_voice_model_only_with_the_voice_flag(self):
        base = self.fetched_for(["--no-vision"])
        voice = self.fetched_for(["--voice"])
        self.assertIn("campplus.onnx", voice)
        self.assertNotIn("campplus.onnx", base)
        # --voice ne prend que le modèle de la voix ; --no-vision prend les modèles de base.
        self.assertEqual(voice, ["campplus.onnx"])
        self.assertIn("sface.onnx", base)
        self.assertNotIn("sface.onnx", voice)
