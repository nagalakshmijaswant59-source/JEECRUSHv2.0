import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Eraser,
  Maximize2,
  Minimize2,
  PenTool,
  Redo2,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';

interface ScratchpadDrawerProps {
  open: boolean;
  onClose: () => void;
  questionLabel: string;
  /** 'split' renders inline side-by-side (desktop) / stacked (mobile) so the question is NEVER obscured. */
  mode?: 'split' | 'dock';
}

interface StrokePoint {
  x: number;
  y: number;
}

interface Stroke {
  color: string;
  width: number;
  eraser: boolean;
  points: StrokePoint[];
}

const PEN_COLORS = [
  {id: 'ink', label: 'Ink', light: '#0F172A', dark: '#F8FAFC'},
  {id: 'sapphire', label: 'Sapphire', light: '#1D4ED8', dark: '#60A5FA'},
  {id: 'crimson', label: 'Crimson', light: '#E11D48', dark: '#FB7185'},
  {id: 'emerald', label: 'Emerald', light: '#059669', dark: '#34D399'},
  {id: 'gold', label: 'Gold', light: '#D97706', dark: '#FBBF24'},
];

const PEN_SIZES = [
  {id: 'fine', label: 'Fine', width: 1.8},
  {id: 'med', label: 'Med', width: 2.8},
  {id: 'bold', label: 'Bold', width: 4.4},
] as const;

type HeightPreset = 'compact' | 'tall';

function drawSingleStroke(ctx: CanvasRenderingContext2D, s: Stroke) {
  if (s.points.length === 0) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = s.width;
  if (s.eraser) {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.fillStyle = 'rgba(0,0,0,1)';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
  }

  if (s.points.length === 1) {
    ctx.beginPath();
    ctx.arc(s.points[0].x, s.points[0].y, Math.max(1, s.width / 2), 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(s.points[0].x, s.points[0].y);
  for (let i = 1; i < s.points.length - 1; i++) {
    const midX = (s.points[i].x + s.points[i + 1].x) * 0.5;
    const midY = (s.points[i].y + s.points[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(s.points[i].x, s.points[i].y, midX, midY);
  }
  const last = s.points[s.points.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
}

export const ScratchpadDrawer: React.FC<ScratchpadDrawerProps> = ({
  open,
  onClose,
  questionLabel,
  mode = 'dock',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const redoRef = useRef<Stroke[]>([]);
  const activeStrokeRef = useRef<Stroke | null>(null);
  const lastMidRef = useRef<StrokePoint | null>(null);

  const [tool, setTool] = useState<'pen' | 'eraser'>('pen');
  const [colorId, setColorId] = useState<string>('ink');
  const [sizeId, setSizeId] = useState<'fine' | 'med' | 'bold'>('med');
  const [heightPreset, setHeightPreset] = useState<HeightPreset>('compact');
  const [strokeCount, setStrokeCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);

  const isDark =
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

  const getDpr = () => Math.min(window.devicePixelRatio || 1, 1.5);

  const replayAllStrokes = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', {desynchronized: true, alpha: true});
    if (!ctx) return;
    ctxRef.current = ctx;

    const dpr = getDpr();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);

    for (const stroke of strokesRef.current) {
      drawSingleStroke(ctx, stroke);
    }
    ctx.globalCompositeOperation = 'source-over';
  }, []);

  const syncCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    rectRef.current = rect;
    const dpr = getDpr();
    const targetW = Math.floor(rect.width * dpr);
    const targetH = Math.floor(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      replayAllStrokes();
    } else if (!ctxRef.current) {
      replayAllStrokes();
    }
  }, [replayAllStrokes]);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(syncCanvasSize);
    const ro =
      typeof ResizeObserver !== 'undefined' && containerRef.current
        ? new ResizeObserver(() => syncCanvasSize())
        : null;
    if (ro && containerRef.current) {
      ro.observe(containerRef.current);
    }
    window.addEventListener('resize', syncCanvasSize);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', syncCanvasSize);
    };
  }, [open, heightPreset, mode, syncCanvasSize]);

  if (!open) return null;

  const toCanvasPoint = (clientX: number, clientY: number): StrokePoint => {
    const rect = rectRef.current || canvasRef.current?.getBoundingClientRect();
    if (!rect) return {x: 0, y: 0};
    return {x: clientX - rect.left, y: clientY - rect.top};
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore on synthetic test events
    }
    rectRef.current = canvas.getBoundingClientRect();

    let ctx = ctxRef.current;
    if (!ctx) {
      ctx = canvas.getContext('2d', {desynchronized: true, alpha: true});
      if (!ctx) return;
      const dpr = getDpr();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctxRef.current = ctx;
    }

    const chosen = PEN_COLORS.find((c) => c.id === colorId) || PEN_COLORS[0];
    const penSize = PEN_SIZES.find((s) => s.id === sizeId)?.width ?? 2.8;
    const pt = toCanvasPoint(e.clientX, e.clientY);

    const stroke: Stroke = {
      color: isDark ? chosen.dark : chosen.light,
      width: tool === 'eraser' ? 22 : penSize,
      eraser: tool === 'eraser',
      points: [pt],
    };

    activeStrokeRef.current = stroke;
    lastMidRef.current = pt;
    strokesRef.current.push(stroke);
    redoRef.current = [];
    setRedoCount(0);

    // Configure stroke style ONCE on pointerdown (zero save/restore overhead on pointermove)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke.width;
    if (stroke.eraser) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.fillStyle = 'rgba(0,0,0,1)';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = stroke.color;
      ctx.fillStyle = stroke.color;
    }

    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(1, stroke.width / 2), 0, Math.PI * 2);
    ctx.fill();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const stroke = activeStrokeRef.current;
    const ctx = ctxRef.current;
    if (!stroke || !ctx) return;
    e.preventDefault();

    const native = e.nativeEvent as PointerEvent;
    const events =
      typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : [native];

    ctx.beginPath();
    let moved = false;

    for (const ev of events) {
      const nextPt = toCanvasPoint(ev.clientX, ev.clientY);
      const prevPt = stroke.points[stroke.points.length - 1];
      const dx = nextPt.x - prevPt.x;
      const dy = nextPt.y - prevPt.y;
      if (dx * dx + dy * dy < 1.5) continue;

      const midX = (prevPt.x + nextPt.x) * 0.5;
      const midY = (prevPt.y + nextPt.y) * 0.5;
      const start = lastMidRef.current || prevPt;

      ctx.moveTo(start.x, start.y);
      ctx.quadraticCurveTo(prevPt.x, prevPt.y, midX, midY);

      stroke.points.push(nextPt);
      lastMidRef.current = {x: midX, y: midY};
      moved = true;
    }

    if (moved) {
      ctx.stroke();
    }
  };

  const handlePointerUp = () => {
    if (!activeStrokeRef.current) return;
    activeStrokeRef.current = null;
    lastMidRef.current = null;
    if (ctxRef.current) {
      ctxRef.current.globalCompositeOperation = 'source-over';
    }
    setStrokeCount(strokesRef.current.length);
  };

  const handleUndo = () => {
    const popped = strokesRef.current.pop();
    if (!popped) return;
    redoRef.current.push(popped);
    setStrokeCount(strokesRef.current.length);
    setRedoCount(redoRef.current.length);
    replayAllStrokes();
  };

  const handleRedo = () => {
    const restored = redoRef.current.pop();
    if (!restored) return;
    strokesRef.current.push(restored);
    setStrokeCount(strokesRef.current.length);
    setRedoCount(redoRef.current.length);
    replayAllStrokes();
  };

  const handleClear = () => {
    strokesRef.current = [];
    redoRef.current = [];
    setStrokeCount(0);
    setRedoCount(0);
    replayAllStrokes();
  };

  const padContent = (
    <div
      ref={containerRef}
      data-testid="scratchpad-panel"
      className={
        mode === 'split'
          ? `w-full ${
              heightPreset === 'tall' ? 'h-[390px]' : 'h-[280px]'
            } lg:h-[calc(100vh-148px)] lg:sticky lg:top-20 rounded-2xl border-2 border-blue-600/30 dark:border-sky-400/25 bg-white dark:bg-[#0D1322] flex flex-col shadow-sm overflow-hidden`
          : `pointer-events-auto w-full sm:w-[420px] lg:w-[450px] ${
              heightPreset === 'tall' ? 'h-[62vh] sm:h-full' : 'h-[40vh] sm:h-full'
            } bg-white dark:bg-[#0D1322] border-t-2 sm:border-t-0 sm:border-l-2 border-blue-600/35 dark:border-sky-400/30 rounded-t-3xl sm:rounded-none flex flex-col shadow-xl`
      }
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-[#FAF9F5] dark:bg-[#11192D]">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white truncate">
              Rough Pad
            </h3>
            <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-500/12 text-emerald-700 dark:text-emerald-300">
              {mode === 'split' ? 'Split · Zero Blur' : 'Fast · Zero Blur'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {questionLabel} — question stays visible while writing
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setHeightPreset((p) => (p === 'compact' ? 'tall' : 'compact'))}
            title="Toggle rough pad height"
            aria-label="Resize rough pad height"
            className="lg:hidden min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {heightPreset === 'tall' ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rough pad"
            className="min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-[#0F1627]">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setTool('pen')}
            className={`min-h-[30px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
              tool === 'pen'
                ? 'bg-blue-700 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            Pen
          </button>
          <button
            type="button"
            onClick={() => setTool('eraser')}
            className={`min-h-[30px] px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors ${
              tool === 'eraser'
                ? 'bg-blue-700 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            <Eraser className="w-3.5 h-3.5" />
            Erase
          </button>

          <div className="flex items-center gap-1 ml-0.5">
            {PEN_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setColorId(c.id);
                  setTool('pen');
                }}
                aria-label={`Select ${c.label} pen`}
                className={`w-4.5 h-4.5 rounded-full border-2 transition-transform ${
                  colorId === c.id && tool === 'pen'
                    ? 'scale-115 border-blue-600 ring-2 ring-blue-500/25'
                    : 'border-transparent'
                }`}
                style={{backgroundColor: isDark ? c.dark : c.light}}
              />
            ))}
          </div>

          <div className="flex items-center gap-0.5 bg-slate-200/70 dark:bg-slate-800/80 p-0.5 rounded-lg">
            {PEN_SIZES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSizeId(s.id);
                  setTool('pen');
                }}
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                  sizeId === s.id && tool === 'pen'
                    ? 'bg-white dark:bg-slate-700 text-blue-700 dark:text-sky-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleUndo}
            disabled={strokeCount === 0}
            aria-label="Undo last stroke"
            className="min-h-[30px] min-w-[30px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-35"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoCount === 0}
            aria-label="Redo stroke"
            className="min-h-[30px] min-w-[30px] rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-35"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={strokeCount === 0}
            aria-label="Clear rough pad"
            className="min-h-[30px] min-w-[30px] rounded-lg flex items-center justify-center text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-35"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="flex-1 relative overflow-hidden touch-none rough-dot-grid bg-[#FCFBF7] dark:bg-[#0A0F1D]">
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-full block cursor-crosshair touch-none"
        />
      </div>
    </div>
  );

  if (mode === 'split') {
    return padContent;
  }

  return (
    <div
      data-testid="scratchpad-dock"
      className="fixed inset-0 z-50 pointer-events-none flex flex-col justify-end sm:justify-center sm:items-end"
    >
      {padContent}
    </div>
  );
};
