# ARIAL Style Audit (Phase 0)

## 1. Audited CSS Files
- `apps/remote-pwa/src/styles.css` — Primary compiled Tailwind + custom utility & component stylesheet for ARIAL Remote PWA.
- `apps/remote-pwa/src/welcome.css` — Welcome overlay animations (`.welcome-root`, `.welcome-aurora`, `.welcome-beam`, `.welcome-mark`).
- `dist/assets/index-BaUu-KaO.css` — Desktop Electron renderer stylesheet (includes Tailwind utilities, `.glass-panel`, `.micro-label`, `.btn-ice`, `.vh-*`, `.ob-*`).

## 2. Custom Properties (`:root` in `apps/remote-pwa/src/styles.css`)
- `color-scheme: dark`
- `--j-cyan: #00e5ff` (`--j-cyan-rgb: 0 229 255`)
- `--j-green: #00ffa3` (`--j-green-rgb: 0 255 163`)
- `--j-amber: #ffc700`

## 3. Audited Component & Utility Classes
- **Surfaces & Cards:**
  - `.glass-panel` (`border-radius: 20px; background: #ffffff09; border: 1px solid rgb(255 255 255 / .075)`)
  - `.sheet-panel` (`background: #0b1217; border-top: 1px solid rgb(255 255 255 / .09); border-radius: 24px 24px 0 0`)
  - `.sheet-grip` (modal drag handle)
  - Desktop Settings Cards: `p-8 rounded-[2rem] border border-white/5 bg-white/[0.015] shadow-inner space-y-6` and `p-5 bg-black/20 rounded-2xl border border-white/5`
- **Typography:**
  - `.micro-label` (monospace uppercase `11px`, `letter-spacing: 0.16em`, muted `#ffffff73`)
  - `.font-display` (`Barlow Condensed, Inter, sans-serif`)
  - `.font-mono` (`Söhne Mono, JetBrains Mono, monospace`)
- **Controls & Scrollbars:**
  - `.btn-ice` (high-contrast gradient pill CTA `linear-gradient(180deg,#f4fdff,#d4f1f8)` / dark `#06141a` text)
  - `.custom-scrollbar`, `.no-scrollbar`
  - Safe-area helpers: `.pt-safe`, `.pb-safe`
- **Palette & Icons:**
  - Existing custom SVG components in `apps/remote-pwa/src/components/Icons.tsx` (24×24 viewBox, `stroke="currentColor"`, `strokeWidth={1.9}`).

## 4. Breakpoints & Navigation Pattern
- **Breakpoints (mobile-first PWA):** base `<380px`, `min-[380px]:`, `sm: (640px)`, `md: (768px)`, `lg: (1024px)`.
- **Remote PWA Navigation:** `page` state in `App.tsx` (`home | chat | tasks | notes | note-editor | routines | notifications`) controlled via slide-out `Sidebar` drawer + top bar header controls + `SettingsDialog` modal.
- **Desktop Settings Navigation:** `[data-tour="settings-modal"]` with left tab column (`[data-tour="settings-tabs"]`) and right scrollable panel (`.custom-scrollbar`).
- **Build constraint noted:** `apps/remote-pwa/src/styles.css` is pre-compiled Tailwind CSS + polyfills (no Tailwind CLI step in `apps/remote-pwa/package.json`). All new UI classes either reuse existing classes in `styles.css` or define semantic classes in `styles.css` using `var(--j-cyan)`, `var(--j-green)`, `var(--j-amber)`, and existing `rgb(...)` surface tokens.
