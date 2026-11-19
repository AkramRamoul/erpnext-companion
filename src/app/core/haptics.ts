import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/** Haptics are a nicety: never let a missing vibrator or web fallback throw. */
export function tap(): void {
  Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
}

export function success(): void {
  Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
}

export function warn(): void {
  Haptics.notification({ type: NotificationType.Warning }).catch(() => undefined);
}
