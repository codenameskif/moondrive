import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import { useLauncherOverlay } from './LauncherOverlayContext';

export interface CustomSelectOption<T extends string | number> {
  value: T;
  label: string;
  prefix?: string;
  meta?: string;
  disabled?: boolean;
}

interface CustomSelectProps<T extends string | number> {
  disabled?: boolean;
  id?: string;
  value: T;
  options: readonly CustomSelectOption<T>[];
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  minMenuWidth?: number;
  className?: string;
  ariaLabel?: string;
}

interface MenuCoords {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

export function CustomSelect<T extends string | number>({
  id,
  value,
  options,
  onChange,
  disabled = false,
  size = 'md',
  minMenuWidth = 0,
  className = '',
  ariaLabel,
}: CustomSelectProps<T>) {
  const { frameEl, dropdownHostEl, dropdownsBlocked: blocked } = useLauncherOverlay();
  const dropdownsBlocked = disabled || !!blocked;
  const [open, setOpen] = useState(false);
  const menuOpen = open && !dropdownsBlocked;
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const didScrollOnOpenRef = useRef(false);

  const latestPropsRef = useRef({ options, value, onChange, minMenuWidth, size, frameEl, dropdownsBlocked });
  latestPropsRef.current = { options, value, onChange, minMenuWidth, size, frameEl, dropdownsBlocked };

  const selectedOption = options.find((opt) => opt.value === value) ?? options[0];

  const computeCoords = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger || latestPropsRef.current.dropdownsBlocked) return;
    const {
      options: curOpts,
      minMenuWidth: curMinW,
      size: curSize,
      frameEl: curFrameEl,
    } = latestPropsRef.current;
    const rect = trigger.getBoundingClientRect();
    const frameRect = curFrameEl?.getBoundingClientRect() ?? null;
    const boundsWidth = frameRect ? frameRect.width : window.innerWidth;
    const originLeft = frameRect ? frameRect.left : 0;
    const originTop = frameRect ? frameRect.top : 0;
    const originBottom = frameRect ? frameRect.bottom : window.innerHeight;
    const edgePad = 8;
    const gap = 6;

    const width = Math.round(Math.min(boundsWidth - edgePad * 2, Math.max(rect.width, curMinW)));
    const relLeft = rect.left - originLeft;
    const left = Math.round(Math.max(edgePad, Math.min(boundsWidth - width - edgePad, relLeft)));

    const spaceBelow = originBottom - rect.bottom - gap - edgePad;
    const spaceAbove = rect.top - originTop - gap - edgePad;
    const desiredHeight = Math.min(300, curOpts.length * (curSize === 'sm' ? 38 : 44) + 14);
    const openUp = spaceBelow < Math.min(desiredHeight, 220) && spaceAbove > spaceBelow;

    const next: MenuCoords = openUp
      ? {
          left,
          width,
          bottom: Math.round(originBottom - rect.top + gap),
          maxHeight: Math.round(Math.max(96, Math.min(300, spaceAbove))),
          placement: 'top',
        }
      : {
          left,
          width,
          top: Math.round(rect.bottom - originTop + gap),
          maxHeight: Math.round(Math.max(96, Math.min(300, spaceBelow))),
          placement: 'bottom',
        };

    setCoords((prev) => {
      if (
        prev &&
        prev.left === next.left &&
        prev.width === next.width &&
        prev.top === next.top &&
        prev.bottom === next.bottom &&
        prev.maxHeight === next.maxHeight &&
        prev.placement === next.placement
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  useLayoutEffect(() => {
    if (dropdownsBlocked) {
      // Do not return keyboard focus to a control obscured by the driving screen.
      // Clearing the actual state (not only hiding the portal) prevents a stale menu on unlock.
      if (open) setOpen(false);
      if (triggerRef.current === document.activeElement) triggerRef.current?.blur();
    }
    if (!menuOpen) {
      didScrollOnOpenRef.current = false;
      setCoords((prev) => (prev === null ? prev : null));
      return;
    }
    computeCoords();
  }, [menuOpen, open, dropdownsBlocked, options.length, minMenuWidth, size, computeCoords]);

  useEffect(() => {
    if (!menuOpen || !coords || didScrollOnOpenRef.current) return;
    const menu = menuRef.current;
    const activeEl = menu?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (menu && activeEl) {
      didScrollOnOpenRef.current = true;
      const itemTop = activeEl.offsetTop;
      const itemBottom = itemTop + activeEl.offsetHeight;
      if (itemTop < menu.scrollTop) {
        menu.scrollTop = Math.max(0, itemTop - 6);
      } else if (itemBottom > menu.scrollTop + menu.clientHeight) {
        menu.scrollTop = itemBottom - menu.clientHeight + 6;
      }
    }
  }, [menuOpen, coords]);

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (latestPropsRef.current.dropdownsBlocked) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const { options: curOpts, value: curVal, onChange: curOnChange } = latestPropsRef.current;
        const enabledOpts = curOpts.filter((o) => !o.disabled);
        if (enabledOpts.length === 0) return;
        const curIdx = enabledOpts.findIndex((o) => o.value === curVal);
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx =
          curIdx === -1
            ? delta > 0
              ? 0
              : enabledOpts.length - 1
            : (curIdx + delta + enabledOpts.length) % enabledOpts.length;
        const nextOpt = enabledOpts[nextIdx];
        if (nextOpt) curOnChange(nextOpt.value);
      }
    };

    const handleViewportChange = (e: Event) => {
      const target = e.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      computeCoords();
    };

    window.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [menuOpen, computeCoords]);

  const triggerSizeClass =
    size === 'sm'
      ? 'min-h-[36px] px-3 text-xs rounded-lg'
      : 'min-h-[42px] px-3.5 text-xs rounded-xl';

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={menuOpen}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        disabled={dropdownsBlocked}
        onClick={() => { if (!dropdownsBlocked) setOpen((prev) => !prev); }}
        className={`w-full bg-white dark:bg-[#22252D] border font-semibold text-zinc-900 dark:text-zinc-100 flex items-center justify-between gap-2.5 text-left car-transition cursor-pointer focus:outline-none ${triggerSizeClass} ${
          menuOpen
            ? 'border-zinc-400 dark:border-zinc-500 ring-2 ring-zinc-900/10 dark:ring-white/15'
            : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600'
        } ${className}`}
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          {selectedOption?.prefix && (
            <span className="font-mono-tabular font-bold text-zinc-700 dark:text-zinc-200 shrink-0">
              {selectedOption.prefix}
            </span>
          )}
          <span className="truncate">{selectedOption?.label ?? ''}</span>
          {selectedOption?.meta && (
            <span className="font-mono-tabular text-[11px] font-medium text-zinc-400 dark:text-zinc-500 shrink-0">
              {selectedOption.meta}
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform duration-150 ${
            menuOpen ? 'rotate-180 text-zinc-700 dark:text-zinc-200' : ''
          }`}
        />
      </button>

      {menuOpen &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              position: dropdownHostEl ? 'absolute' : 'fixed',
              left: `${coords.left}px`,
              width: `${coords.width}px`,
              ...(coords.top !== undefined ? { top: `${coords.top}px` } : {}),
              ...(coords.bottom !== undefined ? { bottom: `${coords.bottom}px` } : {}),
              maxHeight: `${coords.maxHeight}px`,
            }}
            className="pointer-events-auto z-[80] overflow-y-auto car-scroll rounded-2xl bg-white dark:bg-[#262932] border border-zinc-200 dark:border-zinc-700 shadow-2xl shadow-black/20 dark:shadow-black/55 p-1.5 space-y-0.5"
          >
            {options.map((opt) => {
              const selected = opt.value === value;
              const isDisabled = Boolean(opt.disabled);
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  role="option"
                  disabled={isDisabled}
                  aria-selected={selected}
                  onClick={() => {
                    if (isDisabled || latestPropsRef.current.dropdownsBlocked) return;
                    onChange(opt.value);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                  className={`w-full rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors ${
                    size === 'sm' ? 'min-h-[38px] px-2.5 py-1.5 text-xs' : 'min-h-[42px] px-3 py-2 text-xs'
                  } ${
                    isDisabled
                      ? 'text-zinc-400 dark:text-zinc-500 opacity-60 cursor-not-allowed font-medium'
                      : selected
                      ? 'bg-zinc-100 dark:bg-[#333742] text-zinc-900 dark:text-white font-semibold cursor-pointer'
                      : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100/70 dark:hover:bg-zinc-700/50 font-medium cursor-pointer'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0 flex-1">
                    {opt.prefix !== undefined && (
                      <span
                        className={`w-7 text-center font-mono-tabular font-bold shrink-0 ${
                          selected
                            ? 'text-[var(--accent-color)]'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {opt.prefix}
                      </span>
                    )}
                    <span className="truncate">{opt.label}</span>
                  </span>
                  <span className="flex items-center gap-2 shrink-0">
                    {opt.meta && (
                      <span className="font-mono-tabular text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                        {opt.meta}
                      </span>
                    )}
                    <Check
                      className={`w-4 h-4 shrink-0 ${
                        selected ? 'text-[var(--accent-color)] opacity-100' : 'opacity-0'
                      }`}
                    />
                  </span>
                </button>
              );
            })}
          </div>,
          dropdownHostEl ?? document.body,
        )}
    </>
  );
}
