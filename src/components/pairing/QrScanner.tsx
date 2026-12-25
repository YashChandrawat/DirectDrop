import jsQR from 'jsqr';
import { Camera, CameraOff, Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { parsePairingPayload, type ParsedPairingPayload } from '../../utils/pairingLink';
import { Button } from '../ui/Button';

interface QrScannerProps {
  onScan: (payload: ParsedPairingPayload) => void;
  onClose: () => void;
}

export function QrScanner({ onScan, onClose }: QrScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const scannedRef = useRef(false);
  const onScanRef = useRef(onScan);

  const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>('starting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    let active = true;
    let lastScanAt = 0;

    const stopCamera = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };

    const tick = (now: number) => {
      if (!active || scannedRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;

      if (video && canvas && video.readyState >= video.HAVE_ENOUGH_DATA && now - lastScanAt >= 120) {
        lastScanAt = now;
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (width > 0 && height > 0) {
          // Downscale slightly for fast decoding on mobile CPUs
          const scale = Math.min(1, 640 / Math.max(width, height));
          const w = Math.floor(width * scale);
          const h = Math.floor(height * scale);
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (ctx) {
            ctx.drawImage(video, 0, 0, w, h);
            const imageData = ctx.getImageData(0, 0, w, h);
            const code = jsQR(imageData.data, w, h, {
              inversionAttempts: 'dontInvert',
            });
            if (code?.data) {
              const parsed = parsePairingPayload(code.data);
              if (parsed) {
                scannedRef.current = true;
                stopCamera();
                onScanRef.current(parsed);
                return;
              }
            }
          }
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    const startCamera = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setStatus('error');
        setErrorMessage(
          'Camera scanning is unavailable in this browser. Open DirectDrop over HTTPS or enter the 6-digit code manually.'
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (!active) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }
        if (!active) {
          stopCamera();
          return;
        }
        setStatus('scanning');
        rafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        if (!active) return;
        setStatus('error');
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setErrorMessage(
            'Camera permission was denied. Allow camera access in your browser settings, or scan the QR with your phone Camera app.'
          );
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setErrorMessage('No camera was found on this device. Enter the 6-digit code manually instead.');
        } else {
          setErrorMessage(
            'Could not start the camera. You can also scan the QR code directly using your phone Camera app.'
          );
        }
      }
    };

    void startCamera();

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        stopCamera();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      stopCamera();
    };
  }, []);

  return (
    <div className="rounded-2xl bg-surface-elevated border border-border-strong overflow-hidden space-y-3 p-3">
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2 text-xs font-medium text-content-primary">
          <Camera className="h-3.5 w-3.5 text-accent-violet" />
          <span>Point camera at the QR code</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close QR scanner"
          className="h-7 w-7 rounded-lg inline-flex items-center justify-center text-content-secondary hover:text-content-primary hover:bg-surface-card cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="relative aspect-square w-full max-w-[260px] mx-auto rounded-xl overflow-hidden bg-black flex items-center justify-center">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={status === 'scanning' ? 'h-full w-full object-cover' : 'hidden'}
        />
        <canvas ref={canvasRef} className="hidden" />

        {status === 'scanning' ? (
          <div className="pointer-events-none absolute inset-6 rounded-xl border-2 border-accent-cyan/80 shadow-[0_0_0_999px_rgba(0,0,0,0.35)]" />
        ) : null}

        {status === 'starting' ? (
          <div className="flex flex-col items-center gap-2 text-xs text-slate-300 px-4 text-center">
            <Loader2 className="h-5 w-5 animate-spin text-accent-violet" />
            <span>Opening camera…</span>
          </div>
        ) : null}

        {status === 'error' ? (
          <div className="flex flex-col items-center gap-2.5 text-xs text-slate-300 px-5 text-center">
            <CameraOff className="h-6 w-6 text-accent-warning" />
            <p className="leading-relaxed">{errorMessage}</p>
            <Button variant="secondary" size="sm" onClick={onClose}>
              Use 6-digit code
            </Button>
          </div>
        ) : null}
      </div>

      <p className="text-[11px] text-content-muted text-center">
        Tip: You can also scan the QR code directly with your iPhone or Android Camera app.
      </p>
    </div>
  );
}
