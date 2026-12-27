'use client';

import { useSyncExternalStore } from 'react';
import { Icon } from '@/components/icon';
import { StatusBadge } from '@/components/status-badge';

/** Some sizes differ between a phone and a laptop. */
function onResize(callback: () => void) {
  window.addEventListener('resize', callback);
  return () => window.removeEventListener('resize', callback);
}

/**
 * What globals.css says right now, so that this page can never be out of date. Inside
 * `within` a token may have another value than on the rest of the page.
 */
function useToken(name: string, within = ':root'): string {
  return useSyncExternalStore(
    onResize,
    () => getComputedStyle(document.querySelector(within)!).getPropertyValue(name).trim(),
    () => ''
  );
}

/** `--spacing-menu` as `232 px`. */
export function TokenValue({ name, within }: { name: string; within?: string }) {
  return useToken(name, within).replace(/(\d)(px|mm)$/, '$1 $2');
}

type Props = {
  /** Without `--color-`. */
  token: string;
  /** The colour that is seen on it, or behind it. */
  partner?: string;
  /** How clearly the two must differ: 4.5 for text, 3 for the border of a box. */
  needs: number;
};

/** The colour as `#2456e6` and how well its partner can be read on it. */
export function ColourValue({ token, partner = token, needs }: Props) {
  const colour = useToken(`--color-${token}`);
  const other = useToken(`--color-${partner}`);
  if (!colour) return <span className="block h-9" />;
  const rgb = toRgb(colour);
  const contrast = contrastOf(rgb, toRgb(other));
  return (
    <>
      <span className="block">
        #{rgb.map((part) => part.toString(16).padStart(2, '0')).join('')}
      </span>
      {partner === token ? (
        <span className="block">Nothing to read on it</span>
      ) : (
        <span className="flex flex-wrap items-center gap-x-1.5">
          {contrast.toFixed(1)} to 1 with {partner}
          {contrast >= needs ? (
            <span className="text-good">
              <Icon name="check" size={16} />
            </span>
          ) : (
            <StatusBadge tone="bad">Too low</StatusBadge>
          )}
        </span>
      )}
    </>
  );
}

/** Any colour the browser knows, also a mix of two. */
function toRgb(colour: string): number[] {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const drawing = canvas.getContext('2d')!;
  drawing.fillStyle = colour;
  drawing.fillRect(0, 0, 1, 1);
  return [...drawing.getImageData(0, 0, 1, 1).data.slice(0, 3)];
}

/** As WCAG 2 defines it: from 1 (the same) to 21 (black on white). */
function contrastOf(a: number[], b: number[]): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light! + 0.05) / (dark! + 0.05);
}

function luminance(rgb: number[]): number {
  const [r, g, b] = rgb.map((part) => {
    const share = part / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
