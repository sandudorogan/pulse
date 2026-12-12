// Every colour, font size, radius and spacing lives here (tech spec 6, Look).
// Target feel: the Nibiru festival app. Adjust the tokens from its screens.
export const theme = {
  color: {
    bg: '#0B0B12',
    surface: '#16161F',
    surfaceHigh: '#20202C',
    border: '#2C2C3A',
    text: '#FFFFFF',
    textDim: '#A3A3B5',
    accent: '#B6FF3B',
    accentText: '#0B0B12',
    danger: '#FF4D5E',
    ok: '#3BFF9A',
    rec: '#FF2D55',
  },
  radius: { sm: 8, md: 14, lg: 22, pill: 999 },
  space: { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 },
  font: { small: 13, body: 16, title: 22, hero: 34, countdown: 140 },
} as const;
