"""Download pinned, checksummed upstream models and their licenses.

LFM3-VL-2B ships two graph sets: q8/q4 for the CPU and fp16 for a GPU.
The default --device auto selects fp16 when ONNX Runtime exposes a supported
GPU provider, otherwise q4. --device cpu|gpu forces either variant.
The face/VAD models are downloaded unless --vision-only is used.
"""
import argparse
import errno
import hashlib
import json
import os
import sys
import time
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent.parent
GPU_PROVIDERS = {
    "CUDAExecutionProvider",
    "MIGraphXExecutionProvider",
    "ROCMExecutionProvider",
    "DmlExecutionProvider",
}


# Attentes entre deux reprises d’un téléchargement coupé, en secondes : environ une minute de
# coupure. Le compte repart de zéro dès que des octets arrivent de nouveau.
RETRY_DELAYS = (1, 3, 10, 20, 30)


def digest(path):
    """Hash in bounded chunks: the vision sidecars are hundreds of megabytes."""
    hasher = hashlib.sha256()
    with open(path, "rb") as source:
        while chunk := source.read(1024 * 1024):
            hasher.update(chunk)
    return hasher.hexdigest()


def transfer(url, partial, name, progress):
    """Reçoit le fichier, à la suite de ce qu’une tentative précédente a déjà gardé."""
    received = partial.stat().st_size if partial.exists() else 0
    source = Request(url, headers={"Range": "bytes=" + str(received) + "-"}) if received else url
    with urlopen(source, timeout=60) as response:
        if received and response.status != 206:
            # Le serveur renvoie le fichier entier : la suite serait collée au mauvais endroit.
            received = 0
        expected = int(response.headers.get("Content-Length", "0"))
        total = received + expected if expected else None
        last_report = 0
        with open(partial, "ab" if received else "wb") as target:
            while chunk := response.read(1024 * 1024):
                target.write(chunk)
                received += len(chunk)
                if progress and time.monotonic() - last_report >= 0.25:
                    progress("downloading", received, total)
                    last_report = time.monotonic()
    if total is not None and received != total:
        raise OSError("Téléchargement incomplet : " + name)
    if progress:
        progress("checking", received, total)


def hopeless(error):
    """Réessayer n’y changera rien : adresse refusée par le serveur, ou disque plein ou protégé."""
    if isinstance(error, HTTPError):
        return error.code < 500 and error.code not in (408, 429)
    return getattr(error, "errno", None) in (errno.ENOSPC, errno.EACCES, errno.EROFS)


def fetch(url, path, sha256=None, progress=None):
    """Télécharge à côté de la cible, puis vérifie avant de publier.

    Une coupure reprend là où elle s’est produite : le modèle de vision pèse deux gigaoctets, et
    une box qui redémarre ne doit pas tout faire recommencer.
    """
    partial = path.with_name(path.name + ".part")
    partial.unlink(missing_ok=True)
    failures = 0
    try:
        while True:
            before = partial.stat().st_size if partial.exists() else 0
            try:
                transfer(url, partial, path.name, progress)
                break
            except (OSError, HTTPException) as error:
                advanced = partial.exists() and partial.stat().st_size > before
                failures = 1 if advanced else failures + 1
                if hopeless(error) or failures > len(RETRY_DELAYS):
                    raise
                time.sleep(RETRY_DELAYS[failures - 1])
        if sha256 and digest(partial) != sha256:
            raise ValueError("Empreinte du modèle incorrecte : " + path.name)
        partial.replace(path)
    finally:
        partial.unlink(missing_ok=True)


def verify_file(path, entry, progress=None):
    if path.exists() and digest(path) == entry["sha256"]:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    fetch(entry["url"], path, entry["sha256"], progress)
    return True


def license_page(url):
    """Page lisible du modèle : sur Hugging Face, le dépôt plutôt que le fichier brut."""
    marker = "/resolve/"
    return url.split(marker, 1)[0] if "huggingface.co/" in url and marker in url else url


def missing_license(name, url, error):
    """La licence est un document joint : son absence ne bloque jamais un modèle vérifié."""
    print(
        "Avertissement : copie locale de la licence de " + name + " non téléchargée ("
        + str(error) + "). Le modèle est bien installé et vérifié. Licence à consulter sur "
        + license_page(url) + " et dans THIRD_PARTY_NOTICES.md.",
        file=sys.stderr,
    )


def save_license(path, name, url):
    if path.exists():
        return
    try:
        with urlopen(url, timeout=30) as response:
            path.write_bytes(response.read())
    except OSError as error:
        missing_license(name, url, error)


def verify_license(directory, url):
    save_license(directory / "LICENSE", directory.name, url)


def resolve_variant(device, available=None):
    """Return the graph variant for a persisted device preference."""
    if device == "cpu":
        return "cpu"
    if device == "gpu":
        return "gpu"
    if device != "auto":
        raise ValueError("Périphérique de vision inconnu : " + str(device))
    if os.getenv("CORNELIUS_VISION_PROVIDER") == "CPUExecutionProvider":
        return "cpu"
    if available is None:
        try:
            import onnxruntime as ort
            available = ort.get_available_providers()
        except (ImportError, OSError):
            available = []
    return "gpu" if GPU_PROVIDERS.intersection(available) else "cpu"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--device",
        choices=("auto", "gpu", "cpu"),
        default=os.getenv("CORNELIUS_VISION_DEVICE") or "auto",
        help="Variante à installer : auto choisit le GPU s’il est pris en charge.",
    )
    parser.add_argument(
        "--model",
        default="2b",
        choices=["2b"],
        help="Modèle de vision LFM3-VL-2B.",
    )
    selection = parser.add_mutually_exclusive_group()
    selection.add_argument("--vision-only", action="store_true", help="Installe uniquement LFM3-VL-2B.")
    selection.add_argument("--no-vision", action="store_true",
                           help="Installe les seuls modèles de base, sans vision (Raspberry Pi).")
    parser.add_argument("--voice", action="store_true",
                        help="Installe le seul modèle de reconnaissance de la voix (avec requirements-voice.txt).")
    parser.add_argument("--json", action="store_true", help="Progression JSON ligne par ligne pour l’administration.")
    args = parser.parse_args()
    selected_variant = resolve_variant(args.device)
    def emit(**event):
        if args.json:
            print(json.dumps(event, ensure_ascii=True), flush=True)
        elif event.get("file"):
            print(str(event["file"]) + " : " + str(event["state"]), flush=True)
    target = ROOT / "models"
    target.mkdir(exist_ok=True)
    manifest = json.loads((ROOT / "perception" / "models.json").read_text())
    if args.vision_only and not any(m.get("id") == args.model for m in manifest):
        parser.error("Modèle de vision absent du manifeste.")
    for model in manifest:
        # Le modèle de la voix ne vient qu'avec --voice (installé avec requirements-voice.txt) :
        # il ne se télécharge pas avec les modèles de base. Et --voice ne prend que lui.
        if model.get("voice"):
            if not args.voice:
                continue
            path = target / model["name"]
            if not path.exists() or digest(path) != model["sha256"]:
                fetch(model["url"], path, model["sha256"])
            save_license(target / (model["name"] + ".LICENSE"), model["name"], model["license"])
            if not args.json:
                print(model["name"] + " vérifié")
            continue
        if args.voice:
            continue
        if "files" in model or "gpuFiles" in model:
            if args.no_vision or model.get("id") != args.model:
                continue
            directory = target / model["name"]
            directory.mkdir(exist_ok=True)
            variant = "gpuFiles" if selected_variant == "gpu" else "files"
            entries = list(model.get("shared", [])) + list(model.get(variant, []))
            for index, entry in enumerate(entries):
                def progress(state, received=0, total=None):
                    emit(state=state, file=entry["name"], completed=index, files=len(entries),
                         received=received, total=total, variant=selected_variant)
                progress("checking")
                verify_file(directory / entry["name"], entry, progress)
                emit(state="checking", file=entry["name"], completed=index + 1,
                     files=len(entries), received=0, total=None, variant=selected_variant)
            verify_license(directory, model["license"])
            continue
        if args.vision_only:
            continue
        path = target / model["name"]
        if not path.exists() or digest(path) != model["sha256"]:
            fetch(model["url"], path, model["sha256"])
        save_license(target / (model["name"] + ".LICENSE"), model["name"], model["license"])
        if not args.json:
            print(model["name"] + " vérifié")

    emit(state="ready", file=None, received=0, total=None, variant=selected_variant)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, HTTPException) as error:
        print(str(error), file=sys.stderr, flush=True)
        raise SystemExit(1)
