"""Install only openWakeWord's shared ONNX feature models, on explicit request."""
from pathlib import Path

# Même dossier et même environnement Python : téléchargement, reprise et empreinte partagés.
from download_models import verify_file

ROOT = Path(__file__).resolve().parent.parent
DESTINATION = ROOT / "models" / "openwakeword"
BASE = "https://github.com/dscripka/openWakeWord/releases/download/v0.5.1/"
FILES = {
    "melspectrogram.onnx": "ba2b0e0f8b7b875369a2c89cb13360ff53bac436f2895cced9f479fa65eb176f",
    "embedding_model.onnx": "70d164290c1d095d1d4ee149bc5e00543250a7316b59f31d056cff7bd3075c1f",
}


def main():
    for name, sha256 in FILES.items():
        installed = verify_file(DESTINATION / name, {"url": BASE + name, "sha256": sha256})
        print(name + (" : installé" if installed else " : déjà présent"))


if __name__ == "__main__":
    main()
