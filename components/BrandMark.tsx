import Image from "next/image";

/**
 * The Fliter logo (house + "פליטר, שיווק וניהול נכסים", from fliter.co.il), recolored ink (#111) for the light
 * glass look. `onDark` = the white original, for dark backgrounds. The house alone shows in the collapsed menu.
 */
export function BrandMark({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  const tone = onDark ? "white" : "ink";
  return (
    <p className={`brand-mark${className ? ` ${className}` : ""}`}>
      <Image src={`/brand/fliter-logo-${tone}.png`} alt="פליטר, שיווק וניהול נכסים" width={600} height={156} priority />
      <Image className="brand-mark-icon" src={`/brand/fliter-icon-${tone}.png`} alt="" width={93} height={81} />
    </p>
  );
}
