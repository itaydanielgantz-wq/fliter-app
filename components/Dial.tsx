/** A round gauge: a glowing arc for the share, fine ticks inside it and the number in the middle. */
export function Dial({ percent, label }: { percent: number; label: string }) {
  const share = Math.min(100, Math.max(0, percent));
  const angle = (share / 100) * 2 * Math.PI;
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
            <circle
              className="dial-arc"
              cx="100"
              cy="100"
              r="90"
              pathLength="100"
              strokeDasharray={`${share} 100`}
              transform="rotate(-90 100 100)"
            />
            <circle
              className="dial-knob"
              cx={(100 + 90 * Math.sin(angle)).toFixed(2)}
              cy={(100 - 90 * Math.cos(angle)).toFixed(2)}
              r="7"
            />
          </>
        ) : null}
      </svg>
      <span className="dial-number">
        <b className="ltr">{share}%</b>
        <span>תפוסה</span>
      </span>
    </div>
  );
}
