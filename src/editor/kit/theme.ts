import { applyTheme, createTheme } from 'vernia-ui';

/** A black box with ivory print and one signal colour. Values and reasons: docs/design/quartzer.md. */
const theme = createTheme({
  accent: '#e85f30',
  onStyle: 'flat',
  greys: {
    panel: '#1b1b1a',
    input: '#0e0e0d',
    inputHover: '#151514',
    control: '#30302e',
    controlHover: '#3d3d3a',
    border: '#3a3a37',
  },
  text: { primary: '#ece8dc', muted: '#aaa79c', inert: '#7f7d74' },
  font: { family: "'Geist', system-ui, sans-serif", size: 11, weight: 500 },
  controlHeight: 18,
  radius: 0,
  padding: 7,
  gaps: { related: 5, control: 8, section: 14 },
});

export function installTheme(): void {
  applyTheme(document.documentElement, theme);
}
