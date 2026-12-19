import Image from "next/image";
import Link from "next/link";
import { APP_NAME } from "@/lib/brand";

export default function BrandLink({ className }) {
  return (
    <Link href="/" className={className}>
      <Image src="/icon.svg" alt="" width={36} height={36} priority unoptimized />
      {APP_NAME}
    </Link>
  );
}
