"""Local openWakeWord inference for the Cornelius wake-word model (models/cornelius.onnx)."""
import math
import os
import sys
import time
from collections import deque
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
FEATURES = ROOT / "models" / "openwakeword"


# Modèles gardés en réserve entre deux flux : le miroir et quelques satellites.
MAX_IDLE = 4
# Fenêtre du diagnostic de l’administration, en secondes.
DIAGNOSTIC_WINDOW = 5.0
# Son brut gardé par flux, en échantillons : bien plus que ce qu’une trame relit.
RAW_SAMPLES = 4000
# Sous ce niveau, une trame est tenue pour du silence numérique.
SILENCE_DBFS = -96.0


def wake_installation_help():
    command = (r"powershell -ExecutionPolicy Bypass -File scripts\install-windows.ps1 -Wake"
               if sys.platform == "win32" else "scripts/install-linux.sh --wake")
    return ("L’écoute de « Cornelius » n’est pas installée. Dans le dossier Cornelius, lancez "
            + command + " puis redémarrez Cornelius. Aucune empreinte vocale nécessaire.")


class WakeDetector:
    # Réserve vide tant que prepare() n’a rien chargé (et pour un détecteur bâti sans __init__).
    idle = ()

    def __init__(self):
        configured = os.getenv("CORNELIUS_WAKE_MODEL", "models/cornelius.onnx")
        self.path = Path(configured)
        if not self.path.is_absolute():
            self.path = ROOT / self.path
        try:
            self.threshold = float(os.getenv("CORNELIUS_WAKE_THRESHOLD", "0.5"))
        except ValueError:
            self.threshold = 0.5
        if not 0 < self.threshold < 1:
            self.threshold = 0.5
        self.mel = FEATURES / "melspectrogram.onnx"
        self.embedding = FEATURES / "embedding_model.onnx"
        self.prepare()

    def prepare(self):
        """Charge le modèle (au démarrage, puis après une panne) ; rend True s’il est prêt.

        Le modèle chargé ici n’est pas qu’un témoin : il attend dans la réserve et sert au
        premier flux de veille.
        """
        self.model = None
        self.detail = None
        self.idle = []
        if not self.path.is_file():
            self.detail = ("Modèle du mot d’appel absent (" + self.path.name + "). "
                           "Mettez à jour ou réinstallez Cornelius, puis redémarrez-le.")
            return False
        if not self.mel.is_file() or not self.embedding.is_file():
            self.detail = wake_installation_help()
            return False
        try:
            self.model = self.load()
        except ImportError:
            self.detail = wake_installation_help()
            return False
        except Exception as error:
            self.detail = "Modèle Cornelius illisible (" + type(error).__name__ + ")."
            return False
        self.idle = [self.model]
        return True

    def fail(self, detail):
        """Panne de chargement ou d’inférence : la réserve est jetée, prepare() retentera."""
        self.model = None
        self.idle = []
        self.detail = detail

    def load(self):
        from openwakeword.model import Model
        model = Model(
            wakeword_models=[str(self.path)],
            inference_framework="onnx",
            melspec_model_path=str(self.mel),
            embedding_model_path=str(self.embedding),
        )
        # openWakeWord 0.6.0 garde 10 s de son et les recopie en entier à chaque trame de 80 ms,
        # pour n’en relire que les 1 760 derniers échantillons : la moitié du calcul.
        model.preprocessor.raw_data_buffer = deque(maxlen=RAW_SAMPLES)
        return model

    def status(self):
        return {"type": "wake_status", "ready": self.model is not None, "detail": self.detail,
                "threshold": getattr(self, "threshold", None)}

    def stream(self):
        """A listening stream (the mirror or a satellite) with its own audio features."""
        # Un modèle par flux, jamais partagé ; mais un modèle rendu par release() resservira :
        # sans cela, chaque retour en veille relisait trois graphes ONNX du disque.
        model = self.idle.pop() if self.idle else self.load()
        return WakeStream(model, self.threshold)

    def release(self, stream):
        """Rend à la réserve le modèle d’un flux terminé, tampons audio remis à zéro."""
        if stream is None or len(self.idle) >= MAX_IDLE:
            return
        try:
            stream.model.reset()
        except Exception:
            # Modèle douteux : on l’abandonne, le prochain flux en chargera un neuf.
            return
        self.idle = [*self.idle, stream.model]


def dbfs(rms):
    """Niveau d’une trame 16 bits, en décibels sous la pleine échelle."""
    if rms <= 0:
        return SILENCE_DBFS
    return max(SILENCE_DBFS, 20 * math.log10(rms / 32768))


class WakeDiagnostic:
    """Chiffres d’un flux sur quelques secondes, pour l’administration qui les lit.

    Aucun son n’est gardé : seulement l’heure, le score et le niveau de chaque trame, oubliés
    au-delà de la fenêtre et jetés dès que l’administration ne les demande plus.
    """

    def __init__(self, threshold, now):
        self.threshold = threshold
        self.started = now
        self.frames = deque()
        # Quasi-réveil en cours : meilleur score de l’épisode, et seuil atteint ou non.
        self.near = None
        self.crossed = False
        self.near_misses = []

    def add(self, now, score, rms):
        self.frames.append((now, score, rms))
        self.forget(now)
        if score >= self.threshold / 2:
            self.near = score if self.near is None else max(self.near, score)
            self.crossed = self.crossed or score >= self.threshold
        elif self.near is not None:
            # Fin de l’épisode : un vrai réveil n’est pas un quasi-réveil.
            if not self.crossed and len(self.near_misses) < 20:
                self.near_misses.append(round(self.near, 4))
            self.near, self.crossed = None, False

    def forget(self, now):
        while self.frames and now - self.frames[0][0] > DIAGNOSTIC_WINDOW:
            self.frames.popleft()

    def summary(self, now):
        """Résumé de la fenêtre ; les quasi-réveils terminés ne sont rendus qu’une fois."""
        self.forget(now)
        span = min(DIAGNOSTIC_WINDOW, max(1.0, now - self.started))
        levels = [rms for _, _, rms in self.frames]
        near_misses, self.near_misses = self.near_misses, []
        return {
            "framesPerSecond": round(len(self.frames) / span, 2),
            "rmsDbfs": round(dbfs(math.sqrt(sum(rms * rms for rms in levels) / len(levels))), 1)
                if levels else None,
            "peakDbfs": round(dbfs(max(levels)), 1) if levels else None,
            "bestScore": round(max(score for _, score, _ in self.frames), 4) if self.frames else None,
            "nearMisses": near_misses,
        }


class WakeStream:
    # Diagnostic armé par l’administration, sinon rien n’est mesuré.
    diagnostic = None

    def __init__(self, model, threshold):
        self.model = model
        self.threshold = threshold
        self.last_detection = 0.0

    def process(self, pcm):
        if len(pcm) != 2560:
            return None
        samples = np.frombuffer(pcm, dtype="<i2")
        scores = self.model.predict(samples)
        score = float(next(iter(scores.values())))
        now = time.monotonic()
        diagnostic = self.diagnostic
        if diagnostic is not None:
            rms = float(np.sqrt(np.mean(np.square(samples, dtype=np.float64))))
            diagnostic.add(now, score, rms)
        if score >= self.threshold and now - self.last_detection >= 2.0:
            self.last_detection = now
            return score
        return None
