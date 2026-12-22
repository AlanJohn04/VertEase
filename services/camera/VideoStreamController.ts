/**
 * Video Stream & High-Frame-Rate Acquisition Controller
 * Drives frame delivery via requestVideoFrameCallback() with achieved FPS tracking
 */

export interface FrameCallbackMetadata {
  now: DOMHighResTimeStamp;
  metadata?: VideoFrameCallbackMetadata;
  achievedFps: number;
  isLowFpsWarning: boolean;
}

export type FrameListener = (video: HTMLVideoElement, meta: FrameCallbackMetadata) => void;

export class VideoStreamController {
  private videoElement: HTMLVideoElement | null = null;
  private mediaStream: MediaStream | null = null;
  private rvfcId: number | null = null;
  private rafId: number | null = null;
  private isRunning = false;

  // Frame timing and jitter stats
  private frameTimestamps: number[] = [];
  private lastFrameTime = 0;
  private achievedFps = 0;
  private frameListeners: Set<FrameListener> = new Set();

  constructor(videoElement?: HTMLVideoElement) {
    if (videoElement) {
      this.videoElement = videoElement;
    }
  }

  public setVideoElement(video: HTMLVideoElement): void {
    this.videoElement = video;
    if (this.mediaStream && video && video.srcObject !== this.mediaStream) {
      video.srcObject = this.mediaStream;
      video.play().catch(() => {});
    }
  }

  public async startStream(requestedFacingMode: 'user' | 'environment' = 'user'): Promise<MediaStream> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
      throw new Error('MediaDevices API is not supported in this environment');
    }

    // Query supported constraints safely
    const supportedConstraints = navigator.mediaDevices.getSupportedConstraints?.() || {};

    // Build adaptive constraints avoiding brittle exact values
    const videoConstraints: MediaTrackConstraints = {
      facingMode: requestedFacingMode,
    };

    if (supportedConstraints.frameRate) {
      videoConstraints.frameRate = { ideal: 60, max: 120 };
    }

    if (supportedConstraints.width && supportedConstraints.height) {
      videoConstraints.width = { ideal: 640 };
      videoConstraints.height = { ideal: 480 };
    }

    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        video: videoConstraints,
        audio: false,
      });

      if (this.videoElement) {
        this.videoElement.srcObject = this.mediaStream;
        await this.videoElement.play();
      }

      this.startLoop();
      return this.mediaStream;
    } catch (err: any) {
      console.warn('High-rate camera constraint failed, falling back to basic camera:', err);
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false,
      });

      if (this.videoElement) {
        this.videoElement.srcObject = this.mediaStream;
        await this.videoElement.play();
      }

      this.startLoop();
      return this.mediaStream;
    }
  }

  public stopStream(): void {
    this.isRunning = false;

    if (this.videoElement && 'cancelVideoFrameCallback' in this.videoElement && this.rvfcId !== null) {
      (this.videoElement as any).cancelVideoFrameCallback(this.rvfcId);
      this.rvfcId = null;
    }

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }

    if (this.videoElement) {
      this.videoElement.srcObject = null;
    }

    this.frameTimestamps = [];
  }

  public addFrameListener(listener: FrameListener): () => void {
    this.frameListeners.add(listener);
    return () => this.frameListeners.delete(listener);
  }

  public getAchievedFps(): number {
    return this.achievedFps;
  }

  public isLowFpsWarning(): boolean {
    return this.achievedFps > 0 && this.achievedFps < 115;
  }

  private startLoop(): void {
    this.isRunning = true;
    this.frameTimestamps = [];

    const onFrame = (now: DOMHighResTimeStamp, metadata?: VideoFrameCallbackMetadata) => {
      if (!this.isRunning || !this.videoElement) return;

      this.recordFrame(now);

      const frameMeta: FrameCallbackMetadata = {
        now,
        metadata,
        achievedFps: this.achievedFps,
        isLowFpsWarning: this.isLowFpsWarning(),
      };

      for (const listener of this.frameListeners) {
        try {
          listener(this.videoElement, frameMeta);
        } catch (e) {
          console.error('Error in frame listener callback:', e);
        }
      }

      // Schedule next frame
      if (this.isRunning && this.videoElement) {
        if ('requestVideoFrameCallback' in this.videoElement) {
          this.rvfcId = (this.videoElement as any).requestVideoFrameCallback(onFrame);
        } else {
          this.rafId = requestAnimationFrame((t) => onFrame(t));
        }
      }
    };

    if (this.videoElement && 'requestVideoFrameCallback' in this.videoElement) {
      this.rvfcId = (this.videoElement as any).requestVideoFrameCallback(onFrame);
    } else {
      this.rafId = requestAnimationFrame((t) => onFrame(t));
    }
  }

  private recordFrame(now: number): void {
    this.frameTimestamps.push(now);
    // Keep window of last 60 frames (~500ms at 120fps, ~1s at 60fps)
    if (this.frameTimestamps.length > 60) {
      this.frameTimestamps.shift();
    }

    if (this.frameTimestamps.length >= 5) {
      const durationMs = now - this.frameTimestamps[0];
      if (durationMs > 0) {
        const fps = ((this.frameTimestamps.length - 1) / durationMs) * 1000;
        this.achievedFps = Math.round(fps);
      }
    }
    this.lastFrameTime = now;
  }
}

