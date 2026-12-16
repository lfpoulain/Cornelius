import { useLayoutEffect, useRef, useState } from 'react';
import { Mic, ScanFace, X } from 'lucide-react';
import type { DevicesStatus, MirrorState, Profile } from '../../../shared/types';
import { api, errorMessage } from '../../api';
import { Button } from '../ui/button';
import { FaceEnrollment } from './FaceEnrollment';
import { VoiceEnrollment } from './VoiceEnrollment';
import type { RunAction } from './types';

export type EnrollmentTarget = { id: string; kind: 'face' | 'voice' };

export function EnrollmentDialog({
  kind,
  profile,
  state,
  status,
  run,
  onClose,
}: {
  kind: EnrollmentTarget['kind'];
  profile: Profile;
  state: MirrorState;
  status: DevicesStatus | null;
  run: RunAction;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const face = kind === 'face';
  const Icon = face ? ScanFace : Mic;
  const recording = face
    ? status?.perception.enrollingProfileId === profile.id
    : status?.perception.voice?.enrollment?.profileId === profile.id;

  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useLayoutEffect(() => {
    const body = ref.current?.querySelector('.profile-dialog-body');
    if (body) body.scrollTop = 0;
  }, [recording, error]);

  // Les retours de l’administration sont derrière la fenêtre modale. Le guide affiche
  // la progression et le résultat du serveur, et les erreurs doivent rester lisibles ici.
  const perform: RunAction = async (label, action, options) => {
    if (pending) return false;
    setPending(true);
    setError(null);
    try {
      return await run('', action, {
        ...options,
        key: options?.key ?? label,
        onError: (failure) => setError(errorMessage(failure)),
      });
    } finally {
      setPending(false);
    }
  };
  async function close() {
    if (pending) return;
    if (
      recording &&
      !(await perform(
        'Enregistrement annulé.',
        face ? api.cancelEnrollment : api.cancelVoiceEnrollment,
      ))
    )
      return;
    onClose();
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="enrollment-title"
      className="profile-dialog"
      data-guide={recording ? kind : undefined}
      onKeyDownCapture={(event) => {
        if (event.key === 'Escape' && (event.target as HTMLElement).closest('[role="alertdialog"]'))
          event.preventDefault();
      }}
      onCancel={(event) => {
        event.preventDefault();
        void close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !recording) void close();
      }}
    >
      <div className="profile-dialog-content">
        <header>
          <h2 id="enrollment-title">
            <Icon aria-hidden="true" />
            {face ? 'Visage de ' : 'Voix de '}
            {profile.name}
          </h2>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={recording ? 'Annuler et fermer' : 'Fermer'}
            disabled={pending}
            onClick={() => void close()}
          >
            <X />
          </Button>
        </header>
        <div className="profile-dialog-body" aria-busy={pending}>
          {error && (
            <p className="mb-3 text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
          {face ? (
            <FaceEnrollment profile={profile} status={status} run={perform} />
          ) : (
            <VoiceEnrollment profile={profile} state={state} status={status} run={perform} />
          )}
        </div>
      </div>
    </dialog>
  );
}
