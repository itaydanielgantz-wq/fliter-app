import Image from "next/image";

/** The Fliter logo (house + "פליטר, שיווק וניהול נכסים", from fliter.co.il), recolored deep green for light backgrounds. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <p className={`brand-mark${className ? ` ${className}` : ""}`}>
      <Image src="/brand/fliter-logo-green.png" alt="פליטר, שיווק וניהול נכסים" width={600} height={156} priority />
    </p>
  );
}
