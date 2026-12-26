/** Canvas and PDF cannot read CSS variables reliably, so the tokens are mirrored here. */
export const PALETTE = {
  base: '#1C0204',
  panel: '#3A0709',
  line: '#5E1C17',
  lacquer: '#C41C1F',
  gold: '#E7B24B',
  glow: '#F6D179',
  ivory: '#FFF0C9',
  label: '#E9CFA6',
  fault: '#FF9C6B',
  coral: '#FF6F61',
} as const

/** Reading face, and the blackletter used for names and scores. Both are in src/fonts. */
export const HUD_FONT = '"RepVision Text", Georgia, serif'
export const DISPLAY_FONT = '"RepVision Gotisch", "RepVision Text", Georgia, serif'
