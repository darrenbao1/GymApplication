import Link from "next/link";
import { Icon } from "./icon";

export function Brand() {
  return <Link className="brand" href="/"><span className="brand-mark"><Icon name="bar" /></span>SocialGym</Link>;
}
