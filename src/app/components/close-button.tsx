import type { ButtonHTMLAttributes } from "react";

type CloseButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  "aria-label": string;
};

export default function CloseButton({ className = "", type = "button", ...props }: CloseButtonProps) {
  return (
    <button {...props} className={`close-icon-button ${className}`.trim()} type={type}>
      <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
        <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
      </svg>
    </button>
  );
}
