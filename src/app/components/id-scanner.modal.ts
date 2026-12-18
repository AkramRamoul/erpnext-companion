import type { ElementRef, OnDestroy, OnInit } from '@angular/core';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';

import { success } from '../core/haptics';
import type { FrameState } from '../core/mrz-reader';
import { MrzReader } from '../core/mrz-reader';
import { TextRecognition } from '../core/text-recognition';

const HINT: Record<FrameState | 'locked', string> = {
  searching: 'Place the <<< lines in the marked strip',
  found: 'Lines found, hold still…',
  confirming: 'Checking…',
  locked: 'Read',
};

/** Every nth read looks at the whole picture, in case the lines aren't in the marked strip. */
const FULL_EVERY = 4;
/** How long the "Read" state shows before closing. */
const LOCK_MS = 150;
/** Tell the user after this many failed reads in a row. */
const MAX_FAILS = 5;

/**
 * Reads the machine-readable zone of an ID card or passport with the camera.
 * Dismisses with an MrzResult as `data`, role "scan". Frames are read in
 * memory on the device and never saved or sent anywhere.
 */
@Component({
  selector: 'app-id-scanner',
  standalone: true,
  imports: [IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonContent, IonSpinner],
  template: `
    <ion-header class="carton-bar">
      <ion-toolbar>
        <ion-title>Scan ID</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="close()">Close</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (supported) {
        <div class="viewfinder">
          <video #video playsinline muted [class.live]="live()" (playing)="live.set(true)"></video>
          <div class="frame" [class.seen]="seen()" [class.hit]="state() === 'locked'"><i></i></div>
          @if (!live() && !error()) {
            <div class="overlay"><ion-spinner name="crescent"></ion-spinner></div>
          }
        </div>
        <p class="hint" aria-live="polite">{{ error() ?? hint() }}</p>
        <p class="sub">ID card: back side. Passport: photo page.</p>
      } @else {
        <div class="state">
          <p>ID scanning only works in the Android app. Search for the patient by name instead.</p>
        </div>
      }
    </ion-content>
  `,
  styles: [
    `
      .viewfinder {
        position: relative;
        aspect-ratio: 4 / 3;
        border-radius: 3px;
        overflow: hidden;
        background: #000;
      }
      video {
        width: 100%;
        height: 100%;
        object-fit: cover;
        visibility: hidden;
      }
      video.live {
        visibility: visible;
      }
      /* ID-1 card proportions; wide enough for a passport's MRZ too. */
      .frame {
        position: absolute;
        inset: 0;
        margin: auto;
        width: 94%;
        aspect-ratio: 85.6 / 54;
        border: 2px solid rgba(255, 255, 255, 0.8);
        border-radius: 3px;
      }
      /* Where the MRZ sits on the card; see strip(). */
      .frame i {
        position: absolute;
        inset: 55% 0 0;
        border-top: 2px dashed rgba(255, 255, 255, 0.8);
        background: rgba(255, 255, 255, 0.1);
      }
      .frame.seen {
        border-width: 4px;
      }
      .frame.hit {
        border-width: 4px;
        border-color: var(--ion-color-success);
      }
      .overlay {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        color: #fff;
      }
      .hint {
        margin: 16px 0 0;
        text-align: center;
        font-weight: 700;
        color: var(--ink);
      }
      .sub {
        margin: 4px 0 0;
        text-align: center;
        color: var(--ink-3);
      }
    `,
  ],
})
export class IdScannerComponent implements OnInit, OnDestroy {
  private readonly modalCtrl = inject(ModalController);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  readonly supported = Capacitor.isPluginAvailable('TextRecognition') && !!navigator.mediaDevices?.getUserMedia;
  readonly live = signal(false);
  readonly error = signal<string | null>(null);
  readonly state = signal<FrameState | 'locked'>('searching');
  readonly seen = computed(() => this.state() === 'found' || this.state() === 'confirming');
  readonly hint = computed(() => HINT[this.state()]);

  private readonly reader = new MrzReader();
  private readonly canvas = document.createElement('canvas');
  private stream: MediaStream | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private done = false;
  private fails = 0;
  private reads = 0;

  ngOnInit(): void {
    if (this.supported) void this.start();
  }

  ngOnDestroy(): void {
    this.stop();
  }

  close(): void {
    this.stop();
    void this.modalCtrl.dismiss(null, 'cancel');
  }

  private async start(): Promise<void> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        // MRZ print is small: ask for full HD so each character has enough pixels.
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      const video = this.video()?.nativeElement;
      if (!video || this.done) return this.stop();
      video.srcObject = this.stream;
      await video.play();
      this.keepFocused(this.stream);
      void this.read(video);
    } catch (e) {
      if (this.done) return;
      this.stop();
      this.error.set(
        (e as { name?: string })?.name === 'NotAllowedError'
          ? 'Camera access was denied. Allow it in the phone settings, then try again.'
          : 'The camera could not be started. Close this and try again.',
      );
    }
  }

  private async read(video: HTMLVideoElement): Promise<void> {
    if (this.done) return;
    try {
      const image = this.grab(video, ++this.reads % FULL_EVERY === 0);
      if (image) {
        const { lines } = await TextRecognition.recognize({ image });
        if (this.done) return;
        this.fails = 0;
        this.error.set(null);
        const result = this.reader.push(lines);
        if (result) {
          this.stop();
          this.state.set('locked');
          success();
          setTimeout(() => void this.modalCtrl.dismiss(result, 'scan'), LOCK_MS);
          return;
        }
        this.state.set(this.reader.state);
      }
    } catch {
      if (this.done) return;
      if (++this.fails >= MAX_FAILS) this.error.set('Reading was interrupted, trying again…');
    }
    this.onNextFrame(video, () => void this.read(video));
  }

  /** Two reads of one frame would "confirm" each other, so always wait for a new one. */
  private onNextFrame(video: HTMLVideoElement, next: () => void): void {
    if ('requestVideoFrameCallback' in video) video.requestVideoFrameCallback(next);
    else this.timer = setTimeout(next, 70);
  }

  /** Cards are held close, where a camera left on a fixed focus is blurred. */
  private keepFocused(stream: MediaStream): void {
    const [track] = stream.getVideoTracks();
    const can = track?.getCapabilities?.() as { focusMode?: string[] } | undefined;
    if (!can?.focusMode?.includes('continuous')) return;
    const focus = { focusMode: 'continuous' } as MediaTrackConstraintSet;
    track.applyConstraints({ advanced: [focus] }).catch(() => undefined);
  }

  /**
   * The current frame as base64 JPEG: what the viewfinder shows, or only the
   * strip with the MRZ, which is far quicker to read.
   */
  private grab(video: HTMLVideoElement, full: boolean): string | null {
    const { videoWidth: vw, videoHeight: vh, clientWidth: bw, clientHeight: bh } = video;
    if (!vw || !vh || !bw || !bh) return null;
    const scale = Math.max(bw / vw, bh / vh); // object-fit: cover
    const w = Math.round(bw / scale);
    const shown = Math.round(bh / scale);
    // The frame is 94% wide with card proportions, centred; its strip starts 55% down.
    const card = (w * 0.94 * 54) / 85.6;
    const from = full ? 0 : Math.max(0, Math.round((shown - card) / 2 + card * 0.48));
    const h = full ? shown : Math.min(shown - from, Math.round(card * 0.6));
    this.canvas.width = w;
    this.canvas.height = h;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, (vw - w) / 2, (vh - shown) / 2 + from, w, h, 0, 0, w, h);
    return this.canvas.toDataURL('image/jpeg', 0.9).split(',')[1] ?? null;
  }

  private stop(): void {
    this.done = true;
    if (this.timer) clearTimeout(this.timer);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.canvas.width = this.canvas.height = 0; // drop the last ID image
  }
}
