/**
 * A round gauge of the rented apartments: a glowing arc for the ones with a running lease, then an ink arc for
 * the ones whose lease is about to end. The gray that is left is vacant. The share of both is in the middle.
 */
export function Dial({
  rented,
  ending,
  total,
  label,
}: {
  rented: number;
  ending: number;
  total: number;
  label: string;
}) {
  const percentOf = (count: number) =>
    total > 0 ? Math.min(100, (count / total) * 100) : 0;
  const start = percentOf(rented);
  const share = percentOf(rented + ending);
  const angle = (share / 100) * 2 * Math.PI;
  // The rented arc is drawn last, so its round tip lies over the start of the other one.
  const arcs = [
    { cls: "dial-arc-ending", from: start, length: share - start },
    { cls: "dial-arc-rented", from: 0, length: start },
  ].filter((arc) => arc.length > 0);
  return (
    <div className="dial" role="img" aria-label={label}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle className="dial-track" cx="100" cy="100" r="90" />
        <circle
          className="dial-ticks"
          cx="100"
          cy="100"
          r="74"
          pathLength="288"
        />
        {share > 0 ? (
          <>
            {arcs.map((arc) => (
              <circle
                key={arc.cls}
                className={`dial-arc ${arc.cls}`}
                cx="100"
                cy="100"
                r="90"
                pathLength="100"
                strokeDasharray={`${arc.length} 100`}
                strokeDashoffset={-arc.from}
                transform="rotate(-90 100 100)"
              />
            ))}
            <circle
              className={`dial-knob ${arcs[0].cls}`}
              cx={(100 + 90 * Math.sin(angle)).toFixed(2)}
              cy={(100 - 90 * Math.cos(angle)).toFixed(2)}
              r="7"
            />
          </>
        ) : null}
      </svg>
      <span className="dial-number">
        <b className="ltr">{Math.round(share)}%</b>
        <span>תפוסה</span>
      </span>
    </div>
  );
}
