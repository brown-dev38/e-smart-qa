# Sidebar Color Update — Notes

## What changed

Sidebar background retuned from the blue-leaning brand purple to the purple sampled
from the faculty logo, while keeping all sidebar text white.

| Token | Before | After |
| --- | --- | --- |
| `--color-sidebar` | `#7e57c2` | `#874ca0` |
| `--color-sidebar-raised` | `#7e57c2` | `#874ca0` |
| `--sidebar-background` | `#7e57c2` | `#874ca0` |
| `--color-sidebar-text` | `rgba(255, 255, 255, 0.78)` | unchanged |
| Menu item text / icons | white | unchanged |

## Where

- `app/globals.css` — `@theme inline` sidebar tokens (`--color-sidebar`,
  `--color-sidebar-raised`, `--sidebar-background`).
- `app/dashboard.css` — already consumes `var(--sidebar-background)` for
  `.qa-sidebar.ant-layout-sider`, so no markup changes were needed.
- `app/dashboard.tsx` — mobile drawer body already uses
  `background: var(--sidebar-background)`; it picks up the new color automatically.

## Color source

Logo purple was sampled from `public/logo.png` (emblem fill cluster ≈ `#874ca0`).
White text on `#874ca0` gives ≈ 5.9:1 contrast, which passes WCAG AA for normal text.

## Logo white circle

The sidebar logo now sits on a white circular plate so the emblem reads clearly on
the purple sidebar.

- `app/dashboard.css` — `.qa-brand-logo` gets `border-radius: 50%`,
  `background: #ffffff`, `padding: 6px`, and `overflow: hidden`;
  `.qa-brand-logo img` fills the content box with `object-fit: contain`.
- `app/dashboard.tsx` — image sizing switched from fixed `h-16 w-16` to
  `h-full w-full` so it fits inside the padded circle.
- Collapsed sidebar: `.qa-sidebar-content-collapsed .qa-brand-logo` shrinks the
  circle to 56px; the image scales with it.

