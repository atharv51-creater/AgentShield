import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  Info,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  type LucideIcon,
} from "lucide-react";
import logoDark from "../assets/agentshield-logo-dark.png";
import logoLight from "../assets/agentshield-logo-light.png";
import type { Decision, ToastItem } from "../types";
import { decisionLabel } from "../utils/labels";
import { EASE_CALM, EASE_EXPO } from "../motion";

export function ShieldLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`as-logo-stack ${className}`}>
      <img
        src={logoDark}
        alt=""
        width={32}
        height={32}
        decoding="async"
        className="as-logo-img as-logo-for-light"
      />
      <img
        src={logoLight}
        alt=""
        width={32}
        height={32}
        decoding="async"
        className="as-logo-img as-logo-for-dark"
      />
    </span>
  );
}

/** Numeric count-up animation with reduced-motion fallback. */
export function Count({
  value,
  format,
  duration = 0.65,
  delay = 0,
  className,
}: {
  value: number;
  format: (n: number) => string;
  duration?: number;
  delay?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? value : 0);
  const text = useTransform(mv, (v) => format(v));

  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const ctrl = animate(mv, value, { duration, delay, ease: [0.33, 1, 0.68, 1] });
    return () => ctrl.stop();
  }, [value, duration, delay, reduce, mv]);

  return <motion.span className={className}>{text}</motion.span>;
}

/** Compact expandable icon-to-label tabs bound to the active page state. */
export type ExpandableTabItem<T extends string> =
  | { id: T; label: string; icon: LucideIcon; type?: never }
  | { type: "separator"; id?: never; label?: never; icon?: never };

export function ExpandableTabs<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: ExpandableTabItem<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const navRef = useRef<HTMLElement>(null);
  const tabItems = items.filter(
    (item): item is Extract<ExpandableTabItem<T>, { id: T }> => item.type !== "separator",
  );

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
    const currentIdx = tabItems.findIndex((it) => it.id === value);
    if (currentIdx < 0) return;
    e.preventDefault();
    let nextIdx = currentIdx;
    if (e.key === "ArrowRight") nextIdx = (currentIdx + 1) % tabItems.length;
    else if (e.key === "ArrowLeft") nextIdx = (currentIdx - 1 + tabItems.length) % tabItems.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = tabItems.length - 1;
    const next = tabItems[nextIdx];
    if (!next) return;
    onChange(next.id);
    const buttons = navRef.current?.querySelectorAll<HTMLButtonElement>("button[data-nav-tab]");
    buttons?.[nextIdx]?.focus();
  };

  return (
    <nav
      ref={navRef}
      aria-label={label}
      className="as-exp-nav"
      onKeyDown={handleKeyDown}
    >
      {items.map((item, index) => {
        if (item.type === "separator") {
          return <span key={`sep-${index}`} className="as-exp-sep" aria-hidden="true" />;
        }

        const Icon = item.icon;
        const active = item.id === value;

        return (
          <button
            key={item.id}
            type="button"
            data-nav-tab={item.id}
            aria-label={item.label}
            aria-current={active ? "page" : undefined}
            title={active ? undefined : item.label}
            onClick={() => onChange(item.id)}
            className={`as-exp-tab ${active ? "is-active" : ""}`}
          >
            <Icon size={18} strokeWidth={active ? 2.1 : 1.85} aria-hidden="true" style={{ flex: "none" }} />
            <span className="as-exp-label-grid" aria-hidden={!active}>
              <span className="as-exp-label-inner">{item.label}</span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}

/** Accessible segmented toggle control with sliding white thumb. */
export function Segmented<T extends string>({
  items,
  value,
  onChange,
  label,
  small = false,
  fullWidth = false,
  counts,
}: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  small?: boolean;
  fullWidth?: boolean;
  counts?: Partial<Record<T, number>>;
}) {
  const idx = Math.max(0, items.findIndex((x) => x.id === value));
  const reduce = useReducedMotion();

  const onKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const nextIdx = (idx + (e.key === "ArrowRight" ? 1 : items.length - 1)) % items.length;
    const next = items[nextIdx];
    if (!next) return;
    onChange(next.id);
    const btn = e.currentTarget.querySelectorAll("button")[nextIdx];
    btn?.focus();
  };

  return (
    <div
      role="group"
      aria-label={label}
      onKeyDown={onKey}
      className={`as-seg ${fullWidth ? "as-seg-full" : ""}`}
    >
      <span
        className="as-seg-thumb-wrap"
        style={{ width: `calc((100% - 6px) / ${items.length})` }}
        aria-hidden="true"
      >
        <motion.span
          className="as-seg-thumb"
          initial={false}
          animate={{ x: `${idx * 100}%` }}
          transition={reduce ? { duration: 0 } : { duration: 0.36, ease: EASE_EXPO }}
        />
      </span>
      {items.map((it) => {
        const on = it.id === value;
        const n = counts?.[it.id];
        return (
          <button
            key={it.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(it.id)}
            className={`as-seg-btn ${small ? "is-sm" : ""} ${on ? "is-active" : ""}`}
          >
            {it.label}
            {n !== undefined && <span className="as-seg-count">{n}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ── Reusable Animated Dropdown ─────────────────────────────────────────── */
export interface DropdownOption<T extends string> {
  value: T;
  label: string;
}

export function AnimatedDropdown<T extends string>({
  options,
  value,
  onChange,
  label,
  placeholder = "Select option",
  small = false,
  align = "start",
  minMenuWidth,
}: {
  options: DropdownOption<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  placeholder?: string;
  small?: boolean;
  align?: "start" | "end";
  minMenuWidth?: number;
}) {
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(() =>
    Math.max(0, options.findIndex((o) => o.value === value)),
  );
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    flip: boolean;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();
  const reduce = useReducedMotion();

  const selectedOption = options.find((o) => o.value === value);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estimatedHeight = Math.min(300, options.length * 42 + 8);
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const flip = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
    const width = Math.max(rect.width, minMenuWidth ?? 0);
    const rawLeft = align === "end" ? rect.right - width : rect.left;
    const maxLeft = Math.max(12, window.innerWidth - width - 12);
    const left = Math.max(12, Math.min(rawLeft, maxLeft));
    if (flip) {
      setCoords({ bottom: window.innerHeight - rect.top + 6, left, width, flip: true });
    } else {
      setCoords({ top: rect.bottom + 6, left, width, flip: false });
    }
  }, [align, minMenuWidth, options.length]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    let rafId: number | null = null;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onReposition = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        updatePosition();
      });
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onReposition, { passive: true });
    window.addEventListener("scroll", onReposition, { capture: true, passive: true });
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onReposition);
      window.removeEventListener("scroll", onReposition, true);
    };
  }, [open, updatePosition]);

  const openMenu = () => {
    const idx = Math.max(0, options.findIndex((o) => o.value === value));
    setActiveIdx(idx);
    setOpen(true);
  };

  const selectAt = (idx: number) => {
    const opt = options[idx];
    if (!opt) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLElement>) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openMenu();
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % options.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + options.length) % options.length);
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIdx(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIdx(options.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      selectAt(activeIdx);
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className="as-dd" onKeyDown={handleKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={() => (open ? setOpen(false) : openMenu())}
        className={`as-dd-trigger ${small ? "is-sm" : ""} ${open ? "is-open" : ""}`}
      >
        <span className="as-dd-value">{selectedOption?.label ?? placeholder}</span>
        <motion.span
          className="as-dd-chevron"
          aria-hidden="true"
          initial={false}
          animate={{ rotate: open ? 180 : 0 }}
          transition={reduce ? { duration: 0 } : { duration: 0.22, ease: EASE_EXPO }}
        >
          <ChevronDown size={small ? 14 : 15} strokeWidth={2.2} />
        </motion.span>
      </button>

      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {open && coords && (
              <motion.div
                ref={menuRef}
                id={listboxId}
                role="listbox"
                aria-label={label}
                aria-activedescendant={`${listboxId}-opt-${activeIdx}`}
                className="as-dd-menu as-scroll"
                style={{
                  position: "fixed",
                  top: coords.top,
                  bottom: coords.bottom,
                  left: coords.left,
                  width: coords.width,
                  maxWidth: "calc(100vw - 24px)",
                  transformOrigin: coords.flip ? "bottom center" : "top center",
                }}
                initial={
                  reduce
                    ? { opacity: 1 }
                    : { opacity: 0, y: coords.flip ? 5 : -5, scale: 0.985 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={
                  reduce
                    ? { opacity: 0, transition: { duration: 0.08 } }
                    : { opacity: 0, y: coords.flip ? 3 : -3, scale: 0.99, transition: { duration: 0.12 } }
                }
                transition={{ duration: 0.16, ease: EASE_EXPO }}
              >
                {options.map((opt, i) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = i === activeIdx;
                  return (
                    <button
                      key={opt.value}
                      id={`${listboxId}-opt-${i}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      tabIndex={-1}
                      onMouseEnter={() => setActiveIdx((cur) => (cur === i ? cur : i))}
                      onClick={() => selectAt(i)}
                      className={`as-dd-option ${isSelected ? "is-selected" : ""} ${isHighlighted ? "is-highlighted" : ""}`}
                    >
                      <span className="as-dd-option-label">{opt.label}</span>
                      {isSelected && (
                        <Check size={14} strokeWidth={2.5} className="as-dd-check" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </div>
  );
}

/** Semantic decision badge with crisp icon and human-readable label. */
export function DecisionBadge({ decision, compact = false }: { decision: Decision; compact?: boolean }) {
  const meta =
    decision === "ALLOW"
      ? { cls: "as-badge-allow", Icon: ShieldCheck }
      : decision === "BLOCK"
        ? { cls: "as-badge-block", Icon: ShieldAlert }
        : { cls: "as-badge-warn", Icon: ShieldQuestion };
  return (
    <span className={`as-badge ${meta.cls}`}>
      {!compact && <meta.Icon size={12} strokeWidth={2.2} aria-hidden="true" />}
      {decisionLabel(decision)}
    </span>
  );
}

/** Clean OWASP category tag with readable label and restrained tone. */
export function OwaspPill({ tag, label }: { tag: string; label?: string }) {
  const cls =
    tag === "LLM01"
      ? "as-badge-block"
      : tag === "LLM02"
        ? "as-badge-warn"
        : tag === "ASI01" || tag === "ASI02"
          ? "as-badge-info"
          : "as-badge-neutral";
  return <span className={`as-badge ${cls}`} title={tag}>{label ?? tag}</span>;
}

/** Subtle accessible tooltip icon. */
export function InfoTip({ text }: { text: string }) {
  return (
    <span className="as-info-dot" tabIndex={0} role="note" aria-label={text} title={text}>
      <Info size={13.5} aria-hidden="true" />
    </span>
  );
}

/** Consistent section container without competing nested entrance animations. */
export function Panel({
  className = "as-card",
  children,
  label,
}: {
  delay?: number;
  className?: string;
  children: ReactNode;
  label?: string;
}) {
  return (
    <section aria-label={label} className={className}>
      {children}
    </section>
  );
}

/** Polished notification toasts. */
export function ToastStack({ toasts }: { toasts: ToastItem[] }) {
  return (
    <div className="as-toast-stack" role="status" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            className="as-toast"
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.16 } }}
            transition={{ duration: 0.28, ease: EASE_CALM }}
          >
            <span
              className="as-toast-icon"
              style={
                t.tone === "error"
                  ? { background: "var(--as-block-bright)", color: "var(--as-on-allow)" }
                  : undefined
              }
            >
              {t.tone === "error" ? (
                <AlertCircle size={13} strokeWidth={2.5} aria-hidden="true" />
              ) : (
                <Check size={13} strokeWidth={2.8} aria-hidden="true" />
              )}
            </span>
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
