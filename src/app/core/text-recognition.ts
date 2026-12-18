import { registerPlugin } from '@capacitor/core';

/**
 * On-device text recognition (ML Kit), implemented in
 * android/app/src/main/java/io/ionic/starter/TextRecognitionPlugin.java.
 * Android only: check Capacitor.isPluginAvailable('TextRecognition') first.
 */
export interface TextRecognitionPlugin {
  /** `image` is a base64 JPEG or PNG without the "data:" prefix. It is never written to disk. */
  recognize(options: { image: string }): Promise<{ lines: string[] }>;
}

export const TextRecognition = registerPlugin<TextRecognitionPlugin>('TextRecognition');
