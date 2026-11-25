import type { AnchorHTMLAttributes, ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";

export const imageOverlayHostClassName = "image-overlay-host";

type ImageOverlayActionsProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  label?: string;
};

type ImageOverlayActionTone = "neutral" | "primary" | "danger";

type ImageOverlayButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  as?: "button";
  tone?: ImageOverlayActionTone;
};

type ImageOverlayLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  as: "a";
  tone?: ImageOverlayActionTone;
};

function joinClassNames(...values: Array<string | undefined>) {
  return values.filter(Boolean).join(" ");
}

export default function ImageOverlayActions({ children, className, label = "图片操作", ...props }: ImageOverlayActionsProps) {
  return <div {...props} aria-label={label} className={joinClassNames("image-overlay-actions", className)} role="group">{children}</div>;
}

export function ImageOverlayAction(props: ImageOverlayButtonProps | ImageOverlayLinkProps) {
  if (props.as === "a") {
    const { as, className, tone = "neutral", ...linkProps } = props;
    void as;
    return <a {...linkProps} className={joinClassNames("image-overlay-action", `image-overlay-action--${tone}`, className)} />;
  }

  const { as, className, tone = "neutral", type = "button", ...buttonProps } = props;
  void as;
  return <button {...buttonProps} className={joinClassNames("image-overlay-action", `image-overlay-action--${tone}`, className)} type={type} />;
}
