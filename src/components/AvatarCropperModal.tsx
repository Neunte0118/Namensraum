import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCw, ZoomIn, ZoomOut, RotateCcw, X, Check } from 'lucide-react';

interface AvatarCropperModalProps {
  imageSrc: string;
  onCancel: () => void;
  onConfirm: (croppedDataUrl: string) => void;
}

const VIEWPORT_SIZE = 280;
const OUTPUT_SIZE = 400;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

export function AvatarCropperModal({
  imageSrc,
  onCancel,
  onConfirm,
}: AvatarCropperModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    originOffsetX: number;
    originOffsetY: number;
  }>({ active: false, startX: 0, startY: 0, originOffsetX: 0, originOffsetY: 0 });

  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);

  const clampOffset = useCallback(
    (x: number, y: number, targetZoom: number, targetRotation: number) => {
      const img = imageRef.current;
      if (!img) return { x: 0, y: 0 };
      const isSwapped = targetRotation % 180 !== 0;
      const effW = isSwapped ? img.naturalHeight : img.naturalWidth;
      const effH = isSwapped ? img.naturalWidth : img.naturalHeight;
      const coverScale = Math.max(VIEWPORT_SIZE / effW, VIEWPORT_SIZE / effH);
      const scale = coverScale * targetZoom;
      const maxX = Math.max(0, (effW * scale - VIEWPORT_SIZE) / 2);
      const maxY = Math.max(0, (effH * scale - VIEWPORT_SIZE) / 2);
      return {
        x: Math.min(maxX, Math.max(-maxX, x)),
        y: Math.min(maxY, Math.max(-maxY, y)),
      };
    },
    []
  );

  // Load image
  useEffect(() => {
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      imageRef.current = img;
      setZoom(1);
      setRotation(0);
      setOffset({ x: 0, y: 0 });
      setLoadError(null);
      setLoaded(true);
    };
    img.onerror = () => {
      if (!active) return;
      setLoadError('画像を読み込めませんでした。別の画像をお試しください。');
      setLoaded(false);
    };
    img.src = imageSrc;
    return () => {
      active = false;
    };
  }, [imageSrc]);

  // Draw live preview canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img || !loaded) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = VIEWPORT_SIZE * dpr;
    canvas.height = VIEWPORT_SIZE * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, VIEWPORT_SIZE, VIEWPORT_SIZE);

    const isSwapped = rotation % 180 !== 0;
    const effW = isSwapped ? img.naturalHeight : img.naturalWidth;
    const effH = isSwapped ? img.naturalWidth : img.naturalHeight;
    const coverScale = Math.max(VIEWPORT_SIZE / effW, VIEWPORT_SIZE / effH);
    const scale = coverScale * zoom;

    ctx.fillStyle = '#18161E';
    ctx.fillRect(0, 0, VIEWPORT_SIZE, VIEWPORT_SIZE);

    ctx.translate(VIEWPORT_SIZE / 2 + offset.x, VIEWPORT_SIZE / 2 + offset.y);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    ctx.restore();
  }, [loaded, zoom, rotation, offset]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!loaded) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      originOffsetX: offset.x,
      originOffsetY: offset.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    const next = clampOffset(
      dragStateRef.current.originOffsetX + dx,
      dragStateRef.current.originOffsetY + dy,
      zoom,
      rotation
    );
    setOffset(next);
  };

  const handlePointerUp = () => {
    dragStateRef.current.active = false;
    setIsDragging(false);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!loaded) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.12 : -0.12;
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((zoom + delta).toFixed(2))));
    setZoom(nextZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom, rotation));
  };

  const handleZoomChange = (nextZoom: number) => {
    const clamped = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
    setZoom(clamped);
    setOffset((prev) => clampOffset(prev.x, prev.y, clamped, rotation));
  };

  const handleRotate = () => {
    const nextRotation = (rotation + 90) % 360;
    setRotation(nextRotation);
    setOffset((prev) => clampOffset(prev.x, prev.y, zoom, nextRotation));
  };

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
    setOffset({ x: 0, y: 0 });
  };

  const handleConfirm = () => {
    const img = imageRef.current;
    if (!img || !loaded) return;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = OUTPUT_SIZE;
    outCanvas.height = OUTPUT_SIZE;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) return;

    const isSwapped = rotation % 180 !== 0;
    const effW = isSwapped ? img.naturalHeight : img.naturalWidth;
    const effH = isSwapped ? img.naturalWidth : img.naturalHeight;
    const coverScale = Math.max(VIEWPORT_SIZE / effW, VIEWPORT_SIZE / effH);
    const scale = coverScale * zoom;
    const ratio = OUTPUT_SIZE / VIEWPORT_SIZE;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
    ctx.translate(OUTPUT_SIZE / 2 + offset.x * ratio, OUTPUT_SIZE / 2 + offset.y * ratio);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(scale * ratio, scale * ratio);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

    const dataUrl = outCanvas.toDataURL('image/jpeg', 0.88);
    onConfirm(dataUrl);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cropper-title"
    >
      <div className="w-full max-w-md rounded-xl border border-[#E4E1EA] dark:border-[#2C2836] bg-white dark:bg-[#191720] shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#EAE7F0] dark:border-[#262330]">
          <div>
            <h3 id="cropper-title" className="text-[15px] font-semibold text-[#1D1B22] dark:text-[#F1EFF6]">
              顔写真のトリミング
            </h3>
            <p className="text-xs text-[#6B6678] dark:text-[#9892A8] mt-0.5">
              ドラッグして位置を調整し、正方形に切り抜きます
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-[#6B6678] hover:text-[#1D1B22] dark:text-[#9892A8] dark:hover:text-white hover:bg-[#F3F1F7] dark:hover:bg-[#25222E] transition-colors"
            aria-label="閉じる"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center gap-5">
          {loadError ? (
            <div className="w-[280px] h-[280px] rounded-lg border border-dashed border-[#D6D2DE] dark:border-[#342F40] flex items-center justify-center p-6 text-center text-sm text-[#B84A4A] dark:text-[#E58A8A]">
              {loadError}
            </div>
          ) : (
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              className={`relative w-[280px] h-[280px] rounded-lg overflow-hidden select-none touch-none border border-[#DCD8E5] dark:border-[#353042] bg-[#18161E] ${
                isDragging ? 'cursor-grabbing' : 'cursor-grab'
              }`}
              style={{ width: VIEWPORT_SIZE, height: VIEWPORT_SIZE }}
            >
              <canvas
                ref={canvasRef}
                className="w-full h-full block pointer-events-none"
                style={{ width: VIEWPORT_SIZE, height: VIEWPORT_SIZE }}
              />
              {/* Subtle rule-of-thirds overlay */}
              <div className="pointer-events-none absolute inset-0">
                <div className="absolute top-1/3 left-0 right-0 h-px bg-white/20" />
                <div className="absolute top-2/3 left-0 right-0 h-px bg-white/20" />
                <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/20" />
                <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/20" />
                <div className="absolute inset-0 ring-1 ring-inset ring-white/30 rounded-lg" />
              </div>
            </div>
          )}

          {/* Controls */}
          <div className="w-full max-w-[280px] space-y-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleZoomChange(Number((zoom - 0.2).toFixed(2)))}
                className="p-1.5 rounded-md text-[#6B6678] dark:text-[#9892A8] hover:bg-[#F1EFF6] dark:hover:bg-[#262330] transition-colors"
                aria-label="縮小"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <input
                type="range"
                min={MIN_ZOOM}
                max={MAX_ZOOM}
                step={0.01}
                value={zoom}
                onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
                className="flex-1 accent-[#705E97] h-1.5 bg-[#E6E2EE] dark:bg-[#2C2836] rounded-full cursor-pointer"
                aria-label="拡大率"
              />
              <button
                type="button"
                onClick={() => handleZoomChange(Number((zoom + 0.2).toFixed(2)))}
                className="p-1.5 rounded-md text-[#6B6678] dark:text-[#9892A8] hover:bg-[#F1EFF6] dark:hover:bg-[#262330] transition-colors"
                aria-label="拡大"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between text-xs text-[#6B6678] dark:text-[#9892A8]">
              <button
                type="button"
                onClick={handleRotate}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md hover:bg-[#F1EFF6] dark:hover:bg-[#262330] hover:text-[#1D1B22] dark:hover:text-white transition-colors"
              >
                <RotateCw className="w-3.5 h-3.5" />
                <span>90°回転</span>
              </button>
              <span className="font-mono tabular-nums">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md hover:bg-[#F1EFF6] dark:hover:bg-[#262330] hover:text-[#1D1B22] dark:hover:text-white transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>リセット</span>
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t border-[#EAE7F0] dark:border-[#262330] bg-[#FAF9FC] dark:bg-[#15131B]">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-medium rounded-lg text-[#555061] dark:text-[#BDB7CC] hover:bg-[#ECE9F2] dark:hover:bg-[#24212D] transition-colors whitespace-nowrap shrink-0"
          >
            キャンセル
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!loaded}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#705E97] hover:bg-[#5F4E84] disabled:opacity-50 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Check className="w-3.5 h-3.5" />
            <span>この範囲で適用</span>
          </button>
        </div>
      </div>
    </div>
  );
}
