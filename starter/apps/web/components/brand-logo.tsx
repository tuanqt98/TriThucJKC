import Image from "next/image";

export function BrandLogo({
  className,
  alt = "",
  priority = false,
}: {
  className?: string;
  alt?: string;
  priority?: boolean;
}) {
  return (
    <Image
      className={className}
      src="/images/brand/logo-innhathan.png"
      alt={alt}
      width={1996}
      height={487}
      priority={priority}
      unoptimized
    />
  );
}
