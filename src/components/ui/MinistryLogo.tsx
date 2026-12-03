import { workspaceBrand } from "@/lib/workspace-brand";
import Image from "next/image";

export default function MinistryLogo({ className = "h-12 w-auto", preload = false }: { className?: string; preload?: boolean }) {
  return <Image src={workspaceBrand.logo} alt={workspaceBrand.name} width={1200} height={633} className={className} preload={preload} />;
}
