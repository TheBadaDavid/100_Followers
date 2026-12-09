import type { RefObject } from 'react';

type RevealContentProps = {
  revealed: boolean;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  canvasFailed: boolean;
  dragging: boolean;
};

export function RevealContent({ revealed, canvasRef, canvasFailed, dragging }: RevealContentProps) {
  return (
    <div className={`reveal${revealed ? ' is-revealed' : ''}`} aria-hidden={!revealed} inert={!revealed}>
      <div className="reveal-inner">
        <div className="neon-badge">Milestone Unlocked</div>

        <div className="hose">
          <canvas
            ref={canvasRef}
            role="img"
            aria-label="Interactive 3D number 100 made of glossy hose. Drag to spin it, shift-drag to move it, scroll to zoom."
            className="hose-canvas"
            style={{ cursor: dragging ? 'grabbing' : 'grab' }}
          />
          <h1 className="hose-caption">followers on LinkedIn</h1>
          {canvasFailed ? <div className="hose-fallback">100</div> : null}
        </div>

        <p className="thanks">Thank you for every like, comment and share. This one is for you.</p>
      </div>
    </div>
  );
}
