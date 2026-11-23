import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, CardBody, CardHeader, useToast } from './ui';
import { api } from '../lib/api';
import { currentSubscription, disablePush, enablePush, pushSupport } from '../lib/push';

interface KeyState {
  enabled: boolean;
  publicKey: string | null;
  reason: string | null;
}

/**
 * JOB ALERTS ON THIS PHONE
 *
 * The offer socket only reaches a rider whose app is open. This card is how a rider
 * makes the phone wake up instead — and it says which of the three possible blocks is
 * in the way (browser, permission, server) rather than one vague "enable notifications".
 */
export function PushAlertsCard() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const support = pushSupport();

  const key = useQuery({
    queryKey: ['push', 'key'],
    queryFn: () => api.get<KeyState>('/notifications/push/key'),
    staleTime: 5 * 60_000,
  });
  const mine = useQuery({
    queryKey: ['push', 'mine'],
    queryFn: () => api.get<{ enabled: boolean; devices: number }>('/notifications/push/mine'),
  });

  const [onThisDevice, setOnThisDevice] = useState<boolean | null>(null);

  useEffect(() => {
    void currentSubscription().then((sub) => setOnThisDevice(Boolean(sub)));
  }, []);

  const enable = useMutation({
    mutationFn: async () => {
      if (!key.data?.publicKey) throw new Error(key.data?.reason ?? 'Push is not configured on this server.');
      return enablePush({
        publicKey: key.data.publicKey,
        post: (body) =>
          api.post<{ devices: number }>('/notifications/push/subscribe', body),
      });
    },
    onSuccess: (result) => {
      if (!result.ok) {
        notify({ tone: 'error', title: 'Not switched on', description: result.reason });
        return;
      }
      setOnThisDevice(true);
      notify({
        tone: 'success',
        title: 'Job alerts are on',
        description: `${result.devices} device${result.devices === 1 ? '' : 's'} will now ring when a job is offered.`,
      });
      void queryClient.invalidateQueries({ queryKey: ['push', 'mine'] });
    },
    onError: (error) => {
      notify({ tone: 'error', title: 'Could not switch it on', description: (error as Error).message });
    },
  });

  const disable = useMutation({
    mutationFn: () =>
      disablePush((body) => api.delete('/notifications/push/subscribe', { body })),
    onSuccess: () => {
      setOnThisDevice(false);
      notify({ tone: 'success', title: 'Job alerts off on this device', description: 'You will hear about work while the app is open.' });
      void queryClient.invalidateQueries({ queryKey: ['push', 'mine'] });
    },
    onError: (error) => {
      notify({ tone: 'error', title: 'Could not switch it off', description: (error as Error).message });
    },
  });

  const serverOff = key.data && !key.data.enabled;
  const blocked = !support.supported;

  return (
    <Card>
      <CardHeader
        title="Job alerts"
        subtitle="A notification on this phone when a delivery is offered to you, even with the app closed."
        action={
          <Badge tone={onThisDevice ? 'success' : 'neutral'}>
            {onThisDevice ? 'on this phone' : 'off'}
          </Badge>
        }
      />
      <CardBody className="space-y-3">
        {blocked && <p className="text-sm text-ink-600">{support.reason}</p>}
        {serverOff && <p className="text-sm text-ink-600">{key.data?.reason}</p>}

        {!blocked && !serverOff && (
          <>
            <p className="text-sm text-ink-600">
              {onThisDevice
                ? 'This phone will ring when a job is offered. Jobs still show in the app either way.'
                : 'Turn this on so a job reaches you while the phone is in your pocket. You can turn it off here at any time.'}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {onThisDevice ? (
                <Button variant="secondary" isLoading={disable.isPending} onClick={() => disable.mutate()}>
                  Turn off on this phone
                </Button>
              ) : (
                <Button isLoading={enable.isPending} onClick={() => enable.mutate()}>
                  Turn on job alerts
                </Button>
              )}
              {typeof mine.data?.devices === 'number' && mine.data.devices > 1 && (
                <span className="text-xs text-ink-500">{mine.data.devices} devices are set up</span>
              )}
            </div>
            <p className="text-xs text-ink-400">
              On an iPhone, add this site to your home screen first — Safari only allows notifications for
              apps opened from there.
            </p>
          </>
        )}
      </CardBody>
    </Card>
  );
}
