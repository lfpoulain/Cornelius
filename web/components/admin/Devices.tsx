import { useEffect, useRef, useState } from 'react';
import { ScanFace } from 'lucide-react';
import { PresenceTimingSettings } from './PresenceTimingSettings';
import type { DevicesStatus, MirrorState } from '../../../shared/types';
import type { RunAction } from './types';
import { isSessionActive } from './format';
import { AudioDevices } from './AudioDevices';
import { Camera } from './Camera';
import { EngagementSettings } from './EngagementSettings';
import { RecognitionSettings } from './RecognitionSettings';
import { PrivacyMode } from './PrivacyMode';
import { VoiceRecognitionSettings } from './VoiceEnrollment';
import { SessionMode } from './SessionMode';
import { AdmissionSoundSettings } from './AdmissionSoundSettings';
import { GreetingSettings } from './GreetingSettings';
import { SilenceCloseSettings } from './SilenceCloseSettings';
import { AdvancedAudioBuffer } from './AdvancedAudioBuffer';
import { RecognitionTester } from './RecognitionTester';
import { useCameraHold } from './useCameraHold';
import { WakeDiagnosticCard } from './WakeDiagnostic';
import { Button } from '../ui/button';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '../ui/card';

export function Devices({
  section,
  state,
  status,
  run,
  openRecognitionTest = false,
}: {
  section: 'voice' | 'camera' | 'audio';
  openRecognitionTest?: boolean;
  state: MirrorState;
  status: DevicesStatus | null;
  run: RunAction;
}) {
  if (section === 'audio')
    return (
      <div className="space-y-5">
        <AudioDevices active={isSessionActive(state)} run={run} />
        <AdmissionSoundSettings state={state} run={run} />
        <AdvancedAudioBuffer state={state} run={run} />
        <WakeDiagnosticCard wakeEnabled={state.wakeWord.enabled} />
      </div>
    );
  if (section === 'camera')
    return (
      <div className="space-y-5">
        <Camera state={state} status={status} run={run} deferHold={openRecognitionTest} />
        <Card>
          <CardHeader>
            <CardTitle>Exigence de la reconnaissance</CardTitle>
            <CardDescription>
              La ressemblance que Cornelius demande avant de reconnaître une personne.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <RecognitionSettings status={status} run={run} />
            <LiveTest state={state} status={status} targeted={openRecognitionTest} />
          </CardContent>
        </Card>
        <EngagementSettings status={status} run={run} />
        <PresenceTimingSettings status={status} run={run} />
      </div>
    );
  return (
    <div className="space-y-5">
      <SessionMode state={state} status={status} run={run} />
      <VoiceRecognitionSettings state={state} status={status} run={run} />
      <SilenceCloseSettings state={state} run={run} />
      <PrivacyMode state={state} run={run} />
      <GreetingSettings state={state} run={run} />
    </div>
  );
}

function LiveTest({
  state,
  status,
  targeted,
}: {
  state: MirrorState;
  status: DevicesStatus | null;
  targeted: boolean;
}) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const connected = !!status?.perception.connected;
  const testing = open && connected;
  // Un lien enregistré ne rallume jamais la caméra à lui seul.
  useCameraHold(targeted && testing);
  useEffect(() => {
    if (!connected) setOpen(false);
  }, [connected]);
  useEffect(() => {
    if (!targeted) return;
    const frame = requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'center' }));
    return () => cancelAnimationFrame(frame);
  }, [targeted]);
  return (
    <div className="space-y-3 border-t pt-5" ref={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs leading-relaxed text-muted-foreground">
          {connected
            ? 'Le test utilise la caméra pour comparer le visage aux profils mémorisés, sans afficher la vidéo.'
            : 'Relancez le service caméra pour tester la reconnaissance.'}
        </p>
        <Button
          variant="outline"
          size="sm"
          aria-expanded={testing}
          disabled={!connected}
          onClick={() => setOpen((value) => !value)}
        >
          <ScanFace />
          {testing ? 'Arrêter le test' : 'Tester en direct'}
        </Button>
      </div>
      {testing && <RecognitionTester profiles={state.profiles} />}
    </div>
  );
}
