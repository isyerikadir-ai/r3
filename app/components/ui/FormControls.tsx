import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

interface FieldWrapperProps {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
}

export function FieldWrapper({ id, label, error, hint, required, children }: FieldWrapperProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-[var(--color-text)]">
        {label}
        {required && <span className="text-[var(--color-primary)] ml-1">*</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-[#F87171]">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-[var(--color-text-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

const CONTROL_BASE =
  "w-full rounded-lg border bg-[var(--color-background)] text-[var(--color-text)] placeholder:text-[#737373] text-sm px-3.5 py-2.5 transition-colors focus:border-[var(--color-primary)] focus:outline-none disabled:opacity-50";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
}

export function Input({ id, label, error, hint, required, className = "", ...rest }: InputProps) {
  return (
    <FieldWrapper id={id} label={label} error={error} hint={hint} required={required}>
      <input
        id={id}
        required={required}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={`${CONTROL_BASE} ${error ? "border-[#EF4444]" : "border-[var(--color-border)]"} ${className}`}
        {...rest}
      />
    </FieldWrapper>
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  label: string;
  options: SelectOption[];
  error?: string;
  hint?: string;
}

export function Select({
  id,
  label,
  options,
  error,
  hint,
  required,
  className = "",
  ...rest
}: SelectProps) {
  return (
    <FieldWrapper id={id} label={label} error={error} hint={hint} required={required}>
      <select
        id={id}
        required={required}
        aria-invalid={Boolean(error)}
        className={`${CONTROL_BASE} ${error ? "border-[#EF4444]" : "border-[var(--color-border)]"} ${className}`}
        {...rest}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-[var(--color-surface)] text-[var(--color-text)]">
            {opt.label}
          </option>
        ))}
      </select>
    </FieldWrapper>
  );
}

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
}

export function Textarea({ id, label, error, hint, required, className = "", ...rest }: TextareaProps) {
  return (
    <FieldWrapper id={id} label={label} error={error} hint={hint} required={required}>
      <textarea
        id={id}
        required={required}
        aria-invalid={Boolean(error)}
        className={`${CONTROL_BASE} min-h-[100px] resize-y ${
          error ? "border-[#EF4444]" : "border-[var(--color-border)]"
        } ${className}`}
        {...rest}
      />
    </FieldWrapper>
  );
}

export interface CheckboxProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: ReactNode;
  error?: string;
}

export function Checkbox({ id, label, error, className = "", ...rest }: CheckboxProps) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="flex items-start gap-2.5 cursor-pointer text-xs text-[var(--color-text-muted)]">
        <input
          id={id}
          type="checkbox"
          aria-invalid={Boolean(error)}
          className={`mt-0.5 h-4 w-4 rounded border border-[var(--color-border)] bg-[var(--color-background)] accent-[var(--color-primary)] ${className}`}
          {...rest}
        />
        <span className="leading-relaxed">{label}</span>
      </label>
      {error && (
        <p role="alert" className="text-xs text-[#F87171]">
          {error}
        </p>
      )}
    </div>
  );
}
