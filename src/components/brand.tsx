import Link from "next/link";
import { BrandMark } from "./brand-mark";

export function Brand() {
  return (
    <Link className="brand" href="/">
      <BrandMark />
      GymTracker
    </Link>
  );
}
