"""One capture shared by local recognition and the on-demand admin preview."""
import hashlib
import os
import threading
import time
import uuid

# Linux : une lecture sans image rend la main après 5 s au lieu de 10. OpenCV lit cette valeur
# à la première image, d’où sa place avant l’import.
os.environ.setdefault("OPENCV_VIDEOIO_V4L_SELECT_TIMEOUT", "5")

import cv2
from cv2_enumerate_cameras import enumerate_cameras


# Résolutions et cadences proposées dans l’administration ; 1280 x 720 à 30 i/s par défaut.
RESOLUTIONS = ((640, 480), (1280, 720), (1920, 1080))
FRAME_RATES = (15, 30)
DEFAULT_MODE = {"width": 1280, "height": 720, "fps": 30, "rotate180": False}


def valid_mode(mode):
    return (
        isinstance(mode, dict)
        and (mode.get("width"), mode.get("height")) in RESOLUTIONS
        and mode.get("fps") in FRAME_RATES
    )


def clean_mode(mode):
    """Mode validé, réduit aux clés connues ; rotate180 absent vaut une caméra à l’endroit."""
    return {"width": mode["width"], "height": mode["height"], "fps": mode["fps"],
            "rotate180": mode.get("rotate180") is True}


def port(info):
    """Prise USB de la caméra sous Linux, ou None : elle ne change pas avec le numéro /dev/videoN."""
    if os.name == "nt" or not info.path:
        return None
    device = "/sys/class/video4linux/" + os.path.basename(str(info.path)) + "/device"
    return os.path.realpath(device) if os.path.exists(device) else None


def same_capture(a, b):
    """Même résolution et cadence : seule l’orientation change, la caméra reste ouverte."""
    return all(a[key] == b[key] for key in ("width", "height", "fps"))


# Reprise : après une seconde de lectures ratées, puis toutes les 2, 4, 8… 15 s. Une caméra
# figée retient chaque lecture (1 s sous Windows, 5 s sous Linux) : deux suffisent alors.
RECOVER_AFTER_FAILURES = 10
RECOVER_AFTER_SECONDS = 1.0
RECOVER_FIRST_DELAY = 2
RECOVER_MAX_DELAY = 15
CAMERA_LOST = "Caméra déconnectée : nouvelle tentative en cours. Vérifiez son câble."
CAMERA_REFUSED = "Caméra inaccessible ou utilisée par une autre application."
CAMERA_BUSY = CAMERA_REFUSED + " Nouvelle tentative en cours."
CAMERA_MISSING = "Aucune caméra détectée : branchez-la, elle sera reprise toute seule."
# Ces messages disent déjà que la caméra sera rouverte : pas d’autre annonce à chaque tentative.
WAITING = (CAMERA_LOST, CAMERA_BUSY, CAMERA_MISSING)


class Camera:
    def __init__(self, index=0, enabled=True):
        self.backend = cv2.CAP_DSHOW if os.name == "nt" else cv2.CAP_V4L2
        self.lock = threading.RLock()
        self.devices = {}
        self.selected_id = None
        self.capture = None
        self.latest = None
        self.latest_at = 0
        self.latest_wall = 0
        self.boot = str(uuid.uuid4())
        self.error = None
        self.default_index = index
        self.mode = dict(DEFAULT_MODE)
        # Ce que la caméra a réellement accepté (elle peut arrondir ou refuser).
        self.actual = None
        # Reprise après une coupure (câble débranché, mise en veille) : lectures ratées de
        # suite, prochaine tentative de réouverture, et statut à renvoyer au serveur.
        self.failures = 0
        self.failing_since = 0
        self.attempts = 0
        self.retry_at = 0
        self.status_changed = False
        # Allumée par le serveur : tant qu’elle l’est, read() cherche à la rouvrir, même si elle
        # était occupée ou absente à l’allumage.
        self.wanted = False
        # Prise USB de la dernière caméra ouverte (Linux), pour la retrouver renumérotée.
        self.port = None
        if enabled:
            self.enable()

    def enable(self, preferred=None, mode=None):
        """Allume la caméra choisie dans l’administration (sinon celle de CORNELIUS_CAMERA_INDEX)."""
        if valid_mode(mode):
            self.mode = clean_mode(mode)
        with self.lock:
            self.wanted = True
            if self.capture is None:
                self.selected_id = preferred
        self.refresh()
        target = self._find(preferred) or self._default()
        if target:
            return self.select(target)
        self.error = CAMERA_MISSING
        return self.status()

    def _find(self, device_id):
        """La caméra voulue, ou la même revenue sous un autre numéro.

        Sous Linux, l’identifiant vient de /dev/videoN : une webcam réinitialisée pendant que
        l’ancien fichier est encore ouvert revient avec un autre numéro, sur la même prise.
        """
        if device_id in self.devices:
            return device_id
        if device_id is None or self.port is None:
            return None
        same = [key for key, info in self.devices.items() if port(info) == self.port]
        return min(same, key=lambda key: self.devices[key].index, default=None)

    def _default(self):
        return next((key for key, info in self.devices.items() if info.index == self.default_index), None)

    def disable(self):
        with self.lock:
            self.wanted = False
            if self.capture:
                self.capture.release()
            self.capture = None
            self.latest = None
            self.latest_at = 0
            self.latest_wall = 0
            self.selected_id = None
            self.error = None
            self.failures = self.attempts = self.retry_at = 0
            self.boot = str(uuid.uuid4())
            return self.status()

    def refresh(self):
        entries = enumerate_cameras(self.backend)
        with self.lock:
            self.devices = {
                hashlib.sha256(str(info.path or (str(info.backend) + ":" + str(info.index))).encode()).hexdigest(): info
                for info in entries
            }
        return self.status()

    def status(self):
        with self.lock:
            return {
                "type": "camera_status",
                "selectedId": self.selected_id,
                "devices": [{"id": key, "label": info.name[:120] or "Caméra " + str(info.index)}
                            for key, info in self.devices.items()],
                "error": self.error,
                "mode": dict(self.mode),
                "actual": dict(self.actual) if self.actual else None,
            }

    def _open(self, info):
        """Ouvre la caméra dans le mode choisi, sinon en 640 x 480.

        Une résolution que la caméra ou le bus USB ne fournit pas ne doit pas laisser le miroir
        sans caméra : l’administration affiche la résolution réellement obtenue.
        """
        for width, height in dict.fromkeys(((self.mode["width"], self.mode["height"]), RESOLUTIONS[0])):
            capture, frame = self._open_as(info, width, height)
            if capture is not None:
                self.port = port(info)
                return capture, frame
        return None, None

    def _open_as(self, info, wanted_width, wanted_height):
        capture = cv2.VideoCapture(info.index, info.backend)
        # MJPG d’abord : beaucoup de webcams USB ne donnent 720p ou 1080p à 30 i/s qu’ainsi.
        capture.set(cv2.CAP_PROP_FOURCC, cv2.VideoWriter_fourcc(*"MJPG"))
        capture.set(cv2.CAP_PROP_FRAME_WIDTH, wanted_width)
        capture.set(cv2.CAP_PROP_FRAME_HEIGHT, wanted_height)
        capture.set(cv2.CAP_PROP_FPS, self.mode["fps"])
        capture.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        ok, frame = capture.read()
        if not ok:
            capture.release()
            return None, None
        height, width = frame.shape[:2]
        fps = capture.get(cv2.CAP_PROP_FPS)
        self.actual = {"width": int(width), "height": int(height), "fps": round(fps) if fps and fps > 0 else None}
        return capture, self.oriented(frame)

    def oriented(self, frame):
        """Caméra montée tête en bas : l’image est remise à l’endroit avant toute analyse."""
        return cv2.rotate(frame, cv2.ROTATE_180) if frame is not None and self.mode["rotate180"] else frame

    def set_mode(self, mode):
        """Nouvelle résolution ou cadence : la caméra choisie est rouverte avec elle."""
        if not valid_mode(mode):
            return self.status()
        with self.lock:
            previous, self.mode = self.mode, clean_mode(mode)
            if same_capture(previous, self.mode):
                return self.status()
            device_id = self.selected_id
            if device_id is None:
                return self.status()
            if self.capture:
                self.capture.release()
            self.capture = None
            self.selected_id = None
            return self.select(device_id)

    def select(self, device_id):
        with self.lock:
            target = self.devices.get(device_id)
            if target is None:
                self.error = "Caméra débranchée. Actualisez la liste."
                return self.status()
            if self.selected_id == device_id and self.capture and self.capture.isOpened():
                self.error = None
                return self.status()
            previous = self.devices.get(self.selected_id) if self.selected_id != device_id else None
            if self.capture:
                self.capture.release()
            self.capture, frame = self._open(target)
            if self.capture is None:
                self.error = CAMERA_REFUSED
                if previous:
                    self.capture, frame = self._open(previous)
                if self.capture is None:
                    # Rien d’ouvert : la caméra demandée reste choisie et read() retentera.
                    self.selected_id = device_id
                    self.error = CAMERA_BUSY
            else:
                self.selected_id = device_id
                self.error = None
            self.latest = frame
            self.latest_at = time.monotonic() if frame is not None else 0
            self.latest_wall = int(time.time() * 1000) if frame is not None else 0
            self.boot = str(uuid.uuid4())
            return self.status()

    def read(self):
        with self.lock:
            started = time.monotonic()
            ok, frame = self.capture.read() if self.capture else (False, None)
            if ok:
                self.failures = self.attempts = self.retry_at = 0
            elif self.wanted:
                ok, frame = self._recover(started)
            frame = self.oriented(frame) if ok and frame is not None else frame
            captured = int(time.time() * 1000)
            self.latest = frame if ok else None
            self.latest_at = time.monotonic() if ok else 0
            self.latest_wall = captured if ok else 0
            return ok, frame, captured, self.boot

    def _recover(self, started):
        """Caméra allumée mais muette : la rouvrir, de plus en plus rarement ; le verrou est tenu.

        Sans cela, une webcam débranchée une seconde ou une mise en veille laissait la présence
        indisponible jusqu’au redémarrage de la perception, sans rien dire à l’administration.
        """
        self.failures += 1
        now = time.monotonic()
        if self.failures == 1:
            self.failing_since = started
        frozen = self.failures > 1 and now - self.failing_since >= RECOVER_AFTER_SECONDS
        if not (frozen or self.failures >= RECOVER_AFTER_FAILURES) or now < self.retry_at:
            return False, None
        self.retry_at = now + min(RECOVER_MAX_DELAY, RECOVER_FIRST_DELAY * 2 ** self.attempts)
        self.attempts += 1
        if self.capture:
            self.capture.release()
            self.capture = None
        try:
            # L’appareil rebranché peut avoir changé de numéro.
            self.refresh()
        except Exception:
            pass
        # Une caméra choisie puis débranchée ne cède pas sa place à une autre.
        target = self._default() if self.selected_id is None else self._find(self.selected_id)
        capture, frame = self._open(self.devices[target]) if target else (None, None)
        if capture is None:
            if self.error not in WAITING:
                self.error = CAMERA_LOST
                self.status_changed = True
            return False, None
        self.capture = capture
        self.selected_id = target
        self.failures = self.attempts = self.retry_at = 0
        self.error = None
        self.boot = str(uuid.uuid4())
        self.status_changed = True
        # _open rend une image déjà orientée : read() ne la retourne pas une seconde fois.
        return True, cv2.rotate(frame, cv2.ROTATE_180) if self.mode["rotate180"] else frame

    def take_status_change(self):
        """Statut à renvoyer au serveur si la caméra vient de se perdre ou de revenir, sinon None."""
        # Lu dans la boucle asyncio : le verrou est tenu pendant toute une réouverture, et
        # l’attendre ici arrêterait le son du micro et le mot d’appel avec elle.
        if not self.status_changed:
            return None
        with self.lock:
            if not self.status_changed:
                return None
            self.status_changed = False
            return self.status()

    def _fresh(self):
        """The latest frame, only while it is at most 2 s old; caller holds the lock."""
        if self.latest is None or time.monotonic() - self.latest_at > 2:
            return None
        return self.latest

    def frame(self):
        """Latest full-resolution frame for local vision, without keeping it in memory."""
        with self.lock:
            latest = self._fresh()
            return (latest.copy(), self.latest_wall) if latest is not None else (None, 0)

    def preview(self):
        with self.lock:
            latest = self._fresh()
            if latest is None:
                return None
            frame = latest.copy()
        height, width = frame.shape[:2]
        if width > 960:
            frame = cv2.resize(frame, (960, round(height * 960 / width)), interpolation=cv2.INTER_AREA)
        ok, data = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 70])
        return data.tobytes() if ok and len(data) <= 255_964 else None
