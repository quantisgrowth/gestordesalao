import { forwardRef } from "react";
import type { LucideIcon } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";

type IconButtonProps = Omit<ButtonProps, "children" | "asChild" | "size" | "aria-label"> & {
  label: string;
  icon: LucideIcon;
};
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, icon: Icon, variant = "outline", ...props }, ref) => (
    <Button {...props} ref={ref} size="icon" variant={variant} aria-label={label} title={label}>
      <Icon aria-hidden="true" />
    </Button>
  ),
);
IconButton.displayName = "IconButton";
