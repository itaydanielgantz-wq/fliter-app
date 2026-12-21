import Image from "next/image";

/**
 * The Fliter logo (house + "פליטר, שיווק וניהול נכסים", from fliter.co.il).
 * `onDark` = the white original, for the navy side menu; otherwise recolored navy for light backgrounds.
 */
export function BrandMark({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  return (
    <p className={`brand-mark${className ? ` ${className}` : ""}`}>
      <Image
        src={onDark ? "/brand/fliter-logo-white.png" : "/brand/fliter-logo-navy.png"}
        alt="פליטר, שיווק וניהול נכסים"
        width={600}
        height={156}
        priority
      />
      {onDark ? (
        // The house alone, for the collapsed (icons-only) menu.
        <Image className="brand-mark-icon" src="/brand/fliter-icon-white.png" alt="" width={93} height={81} />
      ) : null}
    </p>
  );
}
