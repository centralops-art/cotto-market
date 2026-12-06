import Image from "next/image";

/** The awning logo (same file as the app, 720x592). next/image does not add
 * the basePath to src, hence /kitchen. */
export function Logo({ width }: { width: number }) {
  return <Image src="/kitchen/cotto-logo.png" alt="Cotto" width={width} height={Math.round((width * 592) / 720)} priority />;
}
