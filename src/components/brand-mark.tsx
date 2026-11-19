import Image from "next/image";

export function BrandMark() {
  return (
    <Image
      className="brand-mark-image"
      src="/icons/gt-blue.svg"
      width={32}
      height={32}
      alt=""
      unoptimized
    />
  );
}
