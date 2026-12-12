// Every colour, font size, radius and spacing lives here.
// Values from docs/design-spec.md (dark theme, app scale).
export const theme = {
  color: {
    scrim: 'rgba(0,0,0,0.7)',
    bg: '#000000',
    surface: '#111111',
    surfaceHigh: '#1A1A1A',
    border: '#242424',
    text: '#FFFFFF',
    textDim: 'rgba(255,255,255,0.6)',
    accent: '#FF93D9',
    accentText: '#000000',
    danger: '#FF6A6A',
    ok: '#74CA3B',
    gold: '#DDBB63',
    rec: '#FF6A6A',
  },
  radius: { sm: 8, md: 12, lg: 12, sheet: 24, pill: 999 },
  space: { xs: 4, sm: 8, md: 16, lg: 16, xl: 32, gap: 12 },
  font: {
    caption: 12, small: 13, body: 15, subtitle: 17, title: 24, hero: 34, countdown: 160,
  },
} as const;
