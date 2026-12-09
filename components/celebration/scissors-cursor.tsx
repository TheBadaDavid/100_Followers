import { getScissorsPaths } from '@/lib/celebration/scissors';

type ScissorsCursorProps = {
  x: number;
  y: number;
  snip: boolean;
};

export function ScissorsCursor({ x, y, snip }: ScissorsCursorProps) {
  const paths = getScissorsPaths(snip);

  return (
    <svg
      aria-hidden="true"
      className="scissors"
      viewBox="0 0 40 44"
      width={210}
      height={231}
      shapeRendering="crispEdges"
      style={{
        transform: `translate(${x}px,${y}px) rotate(18deg) perspective(520px) rotateX(40deg) rotateY(-28deg) translate(-105px,-231px)`,
      }}
    >
      <path d={paths.R} fill="#B92B32" />
      <path d={paths.r} fill="#E5474D" />
      <path d={paths.g} fill="#8FA0BA" />
      <path d={paths.d} fill="#5B6B88" />
      <path d={paths.l} fill="#C9D3E3" />
      <path d={paths.h} fill="#F58A8F" />
    </svg>
  );
}
