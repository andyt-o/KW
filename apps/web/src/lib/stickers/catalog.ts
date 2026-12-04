// Typed catalog of notebook-theme sticker artwork and labels. Used by Sticker.svelte and by any future sticker picker.
import type { MessageKey } from '../i18n/en';
import compassSrc from '../../assets/art/stickers/compass.webp';
import cameraSrc from '../../assets/art/stickers/camera.webp';
import heartPinSrc from '../../assets/art/stickers/heart-pin.webp';
import mountainSrc from '../../assets/art/stickers/mountain.webp';
import palmTreeSrc from '../../assets/art/stickers/palm-tree.webp';
import passportSrc from '../../assets/art/stickers/passport.webp';
import suitcaseSrc from '../../assets/art/stickers/suitcase.webp';
import sunSrc from '../../assets/art/stickers/sun.webp';
import ticketSrc from '../../assets/art/stickers/ticket.webp';

export interface StickerDefinition {
  src: string;
  labelKey: MessageKey;
}

export const STICKERS = {
  suitcase: { src: suitcaseSrc, labelKey: 'sticker.suitcase' },
  passport: { src: passportSrc, labelKey: 'sticker.passport' },
  camera: { src: cameraSrc, labelKey: 'sticker.camera' },
  ticket: { src: ticketSrc, labelKey: 'sticker.ticket' },
  compass: { src: compassSrc, labelKey: 'sticker.compass' },
  'palm-tree': { src: palmTreeSrc, labelKey: 'sticker.palm-tree' },
  mountain: { src: mountainSrc, labelKey: 'sticker.mountain' },
  sun: { src: sunSrc, labelKey: 'sticker.sun' },
  'heart-pin': { src: heartPinSrc, labelKey: 'sticker.heart-pin' },
} as const satisfies Record<string, StickerDefinition>;

export type StickerId = keyof typeof STICKERS;

export const STICKER_IDS = Object.keys(STICKERS) as StickerId[];
