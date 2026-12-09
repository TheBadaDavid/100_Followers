'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { createConfettiScene } from '@/lib/celebration/confetti-scene';
import { createHoseScene } from '@/lib/celebration/hose-scene';
import { createRibbonScene, type RibbonPointer } from '@/lib/celebration/ribbon-scene';
import { BackgroundWordsLayer } from './background-words-layer';
import { ConfettiFlashes } from './confetti-flashes';
import { RevealContent } from './reveal-content';
import { ScissorsCursor } from './scissors-cursor';

const HIDDEN_POINTER: RibbonPointer = { mx: -200, my: -200 };
const POINTER_VISIBLE_THRESHOLD = -100;
const SNIP_DURATION_MS = 600;
const LABEL_FONT_VARIABLE = '--font-space-grotesk';

export function CelebrationPage() {
  const hoseCanvasRef = useRef<HTMLCanvasElement>(null);
  const ribbonCanvasRef = useRef<HTMLCanvasElement>(null);
  const confettiCanvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef<RibbonPointer>(HIDDEN_POINTER);
  const cutRef = useRef<() => void>(() => {});

  const [cut, setCut] = useState(false);
  const [snip, setSnip] = useState(false);
  const [pointer, setPointer] = useState<RibbonPointer>(HIDDEN_POINTER);
  const [dragging, setDragging] = useState(false);
  const [hoseFailed, setHoseFailed] = useState(false);
  const [ribbonFailed, setRibbonFailed] = useState(false);

  useEffect(() => {
    const hoseCanvas = hoseCanvasRef.current;
    const ribbonCanvas = ribbonCanvasRef.current;
    const confettiCanvas = confettiCanvasRef.current;
    if (!hoseCanvas || !ribbonCanvas || !confettiCanvas) return;

    const confetti = createConfettiScene(confettiCanvas);
    let celebrated = false;
    let snipTimer: number | undefined;

    const celebrate = () => {
      if (celebrated) return;
      celebrated = true;
      confetti?.start();
      setCut(true);
      setSnip(true);
      snipTimer = window.setTimeout(() => setSnip(false), SNIP_DURATION_MS);
    };

    const labelFontFamily =
      getComputedStyle(document.documentElement).getPropertyValue(LABEL_FONT_VARIABLE).trim() || 'sans-serif';
    const ribbon = createRibbonScene(ribbonCanvas, {
      getPointer: () => pointerRef.current,
      onCut: celebrate,
      labelFontFamily,
    });
    const disposeHose = createHoseScene(hoseCanvas, setDragging);

    if (!disposeHose) setHoseFailed(true);
    if (!ribbon) setRibbonFailed(true);
    cutRef.current = () => (ribbon ? ribbon.cutMid() : celebrate());

    return () => {
      window.clearTimeout(snipTimer);
      cutRef.current = () => {};
      ribbon?.dispose();
      disposeHose?.();
      confetti?.dispose();
    };
  }, []);

  const handleMouseMove = (event: MouseEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const next = { mx: event.clientX - rect.left, my: event.clientY - rect.top };
    pointerRef.current = next;
    setPointer(next);
  };

  const handleMouseLeave = () => {
    pointerRef.current = HIDDEN_POINTER;
    setPointer(HIDDEN_POINTER);
  };

  const requestCut = () => cutRef.current();
  const showScissors = (!cut || snip) && pointer.mx > POINTER_VISIBLE_THRESHOLD;

  return (
    <main
      className="stage"
      style={{ cursor: !cut || snip ? 'none' : 'auto' }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <BackgroundWordsLayer />

      <canvas
        ref={ribbonCanvasRef}
        aria-hidden="true"
        className="fill"
        style={{ pointerEvents: cut ? 'none' : 'auto' }}
      />

      {ribbonFailed && !cut ? (
        <div className="ribbon-fallback">
          <button type="button" className="cut-button" onClick={requestCut}>
            Cut
          </button>
        </div>
      ) : null}

      {!cut ? (
        <button type="button" className="cut-trigger-sr" onClick={requestCut}>
          Cut the ribbon
        </button>
      ) : null}

      <RevealContent
        revealed={cut}
        canvasRef={hoseCanvasRef}
        canvasFailed={hoseFailed}
        dragging={dragging}
      />

      <canvas ref={confettiCanvasRef} aria-hidden="true" className="fill confetti-canvas" />

      {cut ? <ConfettiFlashes /> : null}

      {showScissors ? <ScissorsCursor x={pointer.mx} y={pointer.my} snip={snip} /> : null}
    </main>
  );
}
