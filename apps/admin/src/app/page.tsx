import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-8">
      <h1>
        <Image src="/cotto-logo.png" alt="Cotto Admin" width={208} height={171} priority />
      </h1>
      <Link href="/login" className={cn(buttonVariants())}>
        Sign in
      </Link>
    </main>
  );
}
