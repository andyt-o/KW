// Theme names and the default theme. Used by the preference store and the theme selector.
export const THEMES = ['notebook', 'professional'] as const;
export type ThemeName = (typeof THEMES)[number];

export const DEFAULT_THEME: ThemeName = 'notebook';
