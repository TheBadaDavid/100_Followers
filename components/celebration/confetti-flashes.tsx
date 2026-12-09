const FLASH_SPOTS = [
  [6, 58],
  [78, 62],
  [20, 74],
  [62, 80],
  [88, 36],
  [38, 86],
] as const;

export function ConfettiFlashes() {
  return (
    <div aria-hidden="true" className="flash-layer">
      {FLASH_SPOTS.map(([left, top], index) => (
        <div
          key={`${left}-${top}`}
          className="flash"
          style={{ left: `${left}%`, top: `${top}%`, animationDelay: `${index * 0.5}s` }}
        />
      ))}
    </div>
  );
}
