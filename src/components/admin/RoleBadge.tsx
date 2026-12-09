import { Crown, ShieldHalf, User } from "lucide-react";
import { PremiumIcon } from "@/components/icons/WidgetIcons";
import { ROLE_LABELS, type Role } from "@/lib/roles";
import { cn } from "@/lib/utils";

const STYLES: Record<Role, string> = {
  ULTRA: "border-fuchsia-300/30 bg-fuchsia-300/10 text-fuchsia-200",
  MODERATOR: "border-sky-300/30 bg-sky-300/10 text-sky-200",
  MEMBER: "border-white/10 bg-white/[0.05] text-neutral-300",
};
const PREMIUM_STYLE = "border-amber-300/30 bg-amber-300/10 text-amber-200";

const ICONS = { ULTRA: Crown, MODERATOR: ShieldHalf, MEMBER: User } as const;

const chip = "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium";

/**
 * Selos de cargo e de Premium. A equipe (Ultra e moderador) já inclui o Premium e mostra só o cargo;
 * um membro Premium mostra só "Premium"; os demais, "Membro".
 */
export function RoleBadge({
  role,
  premium = false,
  className,
}: {
  role: Role;
  premium?: boolean;
  className?: string;
}) {
  const memberPremium = role === "MEMBER" && premium;
  const Icon = ICONS[role];
  return (
    <>
      {!memberPremium && (
        <span className={cn(chip, STYLES[role], className)}>
          <Icon className="size-3" aria-hidden />
          {ROLE_LABELS[role]}
        </span>
      )}
      {memberPremium && (
        <span className={cn(chip, PREMIUM_STYLE, className)}>
          <PremiumIcon className="size-3" aria-hidden />
          Premium
        </span>
      )}
    </>
  );
}
