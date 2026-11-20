import type { ElementRef, OnDestroy, OnInit } from '@angular/core';
import { Component, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonList,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { barcodeOutline, cameraOutline } from 'ionicons/icons';

import { success } from '../core/haptics';

/** Minimal typing for the Shape Detection API (Chrome / Android WebView). */
interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

/**
 * Reads a barcode with the camera where the browser supports BarcodeDetector,
 * otherwise (or additionally) lets the user type the code.
 * Dismisses with the code as `data`, role "scan".
 */
@Component({
  selector: 'app-scanner',
  standalone: true,
  imports: [
    FormsModule,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonContent,
    IonList,
    IonItem,
    IonInput,
    IonIcon,
    IonSpinner,
  ],
  template: `
    <ion-header class="carton-bar">
      <ion-toolbar>
        <ion-title>Scan item</ion-title>
        <ion-buttons slot="end">
          <ion-button (click)="close()">Close</ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      @if (supported) {
        <div class="viewfinder">
          <video #video playsinline muted></video>
          <div class="frame" [class.hit]="hit()"></div>
          @if (starting()) {
            <div class="overlay"><ion-spinner name="crescent"></ion-spinner></div>
          }
          @if (cameraError()) {
            <div class="overlay error">
              <ion-icon name="camera-outline"></ion-icon>
              <p>{{ cameraError() }}</p>
            </div>
          }
        </div>
        <p class="hint">Point the camera at a barcode or QR code.</p>
      } @else {
        <div class="state">
          <ion-icon class="state-icon" name="barcode-outline"></ion-icon>
          <p>
            This device's browser can't read barcodes from the camera. Type or paste the code instead. A USB or
            Bluetooth scanner works here too.
          </p>
        </div>
      }

      <form (ngSubmit)="submit()">
        <ion-list inset>
          <ion-item>
            <ion-input
              label="Barcode or item code"
              labelPlacement="stacked"
              name="code"
              autocapitalize="off"
              [(ngModel)]="code"
              [autofocus]="!supported"
              enterkeyhint="search"
            ></ion-input>
          </ion-item>
        </ion-list>
        <ion-button type="submit" expand="block" [disabled]="!code.trim()">Find item</ion-button>
      </form>
    </ion-content>
  `,
  styles: [
    `
      .viewfinder {
        position: relative;
        aspect-ratio: 4 / 3;
        border-radius: 16px;
        overflow: hidden;
        background: #000;
      }
      video {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .frame {
        position: absolute;
        inset: 22% 12%;
        border: 2px solid rgba(255, 255, 255, 0.8);
        border-radius: 12px;
        box-shadow: 0 0 0 999px rgba(0, 0, 0, 0.35);
        transition: border-color 0.2s;
      }
      .frame.hit {
        border-color: var(--ion-color-success);
      }
      .overlay {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 8px;
        color: #fff;
        text-align: center;
        padding: 24px;
      }
      .overlay ion-icon {
        font-size: 40px;
      }
      .hint {
        text-align: center;
        color: var(--ion-color-medium);
        margin: 12px 0 0;
      }
      ion-list {
        margin: 16px 0 12px;
      }
    `,
  ],
})
export class ScannerComponent implements OnInit, OnDestroy {
  private readonly modalCtrl = inject(ModalController);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  readonly supported = 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;
  readonly starting = signal(false);
  readonly cameraError = signal<string | null>(null);
  readonly hit = signal(false);

  code = '';
  private stream: MediaStream | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private done = false;

  constructor() {
    addIcons({ barcodeOutline, cameraOutline });
  }

  ngOnInit(): void {
    if (this.supported) void this.start();
  }

  ngOnDestroy(): void {
    this.stop();
  }

  private async start(): Promise<void> {
    this.starting.set(true);
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      // The view is rendered by now (ngOnInit + await), so the <video> exists.
      const video = this.video()?.nativeElement;
      if (!video || this.done) return this.stop();
      video.srcObject = this.stream;
      await video.play();
      const Detector = (window as unknown as { BarcodeDetector: BarcodeDetectorCtor }).BarcodeDetector;
      this.loop(new Detector(), video);
    } catch (e) {
      const name = (e as { name?: string })?.name;
      this.cameraError.set(
        name === 'NotAllowedError'
          ? 'Camera access was denied. Allow it in settings, or type the code below.'
          : 'The camera could not be started. Type the code below.',
      );
    } finally {
      this.starting.set(false);
    }
  }

  private loop(detector: BarcodeDetectorLike, video: HTMLVideoElement): void {
    const tick = async () => {
      if (this.done) return;
      try {
        const [found] = await detector.detect(video);
        if (found?.rawValue) {
          this.hit.set(true);
          success();
          this.finish(found.rawValue);
          return;
        }
      } catch {
        // A frame that isn't ready yet; try the next one.
      }
      this.timer = setTimeout(tick, 200);
    };
    void tick();
  }

  submit(): void {
    if (this.code.trim()) this.finish(this.code.trim());
  }

  close(): void {
    this.stop();
    void this.modalCtrl.dismiss(null, 'cancel');
  }

  private finish(code: string): void {
    this.stop();
    void this.modalCtrl.dismiss(code, 'scan');
  }

  private stop(): void {
    this.done = true;
    if (this.timer) clearTimeout(this.timer);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}
