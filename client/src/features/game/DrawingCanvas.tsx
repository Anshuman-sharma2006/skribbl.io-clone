import { useEffect, useRef, type PointerEvent } from 'react';
import type {
  DrawingAction,
  DrawingEndAction,
  DrawingMoveAction,
  DrawingStartAction,
} from '../../types/game';

interface DrawingCanvasProps {
  actions: DrawingAction[];
  canDraw: boolean;
  color: string;
  size: number;
  eraser: boolean;
  onDrawStart: (action: Omit<DrawingStartAction, 'playerId' | 'action'>) => void;
  onDrawMove: (action: Omit<DrawingMoveAction, 'playerId' | 'action'>) => void;
  onDrawEnd: (action: Omit<DrawingEndAction, 'playerId' | 'action'>) => void;
}

interface ActiveStroke {
  strokeId: string;
  previousX: number;
  previousY: number;
}

function drawActions(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  actions: DrawingAction[],
) {
  context.clearRect(0, 0, width, height);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.lineCap = 'round';
  context.lineJoin = 'round';

  const activeStrokes = new Map<
    string,
    { x: number; y: number; color: string; size: number }
  >();

  for (const action of actions) {
    if (action.action === 'start') {
      activeStrokes.set(action.strokeId, {
        x: action.x * width,
        y: action.y * height,
        color: action.color,
        size: action.size,
      });
      context.beginPath();
      context.fillStyle = action.color;
      context.arc(
        action.x * width,
        action.y * height,
        action.size / 2,
        0,
        Math.PI * 2,
      );
      context.fill();
    } else if (action.action === 'move') {
      const stroke = activeStrokes.get(action.strokeId);
      if (!stroke) continue;

      const x = action.x * width;
      const y = action.y * height;
      context.beginPath();
      context.strokeStyle = stroke.color;
      context.lineWidth = stroke.size;
      context.moveTo(stroke.x, stroke.y);
      context.lineTo(x, y);
      context.stroke();
      stroke.x = x;
      stroke.y = y;
    } else {
      activeStrokes.delete(action.strokeId);
    }
  }
}

export function DrawingCanvas({
  actions,
  canDraw,
  color,
  size,
  eraser,
  onDrawStart,
  onDrawMove,
  onDrawEnd,
}: DrawingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const actionsRef = useRef(actions);
  const redrawRef = useRef<() => void>(() => {});
  const activeStrokeRef = useRef<ActiveStroke | null>(null);

  useEffect(() => {
    actionsRef.current = actions;
    redrawRef.current();
  }, [actions]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;

    const redraw = () => {
      const bounds = canvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const pixelRatio = window.devicePixelRatio || 1;
      const width = Math.round(bounds.width * pixelRatio);
      const height = Math.round(bounds.height * pixelRatio);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      drawActions(context, bounds.width, bounds.height, actionsRef.current);
    };

    redrawRef.current = redraw;
    const resizeObserver = new ResizeObserver(redraw);
    resizeObserver.observe(canvas);
    redraw();

    return () => {
      resizeObserver.disconnect();
      redrawRef.current = () => {};
    };
  }, []);

  function getPoint(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)),
      y: Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height)),
    };
  }

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (!canDraw || event.button !== 0) return;
    event.preventDefault();
    const point = getPoint(event);
    const strokeId = crypto.randomUUID();
    activeStrokeRef.current = {
      strokeId,
      previousX: point.x,
      previousY: point.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    onDrawStart({
      ...point,
      color: eraser ? '#ffffff' : color,
      size: eraser ? Math.max(size * 3, 18) : size,
      strokeId,
    });
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const activeStroke = activeStrokeRef.current;
    if (!canDraw || !activeStroke || event.buttons === 0) return;
    const point = getPoint(event);
    if (
      Math.abs(point.x - activeStroke.previousX) < 0.001 &&
      Math.abs(point.y - activeStroke.previousY) < 0.001
    ) {
      return;
    }
    activeStroke.previousX = point.x;
    activeStroke.previousY = point.y;
    onDrawMove({ ...point, strokeId: activeStroke.strokeId });
  }

  function finishStroke(event: PointerEvent<HTMLCanvasElement>) {
    const activeStroke = activeStrokeRef.current;
    if (!activeStroke) return;
    activeStrokeRef.current = null;
    onDrawEnd({ strokeId: activeStroke.strokeId });
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <canvas
      ref={canvasRef}
      className={`drawing-canvas${canDraw ? ' drawing-canvas--active' : ''}`}
      aria-label={canDraw ? 'Drawing canvas. Draw with your pointer.' : 'Shared drawing canvas'}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
      onLostPointerCapture={() => {
        activeStrokeRef.current = null;
      }}
    />
  );
}
