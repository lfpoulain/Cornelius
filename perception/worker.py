import argparse
import asyncio
import json
import os
import sys
import time
from pathlib import Path
from urllib.parse import urlparse

import numpy as np
from websockets.asyncio.client import connect
from websockets.exceptions import ConnectionClosed, WebSocketException
from vision import DEFAULT_ENGAGEMENT, Vision
from vad import Vad
from wake import WakeDetector, WakeDiagnostic
from camera import Camera
from browser_camera import BrowserCamera
from satellite_camera import SatelliteCamera
from enrollment import Enrollment
from scene import MODEL_DIRECTORY, VISION_MODEL, SceneCaptioner, SceneWorker, env_int
from speaker import RequestConfirmation, SpeakerRecognizer, VoiceEnrollment, WakeHistory

ROOT = Path(__file__).resolve().parent.parent
VISION_DEVICES = {"auto", "gpu", "cpu"}
# Le message des profils porte les empreintes de tout le foyer (visages et voix) : 400 Ko à deux.
# Le lien reste sur la machine et exige la clé de perception.
MAX_MESSAGE = 16 * 1024 * 1024
# Mot d’appel en panne : délai entre deux nouveaux essais, en secondes.
WAKE_RETRY = 30
# Une caméra qui se ferme normalement rend la main bien avant, réouvertures comprises.
CAMERA_CLOSE_TIMEOUT = 45

def load_environment():
    path = ROOT / ".env"
    if not path.exists():
        return
    values = {}
    lines = iter(path.read_text(encoding="utf-8-sig").splitlines())
    for line in lines:
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        parts = key.split()
        if len(parts) == 2 and parts[0] == "export":
            parts = parts[1:]
        if len(parts) != 1:
            continue
        # Comme le serveur Node, ignorer les commentaires hors des guillemets.
        value = value.strip()
        if value.startswith(("'", '"', "`")):
            quote, value = value[0], value[1:]
            while quote not in value:
                following = next(lines, None)
                if following is None:
                    break
                value += "\n" + following
            value = value.partition(quote)[0]
            if quote == '"':
                value = value.replace("\\n", "\n")
        else:
            value = value.partition("#")[0].strip()
        values[parts[0]] = value
    # La dernière ligne l’emporte. L'environnement fourni par le système reste prioritaire.
    for key, value in values.items():
        os.environ.setdefault(key, value)

class VisionUnavailable(RuntimeError):
    """Le message de cette erreur est lisible tel quel dans l’administration."""


class Worker:
    # Reconnaissance du locuteur : lecture du texte en cours, confirmation sur la demande. Au
    # niveau de la classe, comme les deux objets ci-dessous créés au premier usage : un worker
    # construit sans __init__ (tests) les a aussi.
    voice_enrollment = None
    confirmation = None

    @property
    def speaker(self):
        if "_speaker" not in self.__dict__:
            self.__dict__["_speaker"] = SpeakerRecognizer(ROOT / "models")
        return self.__dict__["_speaker"]

    @property
    def wake_history(self):
        """Les 2 dernières secondes de chaque flux de veille."""
        if "_wake_history" not in self.__dict__:
            self.__dict__["_wake_history"] = WakeHistory()
        return self.__dict__["_wake_history"]

    def __init__(self, camera):
        self.vision = None
        self.vad = Vad(ROOT / "models" / "silero.onnx")
        self.wake = WakeDetector()
        # Flux de veille par emplacement : (identifiant du flux, état openWakeWord propre).
        self.wake_streams = {}
        self.server_camera_index = camera
        self.camera = Camera(camera, enabled=False)
        self.camera_enabled = False
        self.sequence = 0
        self.enrollment = None
        self.last_progress = None
        self.interaction = None
        self.last_vad_sent = 0
        self.last_speech = False
        self.profile_templates = []
        # Scores en direct pour l’administration, seulement tant qu’elle les demande.
        self.debug_until = 0
        # Diagnostic du mot d’appel, de même : armé par l’administration pour quelques secondes.
        self.wake_debug_until = 0
        self.wake_debug_sent = 0
        self.recognition_threshold = 0.42
        self.engagement = dict(DEFAULT_ENGAGEMENT)
        self.tracking_grace_ms = 8000
        self.identity_hold_ms = 8000
        self.detection_width = None
        self.vision_device = os.getenv("CORNELIUS_VISION_DEVICE") or "auto"
        if self.vision_device not in VISION_DEVICES:
            self.vision_device = "auto"
        self.captioner = SceneCaptioner(ROOT / "models" / MODEL_DIRECTORY, device=self.vision_device)
        self.scene = None
        self.vision_queue = None
        self.loop = None
        self.camera_lock = None
        self.camera_tasks = set()
        self.satellite_camera = None
        self.satellite_job = None
        # Dernière image du navigateur analysée : (repère de l’image, personnes, engagement, visages).
        self.analyzed = None
        self.repeated_frame = False
        # Pannes déjà journalisées (lieu, type d’erreur) : une ligne par cause.
        self.reported = set()

    def enable_camera(self, preferred=None, mode=None):
        try:
            status = self.camera.enable(preferred, mode)
        finally:
            # Même si la liste des caméras est illisible à cet instant : la lecture des images
            # la redemande, alors qu’une caméra restée éteinte ne serait jamais réessayée.
            self.camera_enabled = True
        if self.vision is None:
            # Gardé d’un allumage à l’autre (voir disable_camera) : YuNet et SFace ne sont lus
            # du disque qu’une fois. Tous les réglages s’appliquent à l’instance existante.
            try:
                vision = Vision(ROOT / "models", self.recognition_threshold)
            except Exception as error:
                raise VisionUnavailable(
                    "Reconnaissance des visages indisponible : modèles YuNet ou SFace absents ou "
                    "illisibles. Relancez l’installation des modèles."
                ) from error
            self.vision = vision
            self.configure_vision()
        return status

    def report(self, where, error):
        """Journalise une panne sans inonder le journal : une ligne par cause, jamais d’image."""
        reported = getattr(self, "reported", None)
        if reported is None:
            reported = self.reported = set()
        cause = error.__cause__ or error
        key = (where, type(cause).__name__)
        if key in reported or len(reported) >= 64:
            return
        reported.add(key)
        print(where + " en échec : " + type(cause).__name__ + " : " + str(cause)[:240],
              file=sys.stderr, flush=True)

    def reset_tracks(self):
        """Oublie les visages suivis, et l’analyse gardée pour une image répétée."""
        self.analyzed = None
        if getattr(self, "vision", None):
            self.vision.reset_tracks()

    def configure_vision(self):
        """Applique au module de vision chargé les profils et réglages reçus du serveur."""
        self.analyzed = None
        self.vision.set_profiles([
            (profile_id, np.asarray(templates, dtype=np.float32))
            for profile_id, templates in self.profile_templates
        ])
        self.vision.configure(self.recognition_threshold)
        self.vision.configure_engagement(self.engagement)
        self.vision.configure_tracking(self.tracking_grace_ms)
        self.vision.configure_identity_hold(self.identity_hold_ms)
        self.vision.configure_detection(self.detection_width)

    def start_enrollment(self, request):
        existing = None
        if request.get("mode") == "add":
            existing = next((templates for profile_id, templates in self.profile_templates
                             if profile_id == request.get("profileId")), None)
        return Enrollment(request, existing)

    def live_faces(self, embeddings):
        return [{
            "identity": sample.identity,
            "usable": sample.usable,
            "issue": sample.issue,
            "required": sample.required,
            "scores": [{"profileId": profile_id, "score": score} for score, profile_id in sample.scores],
        } for sample in embeddings]

    def disable_camera(self):
        self.camera_enabled = False
        self.enrollment = None
        self.last_progress = None
        # L’instance de vision reste chargée : en ouverture au mot d’appel, la caméra s’allume à
        # chaque conversation. Seules les pistes sont oubliées, comme avec une instance neuve.
        self.reset_tracks()
        return self.camera.disable()

    def frame(self):
        self.repeated_frame = False
        camera = self.camera
        key = None
        if isinstance(camera, BrowserCamera):
            # Le navigateur envoie moins de dix images par seconde et read() rend la dernière
            # tant qu’elle a moins de 2 s : le numéro dit si elle a déjà été analysée.
            with camera.lock:
                ok, frame, captured, boot = camera.read()
                key = (boot, camera.frame_number)
        else:
            ok, frame, captured, boot = camera.read()
        if not ok or self.vision is None:
            self.analyzed = None
            return captured, [], False, [], "unavailable", boot
        analyzed = getattr(self, "analyzed", None)
        if key is not None and analyzed is not None and analyzed[0] == key:
            # Même image : la réanalyser ajouterait un vote d’identité par tour de boucle, et la
            # règle des images concordantes serait atteinte avec deux images réelles.
            self.repeated_frame = True
            _, people, engaged, embeddings = analyzed
        else:
            people, engaged, embeddings = self.vision.analyze(
                frame, getattr(self, "enrollment", None) is not None
            )
            self.analyzed = (key, people, engaged, embeddings) if key is not None else None
        return captured, people, engaged, embeddings, "ok", boot

    def _queue_put(self, queue, event):
        if queue is not self.vision_queue:
            return
        try:
            queue.put_nowait(event)
        except asyncio.QueueFull:
            # Queue pleine : on lâche l'événement plutôt que de laisser l'exception
            # remonter dans la boucle (les demandes expirent côté serveur).
            pass

    def vision_emit(self, event):
        # Called from the inference thread; never touch the socket from there.
        queue, loop = self.vision_queue, self.loop
        if queue is None or loop is None:
            return
        try:
            loop.call_soon_threadsafe(self._queue_put, queue, event)
        except RuntimeError:
            # The event loop may close while a native inference is completing.
            pass

    def scene_worker(self):
        if self.scene is None:
            self.scene = SceneWorker(self.captioner, lambda: self.camera.frame(), self.vision_emit)
        return self.scene

    def set_vision_model(self, requested, device=None, reload=False):
        """Reload vision or switch device on the existing inference thread, without blocking audio."""
        if requested != VISION_MODEL:
            return
        device = self.vision_device if device is None else device
        if not isinstance(device, str) or device not in VISION_DEVICES:
            return
        if device == self.vision_device and not reload:
            return
        self.vision_device = device
        self.captioner = SceneCaptioner(ROOT / "models" / MODEL_DIRECTORY, device=device)
        if self.scene:
            self.scene.replace_captioner(self.captioner)

    async def vision_events(self, socket):
        while True:
            event = await self.vision_queue.get()
            await socket.send(json.dumps(event))

    async def observations(self, socket):
        # Target 10 Hz including capture, recognition and publication. Slow frames
        # never cause catch-up bursts; sleep(0) still yields to audio and commands.
        while True:
            if not getattr(self, "camera_enabled", True):
                await asyncio.sleep(0.1)
                continue
            started = time.monotonic()
            try:
                captured, people, engaged, embeddings, health, boot = await asyncio.to_thread(self.frame)
            except Exception as error:
                # Une analyse en échec ne doit pas fermer la connexion : elle porte aussi la
                # détection de parole et le mot d’appel. La présence devient indisponible.
                self.report("Analyse de l’image", error)
                self.reset_tracks()
                captured, people, engaged, embeddings, health = int(time.time() * 1000), [], False, [], "unavailable"
                boot = getattr(getattr(self, "camera", None), "boot", "")
            # Caméra perdue ou revenue d’elle-même : l’administration le voit.
            take = getattr(getattr(self, "camera", None), "take_status_change", None)
            changed = take() if take else None
            if changed:
                await socket.send(json.dumps(changed))
            self.sequence += 1
            await socket.send(json.dumps({"type": "observation", "observation": {
                "schemaVersion": 1, "producerBootId": boot, "sequence": self.sequence,
                "observedAt": captured, "health": health, "presence": bool(people),
                "engaged": engaged, "people": people,
            }}))
            debug_until = getattr(self, "debug_until", 0)
            if debug_until and self.sequence % 3 == 0 and time.monotonic() < debug_until:
                await socket.send(json.dumps({
                    "type": "recognition_live", "observedAt": captured,
                    "threshold": self.recognition_threshold, "faces": self.live_faces(embeddings),
                }))
            enrollment = self.enrollment
            # Une image répétée n’apporte aucune vue nouvelle à l’enregistrement d’un visage.
            if (enrollment and enrollment.request["expiresAt"] > captured
                    and not getattr(self, "repeated_frame", False)):
                templates = enrollment.add(embeddings, time.monotonic())
                if templates:
                    await socket.send(json.dumps({"type": "enrolled", "id": enrollment.request["id"], "templates": templates}))
                    self.enrollment = None
                else:
                    progress = enrollment.progress()
                    if progress != self.last_progress:
                        await socket.send(json.dumps({"type": "enrollment_progress", "id": enrollment.request["id"], **progress}))
                        self.last_progress = progress
            await asyncio.sleep(max(0.0, 0.1 - (time.monotonic() - started)))

    def camera_job(self, job):
        """Opération caméra en tâche de fond, dans l’ordre d’arrivée.

        Ouvrir une caméra prend une à plusieurs secondes (surtout sous Windows et en HD). Faite
        dans la boucle des commandes, elle bloquait le son du micro : plus de détection de
        parole, et le serveur coupait la conversation qui venait de s’ouvrir.
        """
        if getattr(self, "camera_lock", None) is None:
            self.camera_lock = asyncio.Lock()
        if getattr(self, "camera_tasks", None) is None:
            self.camera_tasks = set()
        lock = self.camera_lock

        async def run():
            async with lock:
                await job()

        task = asyncio.create_task(run())
        self.camera_tasks.add(task)
        task.add_done_callback(self.camera_tasks.discard)
        task.add_done_callback(lambda done: done.cancelled() or done.exception())
        return task

    async def commands(self, socket):
        async for message in socket:
            if isinstance(message, bytes):
                # Binary dispatch reserves 1024 bytes for VAD PCM and 2562 bytes
                # starting with 0x57 for wake PCM. Camera packets start with 0x43;
                # encodeBrowserCameraFrame inserts a JPEG comment to avoid both
                # reserved lengths. Future binary messages must preserve this rule.
                if (len(message) >= 9 and len(message) not in (1024, 2562)
                        and message[0] == 0x43 and message[5:7] == b"\xff\xd8"):
                    accepted = False
                    if isinstance(getattr(self, "camera", None), BrowserCamera) and self.camera_enabled:
                        had_frame = self.camera.selected_id is not None
                        accepted = await asyncio.to_thread(self.camera.receive, message[5:])
                        if accepted and not had_frame:
                            await socket.send(json.dumps(self.camera.status()))
                    await socket.send(json.dumps({"type": "camera_frame_ack",
                        "sequence": int.from_bytes(message[1:5], "big"), "accepted": accepted}))
                    continue
                if len(message) == 2562 and message[0] == 0x57:
                    entry = self.wake_streams.get(message[1])
                    if entry is None or entry[1] is None or self.wake.model is None:
                        continue
                    stream_id, stream = entry
                    self.arm_wake_diagnostic(stream)
                    self.wake_history.add(message[1], message[2:])
                    enrolling = self.voice_enrollment
                    if enrolling is not None:
                        await self.voice_enrollment_audio(socket, message[1], message[2:])
                    try:
                        score = await asyncio.to_thread(stream.process, message[2:])
                    except Exception as error:
                        self.wake_failed("Écoute du mot « Cornelius » interrompue, nouvel essai dans un instant ("
                                         + type(error).__name__ + ").")
                        await socket.send(json.dumps(self.wake.status()))
                        continue
                    if enrolling is not None:
                        # Pendant la lecture du texte, « Cornelius » n'ouvre pas de conversation :
                        # il devient une empreinte courte de la voix enregistrée.
                        if score is not None and self.voice_enrollment is enrolling:
                            enrolling.add_wake(self.wake_history.take(message[1]))
                            progress = enrolling.progress()
                            if progress:
                                await socket.send(json.dumps(progress))
                        continue
                    if score is not None:
                        detected = {"type": "wake_detected", "streamId": stream_id, "score": score}
                        if self.speaker.profiles:
                            try:
                                speaker = await asyncio.to_thread(
                                    self.speaker.identify, self.wake_history.take(message[1]), "wake")
                            except Exception as error:
                                self.report("Reconnaissance de la voix", error)
                                speaker = None
                            if speaker is not None:
                                detected["speaker"] = speaker
                        await socket.send(json.dumps(detected))
                    summary = self.wake_diagnostic_summary()
                    if summary:
                        await socket.send(json.dumps(summary))
                    continue
                if len(message) != 1024 or self.interaction is None:
                    continue
                speaking = self.vad.process(message)
                now = time.monotonic()
                if speaking != self.last_speech or now - self.last_vad_sent > 0.25:
                    await socket.send(json.dumps({"type": "vad", "interactionId": self.interaction, "speaking": speaking}))
                    self.last_speech, self.last_vad_sent = speaking, now
                confirmation = self.confirmation
                if confirmation is not None and confirmation.interaction == self.interaction:
                    samples = confirmation.add(message, speaking)
                    if samples is not None:
                        self.confirmation = None
                        try:
                            speaker = await asyncio.to_thread(self.speaker.identify, samples, "request")
                        except Exception as error:
                            self.report("Reconnaissance de la voix", error)
                            speaker = None
                        if speaker is not None:
                            await socket.send(json.dumps({"type": "voice_identified",
                                "interactionId": confirmation.interaction, "speaker": speaker}))
                continue
            # Une commande refusée (réglage invalide, champ absent) ne ferme pas la connexion :
            # elle porte aussi la détection de parole et le mot d’appel, et le serveur renverrait
            # la même commande à chaque reconnexion.
            kind = "?"
            try:
                event = json.loads(message)
                kind = str(event["type"])[:40]
                await self.command(socket, event)
            except ConnectionClosed:
                raise
            except Exception as error:
                self.report("Commande " + kind, error)

    def arm_wake_diagnostic(self, stream):
        """Mesures du flux tant que l’administration les lit ; jetées dès qu’elle s’arrête."""
        now = time.monotonic()
        if now < getattr(self, "wake_debug_until", 0):
            if stream.diagnostic is None:
                stream.diagnostic = WakeDiagnostic(stream.threshold, now)
        elif stream.diagnostic is not None:
            stream.diagnostic = None

    def wake_diagnostic_summary(self):
        """Résumé de chaque flux mesuré, au plus deux fois par seconde."""
        now = time.monotonic()
        if now >= getattr(self, "wake_debug_until", 0) or now - getattr(self, "wake_debug_sent", 0) < 0.5:
            return None
        self.wake_debug_sent = now
        streams = [
            {"streamId": stream_id, **stream.diagnostic.summary(now)}
            for stream_id, stream in self.wake_streams.values()
            if stream is not None and stream.diagnostic is not None
        ]
        return {"type": "wake_debug", "threshold": self.wake.threshold, "streams": streams}

    def wake_failed(self, detail):
        """Mot d’appel en panne : les flux restent inscrits, sans modèle, pour reprendre ensuite."""
        self.wake.fail(detail)
        self.wake_streams = {slot: (stream_id, None) for slot, (stream_id, _) in self.wake_streams.items()}

    async def restore_wake(self, socket):
        """Recharge le mot d’appel s’il manque, puis rend un modèle aux flux qui n’en ont pas."""
        if getattr(self, "wake_lock", None) is None:
            self.wake_lock = asyncio.Lock()
        async with self.wake_lock:
            if self.wake.model is None:
                detail = self.wake.detail
                ready = await asyncio.to_thread(self.wake.prepare)
                if ready or self.wake.detail != detail:
                    await socket.send(json.dumps(self.wake.status()))
                if not ready:
                    return
            try:
                for key, (stream_id, stream) in list(self.wake_streams.items()):
                    if stream is not None:
                        continue
                    fresh = await asyncio.to_thread(self.wake.stream)
                    if self.wake_streams.get(key) == (stream_id, None):
                        self.wake_streams[key] = (stream_id, fresh)
                    else:
                        # Flux terminé ou remplacé pendant le chargement.
                        await asyncio.to_thread(self.wake.release, fresh)
            except Exception as error:
                self.wake_failed("Modèle Cornelius illisible (" + type(error).__name__ + ").")
                await socket.send(json.dumps(self.wake.status()))

    async def watch_wake(self, socket):
        """Panne d’inférence ou modèle posé après coup : nouvel essai régulier.

        Le miroir n’envoie plus de son tant que le mot d’appel est annoncé en panne : attendre
        son prochain flux laisserait Cornelius sourd jusqu’au redémarrage.
        """
        while True:
            await asyncio.sleep(WAKE_RETRY)
            if self.wake.model is None:
                await self.restore_wake(socket)

    async def voice_enrollment_audio(self, socket, slot, pcm):
        enrollment = self.voice_enrollment
        await asyncio.to_thread(enrollment.add, slot, pcm)
        progress = enrollment.progress()
        if progress:
            await socket.send(json.dumps(progress))
        if not enrollment.complete():
            return
        self.voice_enrollment = None
        try:
            templates, reason = await asyncio.to_thread(enrollment.templates, self.speaker)
        except Exception as error:
            self.report("Enregistrement de la voix", error)
            templates, reason = None, "error"
        if templates:
            await socket.send(json.dumps({"type": "voice_enrolled", "id": enrollment.request["id"],
                                          "templates": templates}))
        else:
            await socket.send(json.dumps({"type": "voice_enrollment_failed",
                                          "id": enrollment.request["id"], "reason": reason}))

    async def release_wake_streams(self, streams):
        for _, stream in streams:
            # reset() refait une inférence d’amorçage : hors de la boucle des commandes.
            await asyncio.to_thread(self.wake.release, stream)

    async def satellite_frame(self, socket, event):
        source = event.get("sourceId")
        if not isinstance(source, str) or not 1 <= len(source) <= 64:
            return
        reply = {"type": "satellite_result", "sourceId": source, "sequence": event.get("sequence"),
                 "accepted": False, "people": []}
        # Ne jamais mettre une deuxième image en attente derrière la première.
        if self.satellite_job is not None and not self.satellite_job.done():
            await socket.send(json.dumps(reply))
            return
        camera = self.satellite_camera
        if camera is None or camera.source_id != source:
            camera = self.satellite_camera = SatelliteCamera(source, event.get("minFacePixels"))

        async def analyze():
            if self.satellite_camera is not camera:
                return
            try:
                people = await asyncio.to_thread(camera.analyze, event, ROOT / "models",
                                                self.profile_templates, self.recognition_threshold)
                if people is not None:
                    reply.update(accepted=True, people=people)
            except Exception:
                # Aucun contenu d’image ni détail du modèle dans les réponses et le journal.
                self.satellite_camera = None
                await socket.send(json.dumps(reply))
                return
            if self.satellite_camera is camera:
                await socket.send(json.dumps(reply))

        self.satellite_job = self.camera_job(analyze)

    async def command(self, socket, event):
        if event["type"] == "satellite_frame":
            await self.satellite_frame(socket, event)
        elif event["type"] == "satellite_stop":
            if self.satellite_camera and self.satellite_camera.source_id == event.get("sourceId"):
                self.satellite_camera = None
        elif event["type"] == "camera_source" and event.get("source") in ("server", "browser"):
            requested = event["source"] == "browser"
            if requested != isinstance(self.camera, BrowserCamera):
                for task in list(self.camera_tasks):
                    await task
                if self.scene:
                    self.scene.cancel("Source de la caméra modifiée.")
                await asyncio.to_thread(self.disable_camera)
                self.camera = BrowserCamera() if requested else Camera(self.server_camera_index, enabled=False)
            await socket.send(json.dumps({"type": "camera_source_status", "source": event["source"]}))
        elif event["type"] == "browser_camera_reset":
            if isinstance(getattr(self, "camera", None), BrowserCamera):
                await asyncio.to_thread(self.camera.reset)
                self.reset_tracks()
                await socket.send(json.dumps(self.camera.status()))
        elif event["type"] in ("camera_enabled", "camera_list", "camera_select", "camera_mode", "camera_preview"):
            if isinstance(getattr(self, "camera", None), BrowserCamera):
                await self.camera_command(socket, event)
            else:
                self.camera_job(lambda event=event: self.camera_command(socket, event))
        elif event["type"] == "engagement":
            self.engagement = event["settings"]
            if self.vision:
                self.vision.configure_engagement(self.engagement)
        elif event["type"] == "tracking":
            self.tracking_grace_ms = event["graceMs"]
            self.identity_hold_ms = event.get("identityHoldMs", 8000)
            if self.vision:
                self.vision.configure_tracking(self.tracking_grace_ms)
                self.vision.configure_identity_hold(self.identity_hold_ms)
        elif event["type"] == "recognition":
            self.satellite_camera = None
            self.recognition_threshold = event["threshold"]
            if self.vision:
                self.vision.configure(self.recognition_threshold)
        elif event["type"] == "profiles":
            self.satellite_camera = None
            self.profile_templates = [
                (p["profileId"], p["templates"]) for p in event["profiles"]
            ]
            self.recognition_threshold = event.get("recognitionThreshold", 0.42)
            self.tracking_grace_ms = event.get("trackingGraceMs", 8000)
            self.identity_hold_ms = event.get("identityHoldMs", 8000)
            self.engagement = event.get("engagement", dict(DEFAULT_ENGAGEMENT))
            self.detection_width = event.get("detectionWidth")
            self.speaker.set_profiles([(v["profileId"], v["templates"]) for v in event.get("voices", [])])
            self.speaker.configure(event.get("voiceThreshold"), event.get("voiceMargin"))
            if self.vision:
                self.configure_vision()
            request = event.get("enrollment")
            if request is None or self.enrollment is None or self.enrollment.request["id"] != request["id"]:
                self.enrollment = self.start_enrollment(request) if request else None
                self.last_progress = None
        elif event["type"] == "enroll":
            # Même si la caméra s’ouvre encore en tâche de fond : la demande serait perdue, et
            # l’administration attendrait 90 s pour rien. disable_camera() l’oublie.
            self.enrollment, self.last_progress = self.start_enrollment(event["enrollment"]), None
        elif event["type"] == "recognition_debug":
            self.debug_until = time.monotonic() + 5
        elif event["type"] == "wake_debug":
            self.wake_debug_until = time.monotonic() + 5
        elif event["type"] == "vision_cancel":
            if self.scene:
                self.scene.cancel("Analyse annulée par le serveur.")
        elif event["type"] == "vision":
            self.scene_worker().request(event["requestId"], event["trigger"], event.get("question"))
        elif event["type"] == "vision_warm":
            self.scene_worker().warm()
        elif event["type"] == "vision_model":
            requested = event.get("model")
            self.set_vision_model(
                requested,
                device=event.get("device"),
                reload=event.get("reload") is True,
            )
        elif event["type"] == "audio":
            self.interaction = event["interactionId"]
            self.vad.reset()
            self.confirmation = RequestConfirmation(self.interaction) if self.speaker.profiles else None
        elif event["type"] == "voice_enroll":
            ready = await asyncio.to_thread(self.speaker.ready)
            if not ready:
                await socket.send(json.dumps({"type": "voice_enrollment_failed",
                                              "id": event["enrollment"]["id"], "reason": "unavailable"}))
                return
            model = ROOT / "models" / "silero.onnx"
            self.voice_enrollment = VoiceEnrollment(event["enrollment"], lambda: Vad(model))
            await socket.send(json.dumps(self.voice_enrollment.progress()))
        elif event["type"] == "voice_cancel":
            self.voice_enrollment = None
        elif (event["type"] == "wake_start" and isinstance(event.get("streamId"), str)
              and isinstance(event.get("slot"), int) and 0 <= event["slot"] < 256):
            slot = event["slot"]
            previous = self.wake_streams.pop(slot, None)
            if previous:
                await self.release_wake_streams([previous])
            # Inscrit même sans modèle : le flux reprendra dès qu’un chargement réussira.
            self.wake_streams[slot] = (event["streamId"], None)
            await self.restore_wake(socket)
        elif event["type"] == "wake_end":
            ended = [entry for entry in self.wake_streams.values() if entry[0] == event.get("streamId")]
            for slot, entry in self.wake_streams.items():
                if entry[0] == event.get("streamId"):
                    self.wake_history.drop(slot)
            self.wake_streams = {slot: entry for slot, entry in self.wake_streams.items()
                                 if entry[0] != event.get("streamId")}
            await self.release_wake_streams(ended)

    async def camera_command(self, socket, event):
        """Commande caméra ; une panne est journalisée et dite à l’administration.

        Sans cela, l’erreur d’un allumage (modèle YuNet absent, par exemple) disparaissait avec
        sa tâche de fond en caméra serveur, et fermait la connexion en boucle en caméra navigateur.
        """
        try:
            await self.apply_camera_command(socket, event)
        except ConnectionClosed:
            raise
        except Exception as error:
            self.report("Commande " + str(event.get("type"))[:40], error)
            try:
                status = self.camera.status()
            except Exception:
                status = {"type": "camera_status", "selectedId": None, "devices": []}
            status["error"] = (str(error) if isinstance(error, VisionUnavailable)
                               else "La caméra ne répond pas. Rebranchez-la puis réessayez, sinon "
                                    "redémarrez Cornelius. (" + type(error).__name__ + ")")
            if "requestId" in event:
                status["requestId"] = event["requestId"]
            await socket.send(json.dumps(status))

    async def apply_camera_command(self, socket, event):
        if event["type"] == "camera_enabled":
            enabled = event.get("enabled") is True
            if enabled:
                status = await asyncio.to_thread(self.enable_camera, event.get("deviceId"), event.get("mode"))
            else:
                status = await asyncio.to_thread(self.disable_camera)
                if self.scene:
                    self.scene.cancel("Caméra désactivée.")
            await socket.send(json.dumps(status))
        elif event["type"] == "camera_list":
            if self.camera_enabled:
                await socket.send(json.dumps(await asyncio.to_thread(self.camera.refresh)))
        elif event["type"] == "camera_select":
            if not self.camera_enabled:
                return
            status = await asyncio.to_thread(self.camera.select, event["id"])
            self.reset_tracks()
            self.enrollment, self.last_progress = None, None
            status["requestId"] = event["requestId"]
            await socket.send(json.dumps(status))
        elif event["type"] == "camera_mode":
            status = await asyncio.to_thread(self.camera.set_mode, event.get("mode"))
            self.reset_tracks()
            if "requestId" in event:
                status["requestId"] = event["requestId"]
            if self.camera_enabled:
                await socket.send(json.dumps(status))
        elif event["type"] == "camera_preview":
            image = await asyncio.to_thread(self.camera.preview)
            if image is not None:
                await socket.send(event["requestId"].encode("ascii") + image)

    async def run(self, origin, token):
        url = urlparse(origin)
        if url.scheme != "http" or url.hostname not in ("localhost", "127.0.0.1"):
            raise ValueError("La perception exige un serveur HTTP sur la boucle locale.")
        failure = None
        while True:
            try:
                # The server decides whether to warm vision and open the camera on connection.
                headers = {"Authorization": "Bearer " + token,
                           "X-Cornelius-Vision-Auto": self.captioner.auto_variant()}
                if os.getenv("CORNELIUS_KEEP_ALIVE") == "1":
                    # Lancée par les scripts : le serveur la relance si ce processus disparaît.
                    headers["X-Cornelius-Pid"] = str(os.getpid())
                async with connect("ws://" + url.netloc + "/perception", origin=origin,
                                   additional_headers=headers,
                                   max_size=MAX_MESSAGE, max_queue=4, open_timeout=5,
                                   # Jamais par le proxy du système : le serveur est sur cette machine.
                                   proxy=None) as socket:
                    failure = None
                    self.enrollment, self.last_progress, self.interaction = None, None, None
                    self.voice_enrollment, self.confirmation = None, None
                    # Le serveur réinscrit ses flux de veille : leurs modèles retournent en réserve.
                    streams, self.wake_streams = list(self.wake_streams.values()), {}
                    await self.release_wake_streams(streams)
                    self.vad.reset()
                    self.loop = asyncio.get_running_loop()
                    self.vision_queue = asyncio.Queue(maxsize=16)
                    if self.scene:
                        self.scene.cancel("Perception reconnectée.")
                    await socket.send(json.dumps(self.wake.status()))
                    await socket.send(json.dumps(await asyncio.to_thread(self.speaker.status)))
                    tasks = [asyncio.create_task(self.observations(socket)),
                             asyncio.create_task(self.commands(socket)),
                             asyncio.create_task(self.vision_events(socket)),
                             asyncio.create_task(self.watch_wake(socket))]
                    try:
                        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                        for task in done:
                            task.result()
                    finally:
                        pending = [*tasks, *self.camera_tasks]
                        for task in pending:
                            task.cancel()
                        await asyncio.gather(*pending, return_exceptions=True)
                        self.camera_tasks.clear()
                        self.satellite_camera = None
                        self.satellite_job = None
                        self.camera_lock = None
                        self.wake_lock = None
                        if self.scene:
                            self.scene.cancel("Perception déconnectée.")
                        await self.close_camera()
                        self.vision_queue = None
                        self.loop = None
            except Exception as error:
                # Jamais d’image, d’empreinte, de clé ni de texte entendu dans le journal : le
                # détail n’est gardé que pour une panne du lien lui-même. Une ligne par cause.
                line = "Perception déconnectée : " + type(error).__name__
                if isinstance(error, (OSError, WebSocketException)):
                    line += " (" + str(error)[:200] + ")"
                if line != failure:
                    print(line, flush=True)
                failure = line
                await asyncio.sleep(2)

    async def close_camera(self):
        """Éteint la caméra à la déconnexion.

        Un pilote qui ne rend jamais la main garderait le verrou : le processus resterait vivant
        sans plus jamais se reconnecter, et rien ne le relancerait. Il s’arrête alors.
        """
        try:
            await asyncio.wait_for(asyncio.to_thread(self.disable_camera), CAMERA_CLOSE_TIMEOUT)
        except asyncio.TimeoutError:
            print("Caméra bloquée par son pilote : la perception s’arrête pour être relancée.",
                  file=sys.stderr, flush=True)
            os._exit(1)

def main():
    load_environment()
    parser = argparse.ArgumentParser()
    parser.add_argument("--camera", type=int, default=env_int("CORNELIUS_CAMERA_INDEX", 0))
    parser.add_argument("--device", choices=sorted(VISION_DEVICES),
                        default=os.getenv("CORNELIUS_VISION_DEVICE") or "auto",
                        help="Calcul de vision : auto, gpu ou cpu.")
    parser.add_argument("--check", action="store_true", help="Vérifie la caméra et les modèles sans serveur ni cloud.")
    parser.add_argument("--with-vision", action="store_true",
                        help="Charge LFM3-VL-2B pendant la vérification pour tester les graphes ONNX.")
    args = parser.parse_args()
    os.environ["CORNELIUS_VISION_DEVICE"] = args.device
    worker = Worker(args.camera)
    try:
        if args.check:
            worker.enable_camera()
            frames = [worker.frame() for _ in range(5)]
            vision_files = worker.captioner.files_present()
            vision_ready = bool(vision_files)
            if vision_files and args.with_vision:
                try:
                    worker.captioner.load()
                except Exception as error:
                    vision_ready = False
                    print("Modèle de vision illisible : " + str(error)[:240], flush=True)
            print(json.dumps({"camera": all(f[4] == "ok" for f in frames), "frames": len(frames),
                              "vadSilence": worker.vad.process(bytes(1024)),
                              "wakeWord": worker.wake.status(),
                              "visionModel": VISION_MODEL,
                              "visionDeviceSetting": worker.vision_device,
                              "visionFiles": vision_files,
                              "visionReady": vision_ready,
                              "visionDevice": worker.captioner.device_label()}))
            if any(f[4] != "ok" for f in frames):
                raise SystemExit(1)
            return
        token = os.getenv("CORNELIUS_PERCEPTION_TOKEN", "")
        if len(token) < 32:
            raise ValueError("Exécutez npm run setup pour préparer la clé de perception.")
        asyncio.run(worker.run("http://127.0.0.1:" + os.getenv("PORT", "3000"), token))
    finally:
        if worker.scene:
            worker.scene.stop()
        worker.disable_camera()

if __name__ == "__main__":
    main()
