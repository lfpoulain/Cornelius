"""Local face detection and matching. Frames stay on this machine."""
import threading
import time
import uuid
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
from recognition import HOLD, Identity, required_margin
from enrollment import FaceSample

# Une image ne sert à identifier quelqu’un que si le visage est assez grand, net, éclairé
# et presque de face : les images médiocres sont celles qui confondent deux proches.
MIN_FACE_PIXELS = 72
MAX_POSE = 0.35
MIN_SHARPNESS = 20
MIN_DETECTION = 0.9
DEFAULT_ENGAGEMENT = {"poseTolerance": 0.3, "minFaceRatio": 0.14}
# Personne devant la caméra : une image réduite suffit à voir arriver quelqu’un, et coûte quatre
# fois moins de calcul, jour et nuit. L’image entière reste cherchée une fois par seconde, pour
# les visages lointains.
IDLE_DETECTION_WIDTH = 640
IDLE_FULL_EVERY = 10


@dataclass
class Track:
    center: np.ndarray
    feature: np.ndarray
    identity: Identity
    last_seen: float


# Visage moyen en millimètres, dans les axes de la caméra (x à droite, y vers le bas, z vers le
# fond) : nez à l’origine, yeux et coins de la bouche en retrait. Ordre des repères de YuNet :
# œil à gauche de l’image, œil à droite, nez, coin gauche, coin droit de la bouche.
FACE_MODEL = np.array([
    (-32.0, -36.0, 27.0), (32.0, -36.0, 27.0), (0.0, 0.0, 0.0), (-24.0, 32.0, 20.0), (24.0, 32.0, 20.0),
], dtype=np.float64)


def head_pitch(face, width, height):
    """Inclinaison verticale de la tête en degrés (positive : menton levé), ou NaN.

    Un vrai angle, calculé par solvePnP sur les cinq repères : une caméra plongeante ou basse
    décale seulement la valeur de face, que l’enregistrement prend pour repère.
    """
    points = np.array([(face[4 + 2 * i], face[5 + 2 * i]) for i in range(5)], dtype=np.float64)
    # Yeux et coins de la bouche rangés de gauche à droite dans l’image : une image en miroir
    # (caméra du navigateur) donnerait sinon un visage impossible à faire tourner.
    points[0:2] = points[0:2][np.argsort(points[0:2, 0])]
    points[3:5] = points[3:5][np.argsort(points[3:5, 0])]
    focal = float(max(width, height))
    camera = np.array([[focal, 0, width / 2], [0, focal, height / 2], [0, 0, 1]], dtype=np.float64)
    try:
        ok, rotation, _ = cv2.solvePnP(FACE_MODEL, points, camera, None, flags=cv2.SOLVEPNP_EPNP)
    except cv2.error:
        return float("nan")
    if not ok:
        return float("nan")
    matrix, _ = cv2.Rodrigues(rotation)
    # Rotation autour de l’axe horizontal ; dans ces axes, un angle négatif lève le menton.
    return -float(np.degrees(np.arctan2(matrix[2, 1], matrix[2, 2])))


class HeadPose:
    """Angle de la tête par un réseau entraîné pour cela : les cinq repères de YuNet ne suffisent
    pas à mesurer le haut et le bas (mesures de -18° à +10° pour un même geste, 2026-11-27).

    Modèle MobileNetV2 de yakhyo/head-pose-estimation (code MIT ; poids entraînés sur 300W-LP,
    usage non commercial) : image du visage 224 × 224, sortie une matrice de rotation.
    """
    MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    # Sens mesuré sur le miroir : positif quand le menton se lève.
    SIGN = 1.0

    def __init__(self, path):
        import onnxruntime as ort
        options = ort.SessionOptions()
        options.inter_op_num_threads = options.intra_op_num_threads = 1
        self.session = ort.InferenceSession(str(path), sess_options=options, providers=["CPUExecutionProvider"])
        self.input = self.session.get_inputs()[0].name

    def pitch(self, frame, face):
        x, y, w, h = (float(value) for value in face[:4])
        # Cadre agrandi de 20 %, comme à l’entraînement du modèle.
        left, top = int(max(0, x - 0.2 * w)), int(max(0, y - 0.2 * h))
        right, bottom = int(min(frame.shape[1], x + w + 0.2 * w)), int(min(frame.shape[0], y + h + 0.2 * h))
        if right - left < 16 or bottom - top < 16:
            return float("nan")
        crop = cv2.cvtColor(frame[top:bottom, left:right], cv2.COLOR_BGR2RGB)
        crop = cv2.resize(crop, (224, 224)).astype(np.float32) / 255.0
        tensor = np.transpose((crop - self.MEAN) / self.STD, (2, 0, 1))[None].astype(np.float32)
        matrix = self.session.run(None, {self.input: tensor})[0][0]
        return self.SIGN * float(np.degrees(np.arctan2(matrix[2, 1], matrix[2, 2])))


def _seconds(value_ms, message):
    if isinstance(value_ms, bool) or not isinstance(value_ms, (int, float)) or not 0 <= value_ms <= 60000:
        raise ValueError(message)
    return value_ms / 1000


def profile_score(vectors, feature):
    """Similarité d’un visage avec un profil : moyenne des deux meilleures vues.

    Avec peu de vues (anciens enregistrements à trois vues), la meilleure seule compte.
    """
    similarities = np.asarray(vectors) @ feature
    if len(similarities) < 4:
        return float(np.max(similarities))
    return float(np.mean(np.sort(similarities)[-2:]))


def profile_similarity(first, second):
    """Ressemblance entre deux profils enregistrés (moyenne des trois vues les plus proches)."""
    matrix = np.asarray(first) @ np.asarray(second).T
    best = np.sort(matrix.flatten())[-3:]
    return float(np.mean(best))


def face_model(create, path, *options):
    """Modèle OpenCV lu sur le disque.

    Sous Windows, OpenCV n’ouvre pas un chemin accentué (« C:\\Users\\Jérôme\\… ») : le fichier
    passe alors par la mémoire.
    """
    if str(path).isascii():
        return create(str(path), "", *options)
    return create("onnx", np.fromfile(path, np.uint8), np.empty(0, np.uint8), *options)


class Vision:
    def __init__(self, models: Path, threshold=0.42, *, min_face_pixels=MIN_FACE_PIXELS):
        if min_face_pixels not in (48, MIN_FACE_PIXELS):
            raise ValueError("Taille de visage invalide.")
        self.min_face_pixels = min_face_pixels
        cv2.setNumThreads(1)
        self.detector = face_model(
            cv2.FaceDetectorYN.create, models / "yunet.onnx", (640, 480), 0.85, 0.3, 100)
        self.recognizer = face_model(cv2.FaceRecognizerSF.create, models / "sface.onnx")
        # Angle de la tête : modèle dédié s’il est installé, sinon calcul sur les cinq repères.
        try:
            self.head_pose = HeadPose(models / "headpose.onnx") if (models / "headpose.onnx").exists() else None
        except Exception:
            self.head_pose = None
        self.threshold = threshold
        self.pose_tolerance = DEFAULT_ENGAGEMENT["poseTolerance"]
        self.min_face_ratio = DEFAULT_ENGAGEMENT["minFaceRatio"]
        self.profiles = []
        self.margins = {}
        self.tracks = {}
        self.tracking_grace = 1.5
        self.identity_hold = HOLD
        # Petite machine : largeur de l’image où chercher les visages ; None : image entière.
        self.detection_width = None
        self.idle_frames = 0
        self.lock = threading.RLock()

    def configure(self, threshold):
        if not 0.20 <= threshold <= 0.65:
            raise ValueError("Seuil de reconnaissance invalide.")
        with self.lock:
            self.threshold = threshold

    def configure_engagement(self, settings):
        pose, size = settings["poseTolerance"], settings["minFaceRatio"]
        if not 0.1 <= pose <= 0.5 or not 0.05 <= size <= 0.3:
            raise ValueError("Réglages d’engagement invalides.")
        with self.lock:
            self.pose_tolerance, self.min_face_ratio = pose, size

    def configure_tracking(self, grace_ms):
        with self.lock:
            self.tracking_grace = _seconds(grace_ms, "Délai de suivi invalide.")

    def configure_identity_hold(self, hold_ms):
        """Durée d’une identité confirmée sans nouvelle preuve, tant que le visage reste suivi."""
        with self.lock:
            self.identity_hold = _seconds(hold_ms, "Délai de maintien de l’identité invalide.")

    def configure_detection(self, width):
        """Cherche les visages sur une image réduite à `width` pixels de large (None : entière)."""
        if width is not None and (isinstance(width, bool) or not isinstance(width, int)
                                  or not 160 <= width <= 1920):
            raise ValueError("Largeur de détection invalide.")
        with self.lock:
            self.detection_width = width

    def detect(self, frame):
        """Visages à suivre : sur l’image entière dès qu’il y en a un, sinon surtout sur la réduite."""
        if self.detection_width:
            return self._detect(frame, self.detection_width)
        if not self.tracks:
            self.idle_frames = (self.idle_frames + 1) % IDLE_FULL_EVERY
            return self._detect(frame, IDLE_DETECTION_WIDTH if self.idle_frames else None)
        faces = self._detect(frame)
        if faces is None and frame.shape[1] > IDLE_DETECTION_WIDTH:
            # Un visage tout près de la caméra peut n’être trouvé que sur l’image réduite.
            return self._detect(frame, IDLE_DETECTION_WIDTH)
        return faces

    def _detect(self, frame, limit=None):
        """Visages YuNet aux coordonnées de `frame`, cherchés au besoin sur une copie réduite."""
        height, width = frame.shape[:2]
        scale = 1.0
        if limit and width > limit:
            scale = limit / width
            frame = cv2.resize(frame, (limit, max(1, round(height * scale))),
                               interpolation=cv2.INTER_AREA)
        self.detector.setInputSize((frame.shape[1], frame.shape[0]))
        _, faces = self.detector.detect(frame)
        if faces is None or scale == 1.0:
            return faces
        # Cadre et cinq repères (colonnes 0 à 13) ramenés à l’image entière ; le score reste.
        faces = faces.copy()
        faces[:, :14] /= scale
        return faces

    def is_engaged(self, span, nose, center, face_ratio):
        return bool(span > 8 and abs(nose - center) / span <= self.pose_tolerance
                    and face_ratio >= self.min_face_ratio)

    def set_profiles(self, profiles):
        with self.lock:
            self.profiles = profiles
            # Deux profils qui se ressemblent exigent un écart de score plus net.
            self.margins = {}
            for index, (first_id, first) in enumerate(profiles):
                for second_id, second in profiles[index + 1:]:
                    margin = required_margin(profile_similarity(first, second))
                    self.margins[(first_id, second_id)] = margin
                    self.margins[(second_id, first_id)] = margin
            self.tracks = {}

    def margin_for(self, first, second):
        return self.margins.get((first, second), required_margin(0))

    def reset_tracks(self):
        with self.lock:
            self.tracks = {}

    def analyze(self, frame, enrolling=False):
        with self.lock:
            return self._analyze(frame, enrolling)

    def _quality(self, frame, face, pose):
        """Renvoie (problème pour l’enrôlement, image utilisable pour identifier)."""
        height, width = frame.shape[:2]
        x, y, w, h = (int(value) for value in face[:4])
        crop = frame[max(0, y):min(height, y+h), max(0, x):min(width, x+w)]
        inside = x >= 0 and y >= 0 and x + w <= width and y + h <= height
        if crop.size == 0:
            return "Rapprochez-vous légèrement de la caméra.", False
        gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
        brightness = float(gray.mean())
        sharpness = float(cv2.Laplacian(gray, cv2.CV_64F).var())
        usable = (
            min(w, h) >= getattr(self, "min_face_pixels", MIN_FACE_PIXELS)
            and inside
            and 35 <= brightness <= 225
            and sharpness >= MIN_SHARPNESS
            and abs(pose) <= MAX_POSE
            and float(face[14]) >= MIN_DETECTION
        )
        if min(w, h) < 100:
            return "Rapprochez-vous légèrement de la caméra.", usable
        if not inside:
            return "Gardez le visage entier dans le cadre.", usable
        if not 40 <= brightness <= 215:
            return "Éclairez le visage sans contre-jour.", usable
        if sharpness < 35:
            return "Restez immobile un instant pour une image nette.", usable
        return None, usable

    def _analyze(self, frame, enrolling=False):
        now = time.monotonic()
        width = frame.shape[1]
        people, embeddings, engaged = [], [], False
        # Retain matching information across short occlusions, never emit an unseen person.
        self.tracks = {key: track for key, track in self.tracks.items() if now - track.last_seen <= self.tracking_grace}
        faces = self.detect(frame)
        available = dict(self.tracks)
        for face in ([] if faces is None else faces[:8]):
            center = np.array([face[0] + face[2] / 2, face[1] + face[3] / 2])
            feature = self.recognizer.feature(self.recognizer.alignCrop(frame, face)).flatten()
            feature = feature / max(float(np.linalg.norm(feature)), 1e-9)
            matches = [(float(np.dot(feature, track.feature)), key) for key, track in available.items()
                       if np.linalg.norm(track.center - center) < face[2] * 1.2]
            best = max(matches, default=(-1, None))
            if best[0] >= 0.25:
                track_id = best[1]
                track = available.pop(track_id)
            else:
                track_id = str(uuid.uuid4())
                track = Track(center, feature, Identity(), now)
            left, right = sorted([float(face[4]), float(face[6])])
            span = right - left
            nose = float(face[8])
            pose = (nose - (left + right) / 2) / max(span, 1)
            # Inclinaison verticale en degrés, calculée seulement pendant un enregistrement (seul
            # à s’en servir) : inutile sur chaque image le reste du temps, et coûteuse sur une
            # petite machine. Sa valeur de face varie selon le visage et la hauteur de la caméra.
            if enrolling:
                head_pose = getattr(self, "head_pose", None)
                pitch = head_pose.pitch(frame, face) if head_pose else head_pitch(face, width, frame.shape[0])
            else:
                pitch = float("nan")
            issue, usable = self._quality(frame, face, pose)
            scores = [(profile_score(vectors, feature), profile_id) for profile_id, vectors in self.profiles]
            identity = track.identity.update(
                scores, now, self.threshold, usable, self.margin_for, self.identity_hold
            )
            track.feature = track.feature * 0.8 + feature * 0.2
            track.feature /= max(float(np.linalg.norm(track.feature)), 1e-9)
            track.center, track.last_seen = center, now
            self.tracks[track_id] = track
            people.append({"trackId": track_id, "profileId": identity})
            engaged = engaged or self.is_engaged(span, nose, (left + right) / 2, face[2] / width)
            ranked = sorted(scores, reverse=True)[:3]
            embeddings.append(FaceSample(
                feature, pose, issue, pitch=pitch, usable=usable, identity=identity,
                scores=[(round(score, 3), profile_id) for score, profile_id in ranked],
                required=(self.margin_for(ranked[0][1], ranked[1][1]) if len(ranked) > 1 else None),
            ))
        return people, bool(engaged), embeddings
