import type { AppearanceSettings } from '../types/music';

export type UiThemeColor = 'auto' | 'pink' | 'sky' | 'violet' | 'emerald' | 'amber';
export type ResolvedUiColor = 'pink' | 'sky' | 'violet' | 'emerald' | 'amber';

export interface UiThemeColorOption {
  id: UiThemeColor;
  label: string;
  swatchHex: string;
}

export const UI_THEME_COLOR_OPTIONS: UiThemeColorOption[] = [
  { id: 'auto', label: 'Tự động', swatchHex: '' },
  { id: 'pink', label: 'Hồng phấn', swatchHex: '#ec4899' },
  { id: 'sky', label: 'Xanh dương', swatchHex: '#0284c7' },
  { id: 'violet', label: 'Tím pastel', swatchHex: '#7c3aed' },
  { id: 'emerald', label: 'Xanh ngọc', swatchHex: '#059669' },
  { id: 'amber', label: 'Hổ phách', swatchHex: '#d97706' },
];

export function isValidUiThemeColor(value: unknown): value is UiThemeColor {
  return (
    value === 'auto' ||
    value === 'pink' ||
    value === 'sky' ||
    value === 'violet' ||
    value === 'emerald' ||
    value === 'amber'
  );
}

export function resolveUiColor(appearance?: AppearanceSettings | null): ResolvedUiColor {
  const chosen = appearance?.uiThemeColor;
  if (chosen && chosen !== 'auto' && isValidUiThemeColor(chosen)) {
    return chosen;
  }
  return (appearance?.playButtonStyle || 'cat-paw') === 'cat-paw' ? 'pink' : 'sky';
}

export interface UiThemePalette {
  id: ResolvedUiColor;
  accentHex: string;
  accentShadowRgba: string;
  appShell: string;
  brandBtn: string;
  tickerText: string;
  navTabActive: string;
  navTabIdle: string;
  castBtnActive: string;
  castBtnIdle: string;
  castIcon: string;
  toolbarBtnOpen: string;
  toolbarBtnIdle: string;
  toolbarIcon: string;
  chevronOpen: string;
  chevronIdle: string;
  menuItemActive: string;
  menuItemIdle: string;
  menuIconActive: string;
  menuIconIdle: string;
  speakerBtnActive: string;
  speakerBtnBluetooth: string;
  speakerBtnIdle: string;
  speakerIcon: string;
  speakerIconMuted: string;
  speakerPopoverToggle: string;
  heading: string;
  titleActive: string;
  subtitle: string;
  muted: string;
  timeText: string;
  ctrlActive: string;
  ctrlIdle: string;
  favIdle: string;
  solidBtn: string;
  progressBar: string;
  seekbarTrack: string;
  seekbarFill: string;
  miniDiscProgress: string;
  miniWaveActive: string;
  subTabActive: string;
  subTabIdle: string;
  chipActive: string;
  chipIdle: string;
  rowActiveBg: string;
  rowHoverBg: string;
  searchIcon: string;
  searchInput: string;
  sortBtnOpen: string;
  sortBtnIdle: string;
  sortMenuItemActive: string;
  sortMenuItemIdle: string;
  folderCardSelected: string;
  folderCardIdle: string;
  folderTabSelected: string;
  folderBorderSelected: string;
  folderBadgeSelected: string;
  folderTitleSelected: string;
  folderStripHeaderTab: string;
  folderStripHeaderBorder: string;
  scanTextStrong: string;
  scanTextSub: string;
  accentLink: string;
  accentText: string;
  karaokeBox: string;
  karaokeWord: string;
  karaokeWordClip: string;
  bottomTabIndicator: string;
  bottomTabActive: string;
  bottomTabIdle: string;
  tableHeader: string;
  emptyIcon: string;
  swatchRing: string;
}

const PALETTES: Record<ResolvedUiColor, UiThemePalette> = {
  pink: {
    id: 'pink',
    accentHex: '#db2777',
    accentShadowRgba: 'rgba(219, 39, 119, 0.35)',
    appShell: 'text-pink-900 bg-gradient-to-br from-rose-50/70 via-white to-pink-50/70',
    brandBtn: 'text-pink-800 hover:text-pink-600',
    tickerText: 'text-pink-700',
    navTabActive: 'bg-white/85 text-pink-700 shadow-xs border border-pink-200/75',
    navTabIdle: 'text-pink-800/70 hover:text-pink-900',
    castBtnActive: 'border border-pink-400/80 bg-pink-50/90 text-pink-700 shadow-xs',
    castBtnIdle: 'tnhac-glass-3d-sub text-pink-800/85 hover:text-pink-700',
    castIcon: 'text-pink-600',
    toolbarBtnOpen: 'border border-pink-500 bg-pink-50/90 text-pink-700',
    toolbarBtnIdle: 'tnhac-glass-3d-sub text-pink-800 hover:text-pink-700',
    toolbarIcon: 'text-pink-600',
    chevronOpen: 'rotate-180 text-pink-600',
    chevronIdle: 'text-pink-400',
    menuItemActive: 'bg-pink-50 text-pink-700 font-semibold',
    menuItemIdle: 'text-pink-900 hover:bg-pink-50/70',
    menuIconActive: 'text-pink-600',
    menuIconIdle: 'text-pink-400',
    speakerBtnActive: 'text-pink-700 bg-pink-50',
    speakerBtnBluetooth: 'text-pink-700 hover:bg-pink-50',
    speakerBtnIdle: 'text-pink-600 hover:text-pink-800 hover:bg-pink-50/85',
    speakerIcon: 'text-pink-600',
    speakerIconMuted: 'text-pink-600',
    speakerPopoverToggle: 'text-pink-600 hover:text-pink-800',
    heading: 'text-pink-800',
    titleActive: 'text-pink-700',
    subtitle: 'text-pink-700',
    muted: 'text-pink-700/80',
    timeText: 'text-pink-700 font-semibold',
    ctrlActive: 'text-pink-700 bg-pink-50 border border-pink-200/75 shadow-2xs',
    ctrlIdle: 'text-pink-700/75 hover:text-pink-900 hover:bg-pink-50/80',
    favIdle: 'text-pink-700/75 hover:text-rose-600 hover:bg-pink-50/80',
    solidBtn: 'bg-pink-600 hover:bg-pink-700',
    progressBar: 'bg-pink-500',
    seekbarTrack: 'bg-pink-100/90',
    seekbarFill: 'from-pink-400 via-pink-500 to-rose-500',
    miniDiscProgress: 'bg-pink-500/90',
    miniWaveActive: 'bg-pink-500',
    subTabActive: 'bg-white/90 text-pink-700 shadow-xs border border-pink-200/80',
    subTabIdle: 'text-pink-800/65 hover:text-pink-900',
    chipActive: 'border border-pink-400 bg-pink-50/95 text-pink-700 font-semibold',
    chipIdle: 'tnhac-glass-3d-sub text-pink-800/80 hover:text-pink-700',
    rowActiveBg: 'bg-pink-100/55',
    rowHoverBg: 'hover:bg-white/45',
    searchIcon: 'text-pink-500',
    searchInput: 'text-pink-800 placeholder:text-pink-400/80 focus:border-pink-500',
    sortBtnOpen: 'border border-pink-500 bg-pink-50/95 text-pink-700 shadow-xs',
    sortBtnIdle: 'tnhac-glass-3d-sub bg-white/85 text-pink-800 hover:text-pink-700',
    sortMenuItemActive: 'bg-pink-50 text-pink-700 font-semibold',
    sortMenuItemIdle: 'text-pink-800/80 hover:bg-pink-50/70 hover:text-pink-900',
    folderCardSelected: 'border border-pink-400 bg-pink-50/90 shadow-sm ring-1 ring-pink-300/60',
    folderCardIdle: 'tnhac-glass-3d-sub hover:border-pink-300',
    folderTabSelected: 'bg-pink-500 border-pink-500',
    folderBorderSelected: 'border-pink-500',
    folderBadgeSelected: 'bg-pink-600/90 text-white',
    folderTitleSelected: 'text-pink-700',
    folderStripHeaderTab: 'bg-pink-500',
    folderStripHeaderBorder: 'border-pink-500',
    scanTextStrong: 'text-pink-800',
    scanTextSub: 'text-pink-700/90',
    accentLink: 'text-pink-700',
    accentText: 'text-pink-600',
    karaokeBox: 'border-pink-300/85 bg-pink-400/25 shadow-[0_0_12px_rgba(244,114,182,0.5)]',
    karaokeWord: 'text-pink-300 drop-shadow-[0_1px_4px_rgba(244,114,182,0.55)]',
    karaokeWordClip: 'text-pink-300 drop-shadow-[0_1px_5px_rgba(244,114,182,0.65)]',
    bottomTabIndicator: 'bg-pink-500/90',
    bottomTabActive: 'text-pink-700 font-semibold',
    bottomTabIdle: 'text-pink-800/60',
    tableHeader: 'text-pink-800/80',
    emptyIcon: 'text-pink-300',
    swatchRing: 'border-pink-500 bg-pink-50 text-pink-700 font-semibold',
  },
  sky: {
    id: 'sky',
    accentHex: '#0284c7',
    accentShadowRgba: 'rgba(2, 132, 199, 0.35)',
    appShell: 'text-slate-900 bg-gradient-to-br from-sky-50/70 via-white to-indigo-50/70',
    brandBtn: 'text-slate-900 hover:text-sky-700',
    tickerText: 'text-sky-700',
    navTabActive: 'bg-white/85 text-sky-700 shadow-xs border border-white/80',
    navTabIdle: 'text-slate-600 hover:text-slate-900',
    castBtnActive: 'border border-sky-400/80 bg-sky-50/90 text-sky-700 shadow-xs',
    castBtnIdle: 'tnhac-glass-3d-sub text-slate-700 hover:text-sky-700',
    castIcon: 'text-sky-600',
    toolbarBtnOpen: 'border border-sky-500 bg-sky-50/90 text-sky-700',
    toolbarBtnIdle: 'tnhac-glass-3d-sub text-slate-700 hover:text-sky-700',
    toolbarIcon: 'text-sky-600',
    chevronOpen: 'rotate-180 text-sky-600',
    chevronIdle: 'text-slate-400',
    menuItemActive: 'bg-sky-50 text-sky-700 font-semibold',
    menuItemIdle: 'text-slate-700 hover:bg-slate-50',
    menuIconActive: 'text-sky-600',
    menuIconIdle: 'text-slate-400',
    speakerBtnActive: 'text-sky-700 bg-sky-50',
    speakerBtnBluetooth: 'text-sky-700 hover:bg-sky-50',
    speakerBtnIdle: 'text-slate-500 hover:text-slate-900 hover:bg-slate-100',
    speakerIcon: 'text-sky-600',
    speakerIconMuted: 'text-sky-700',
    speakerPopoverToggle: 'text-slate-500 hover:text-sky-700',
    heading: 'text-slate-900',
    titleActive: 'text-sky-700',
    subtitle: 'text-slate-600',
    muted: 'text-slate-500',
    timeText: 'text-slate-500',
    ctrlActive: 'text-sky-700 bg-sky-50 shadow-2xs',
    ctrlIdle: 'text-slate-500 hover:text-slate-900 hover:bg-slate-100',
    favIdle: 'text-slate-500 hover:text-rose-600 hover:bg-slate-100',
    solidBtn: 'bg-sky-600 hover:bg-sky-700',
    progressBar: 'bg-sky-600',
    seekbarTrack: 'bg-slate-200/90',
    seekbarFill: 'from-sky-400 via-sky-500 to-sky-600',
    miniDiscProgress: 'bg-sky-600/90',
    miniWaveActive: 'bg-sky-600',
    subTabActive: 'bg-white/90 text-sky-700 shadow-xs border border-white/85',
    subTabIdle: 'text-slate-600 hover:text-slate-900',
    chipActive: 'border border-sky-500 bg-sky-50/90 text-sky-700 font-semibold',
    chipIdle: 'tnhac-glass-3d-sub text-slate-700 hover:text-sky-700',
    rowActiveBg: 'bg-sky-100/55',
    rowHoverBg: 'hover:bg-white/45',
    searchIcon: 'text-slate-400',
    searchInput: 'text-slate-900 placeholder:text-slate-400 focus:border-sky-600',
    sortBtnOpen: 'border border-sky-500 bg-sky-50/95 text-sky-700 shadow-xs',
    sortBtnIdle: 'tnhac-glass-3d-sub bg-white/85 text-slate-800 hover:text-sky-700',
    sortMenuItemActive: 'bg-sky-50 text-sky-700 font-semibold',
    sortMenuItemIdle: 'text-slate-700 hover:bg-slate-100/90 hover:text-slate-950',
    folderCardSelected: 'border border-sky-500 bg-sky-50/85 shadow-sm ring-1 ring-sky-300/60',
    folderCardIdle: 'tnhac-glass-3d-sub hover:border-sky-300',
    folderTabSelected: 'bg-sky-500 border-sky-500',
    folderBorderSelected: 'border-sky-500',
    folderBadgeSelected: 'bg-sky-600/90 text-white',
    folderTitleSelected: 'text-sky-800',
    folderStripHeaderTab: 'bg-sky-500',
    folderStripHeaderBorder: 'border-sky-500',
    scanTextStrong: 'text-sky-900',
    scanTextSub: 'text-sky-700/90',
    accentLink: 'text-sky-700',
    accentText: 'text-sky-700',
    karaokeBox: 'border-sky-300/85 bg-sky-400/25 shadow-[0_0_12px_rgba(56,189,248,0.48)]',
    karaokeWord: 'text-sky-300 drop-shadow-[0_1px_4px_rgba(56,189,248,0.5)]',
    karaokeWordClip: 'text-sky-300 drop-shadow-[0_1px_5px_rgba(56,189,248,0.6)]',
    bottomTabIndicator: 'bg-sky-600/90',
    bottomTabActive: 'text-sky-700 font-semibold',
    bottomTabIdle: 'text-slate-500',
    tableHeader: 'text-slate-600',
    emptyIcon: 'text-slate-300',
    swatchRing: 'border-sky-600 bg-sky-50 text-sky-700 font-semibold',
  },
  violet: {
    id: 'violet',
    accentHex: '#7c3aed',
    accentShadowRgba: 'rgba(124, 58, 237, 0.35)',
    appShell: 'text-violet-950 bg-gradient-to-br from-violet-50/75 via-white to-fuchsia-50/70',
    brandBtn: 'text-violet-900 hover:text-violet-600',
    tickerText: 'text-violet-700',
    navTabActive: 'bg-white/85 text-violet-700 shadow-xs border border-violet-200/75',
    navTabIdle: 'text-violet-800/70 hover:text-violet-950',
    castBtnActive: 'border border-violet-400/80 bg-violet-50/90 text-violet-700 shadow-xs',
    castBtnIdle: 'tnhac-glass-3d-sub text-violet-800/85 hover:text-violet-700',
    castIcon: 'text-violet-600',
    toolbarBtnOpen: 'border border-violet-500 bg-violet-50/90 text-violet-700',
    toolbarBtnIdle: 'tnhac-glass-3d-sub text-violet-900 hover:text-violet-700',
    toolbarIcon: 'text-violet-600',
    chevronOpen: 'rotate-180 text-violet-600',
    chevronIdle: 'text-violet-400',
    menuItemActive: 'bg-violet-50 text-violet-700 font-semibold',
    menuItemIdle: 'text-violet-900 hover:bg-violet-50/70',
    menuIconActive: 'text-violet-600',
    menuIconIdle: 'text-violet-400',
    speakerBtnActive: 'text-violet-700 bg-violet-50',
    speakerBtnBluetooth: 'text-violet-700 hover:bg-violet-50',
    speakerBtnIdle: 'text-violet-600 hover:text-violet-900 hover:bg-violet-50/85',
    speakerIcon: 'text-violet-600',
    speakerIconMuted: 'text-violet-700',
    speakerPopoverToggle: 'text-violet-600 hover:text-violet-800',
    heading: 'text-violet-900',
    titleActive: 'text-violet-700',
    subtitle: 'text-violet-700',
    muted: 'text-violet-700/80',
    timeText: 'text-violet-700 font-semibold',
    ctrlActive: 'text-violet-700 bg-violet-50 border border-violet-200/75 shadow-2xs',
    ctrlIdle: 'text-violet-700/75 hover:text-violet-950 hover:bg-violet-50/80',
    favIdle: 'text-violet-700/75 hover:text-rose-600 hover:bg-violet-50/80',
    solidBtn: 'bg-violet-600 hover:bg-violet-700',
    progressBar: 'bg-violet-500',
    seekbarTrack: 'bg-violet-100/90',
    seekbarFill: 'from-violet-400 via-violet-500 to-purple-600',
    miniDiscProgress: 'bg-violet-500/90',
    miniWaveActive: 'bg-violet-600',
    subTabActive: 'bg-white/90 text-violet-700 shadow-xs border border-violet-200/80',
    subTabIdle: 'text-violet-800/65 hover:text-violet-950',
    chipActive: 'border border-violet-400 bg-violet-50/95 text-violet-700 font-semibold',
    chipIdle: 'tnhac-glass-3d-sub text-violet-800/80 hover:text-violet-700',
    rowActiveBg: 'bg-violet-100/55',
    rowHoverBg: 'hover:bg-white/45',
    searchIcon: 'text-violet-500',
    searchInput: 'text-violet-900 placeholder:text-violet-400/80 focus:border-violet-500',
    sortBtnOpen: 'border border-violet-500 bg-violet-50/95 text-violet-700 shadow-xs',
    sortBtnIdle: 'tnhac-glass-3d-sub bg-white/85 text-violet-900 hover:text-violet-700',
    sortMenuItemActive: 'bg-violet-50 text-violet-700 font-semibold',
    sortMenuItemIdle: 'text-violet-800/80 hover:bg-violet-50/70 hover:text-violet-950',
    folderCardSelected: 'border border-violet-400 bg-violet-50/90 shadow-sm ring-1 ring-violet-300/60',
    folderCardIdle: 'tnhac-glass-3d-sub hover:border-violet-300',
    folderTabSelected: 'bg-violet-500 border-violet-500',
    folderBorderSelected: 'border-violet-500',
    folderBadgeSelected: 'bg-violet-600/90 text-white',
    folderTitleSelected: 'text-violet-700',
    folderStripHeaderTab: 'bg-violet-500',
    folderStripHeaderBorder: 'border-violet-500',
    scanTextStrong: 'text-violet-900',
    scanTextSub: 'text-violet-700/90',
    accentLink: 'text-violet-700',
    accentText: 'text-violet-600',
    karaokeBox: 'border-violet-300/85 bg-violet-400/25 shadow-[0_0_12px_rgba(167,139,250,0.5)]',
    karaokeWord: 'text-violet-300 drop-shadow-[0_1px_4px_rgba(167,139,250,0.55)]',
    karaokeWordClip: 'text-violet-300 drop-shadow-[0_1px_5px_rgba(167,139,250,0.65)]',
    bottomTabIndicator: 'bg-violet-500/90',
    bottomTabActive: 'text-violet-700 font-semibold',
    bottomTabIdle: 'text-violet-800/60',
    tableHeader: 'text-violet-800/80',
    emptyIcon: 'text-violet-300',
    swatchRing: 'border-violet-500 bg-violet-50 text-violet-700 font-semibold',
  },
  emerald: {
    id: 'emerald',
    accentHex: '#059669',
    accentShadowRgba: 'rgba(5, 150, 105, 0.35)',
    appShell: 'text-emerald-950 bg-gradient-to-br from-emerald-50/75 via-white to-teal-50/70',
    brandBtn: 'text-emerald-900 hover:text-emerald-600',
    tickerText: 'text-emerald-700',
    navTabActive: 'bg-white/85 text-emerald-700 shadow-xs border border-emerald-200/75',
    navTabIdle: 'text-emerald-800/70 hover:text-emerald-950',
    castBtnActive: 'border border-emerald-400/80 bg-emerald-50/90 text-emerald-700 shadow-xs',
    castBtnIdle: 'tnhac-glass-3d-sub text-emerald-800/85 hover:text-emerald-700',
    castIcon: 'text-emerald-600',
    toolbarBtnOpen: 'border border-emerald-500 bg-emerald-50/90 text-emerald-700',
    toolbarBtnIdle: 'tnhac-glass-3d-sub text-emerald-900 hover:text-emerald-700',
    toolbarIcon: 'text-emerald-600',
    chevronOpen: 'rotate-180 text-emerald-600',
    chevronIdle: 'text-emerald-400',
    menuItemActive: 'bg-emerald-50 text-emerald-700 font-semibold',
    menuItemIdle: 'text-emerald-900 hover:bg-emerald-50/70',
    menuIconActive: 'text-emerald-600',
    menuIconIdle: 'text-emerald-400',
    speakerBtnActive: 'text-emerald-700 bg-emerald-50',
    speakerBtnBluetooth: 'text-emerald-700 hover:bg-emerald-50',
    speakerBtnIdle: 'text-emerald-600 hover:text-emerald-900 hover:bg-emerald-50/85',
    speakerIcon: 'text-emerald-600',
    speakerIconMuted: 'text-emerald-700',
    speakerPopoverToggle: 'text-emerald-600 hover:text-emerald-800',
    heading: 'text-emerald-900',
    titleActive: 'text-emerald-700',
    subtitle: 'text-emerald-700',
    muted: 'text-emerald-700/80',
    timeText: 'text-emerald-700 font-semibold',
    ctrlActive: 'text-emerald-700 bg-emerald-50 border border-emerald-200/75 shadow-2xs',
    ctrlIdle: 'text-emerald-700/75 hover:text-emerald-950 hover:bg-emerald-50/80',
    favIdle: 'text-emerald-700/75 hover:text-rose-600 hover:bg-emerald-50/80',
    solidBtn: 'bg-emerald-600 hover:bg-emerald-700',
    progressBar: 'bg-emerald-500',
    seekbarTrack: 'bg-emerald-100/90',
    seekbarFill: 'from-emerald-400 via-emerald-500 to-teal-600',
    miniDiscProgress: 'bg-emerald-500/90',
    miniWaveActive: 'bg-emerald-600',
    subTabActive: 'bg-white/90 text-emerald-700 shadow-xs border border-emerald-200/80',
    subTabIdle: 'text-emerald-800/65 hover:text-emerald-950',
    chipActive: 'border border-emerald-400 bg-emerald-50/95 text-emerald-700 font-semibold',
    chipIdle: 'tnhac-glass-3d-sub text-emerald-800/80 hover:text-emerald-700',
    rowActiveBg: 'bg-emerald-100/55',
    rowHoverBg: 'hover:bg-white/45',
    searchIcon: 'text-emerald-500',
    searchInput: 'text-emerald-900 placeholder:text-emerald-400/80 focus:border-emerald-500',
    sortBtnOpen: 'border border-emerald-500 bg-emerald-50/95 text-emerald-700 shadow-xs',
    sortBtnIdle: 'tnhac-glass-3d-sub bg-white/85 text-emerald-900 hover:text-emerald-700',
    sortMenuItemActive: 'bg-emerald-50 text-emerald-700 font-semibold',
    sortMenuItemIdle: 'text-emerald-800/80 hover:bg-emerald-50/70 hover:text-emerald-950',
    folderCardSelected: 'border border-emerald-400 bg-emerald-50/90 shadow-sm ring-1 ring-emerald-300/60',
    folderCardIdle: 'tnhac-glass-3d-sub hover:border-emerald-300',
    folderTabSelected: 'bg-emerald-500 border-emerald-500',
    folderBorderSelected: 'border-emerald-500',
    folderBadgeSelected: 'bg-emerald-600/90 text-white',
    folderTitleSelected: 'text-emerald-700',
    folderStripHeaderTab: 'bg-emerald-500',
    folderStripHeaderBorder: 'border-emerald-500',
    scanTextStrong: 'text-emerald-900',
    scanTextSub: 'text-emerald-700/90',
    accentLink: 'text-emerald-700',
    accentText: 'text-emerald-600',
    karaokeBox: 'border-emerald-300/85 bg-emerald-400/25 shadow-[0_0_12px_rgba(52,211,153,0.5)]',
    karaokeWord: 'text-emerald-300 drop-shadow-[0_1px_4px_rgba(52,211,153,0.55)]',
    karaokeWordClip: 'text-emerald-300 drop-shadow-[0_1px_5px_rgba(52,211,153,0.65)]',
    bottomTabIndicator: 'bg-emerald-500/90',
    bottomTabActive: 'text-emerald-700 font-semibold',
    bottomTabIdle: 'text-emerald-800/60',
    tableHeader: 'text-emerald-800/80',
    emptyIcon: 'text-emerald-300',
    swatchRing: 'border-emerald-500 bg-emerald-50 text-emerald-700 font-semibold',
  },
  amber: {
    id: 'amber',
    accentHex: '#d97706',
    accentShadowRgba: 'rgba(217, 119, 6, 0.35)',
    appShell: 'text-amber-950 bg-gradient-to-br from-amber-50/75 via-white to-orange-50/70',
    brandBtn: 'text-amber-900 hover:text-amber-700',
    tickerText: 'text-amber-700',
    navTabActive: 'bg-white/85 text-amber-700 shadow-xs border border-amber-200/75',
    navTabIdle: 'text-amber-800/70 hover:text-amber-950',
    castBtnActive: 'border border-amber-400/80 bg-amber-50/90 text-amber-700 shadow-xs',
    castBtnIdle: 'tnhac-glass-3d-sub text-amber-800/85 hover:text-amber-700',
    castIcon: 'text-amber-600',
    toolbarBtnOpen: 'border border-amber-500 bg-amber-50/90 text-amber-700',
    toolbarBtnIdle: 'tnhac-glass-3d-sub text-amber-900 hover:text-amber-700',
    toolbarIcon: 'text-amber-600',
    chevronOpen: 'rotate-180 text-amber-600',
    chevronIdle: 'text-amber-400',
    menuItemActive: 'bg-amber-50 text-amber-700 font-semibold',
    menuItemIdle: 'text-amber-900 hover:bg-amber-50/70',
    menuIconActive: 'text-amber-600',
    menuIconIdle: 'text-amber-400',
    speakerBtnActive: 'text-amber-700 bg-amber-50',
    speakerBtnBluetooth: 'text-amber-700 hover:bg-amber-50',
    speakerBtnIdle: 'text-amber-600 hover:text-amber-900 hover:bg-amber-50/85',
    speakerIcon: 'text-amber-600',
    speakerIconMuted: 'text-amber-700',
    speakerPopoverToggle: 'text-amber-600 hover:text-amber-800',
    heading: 'text-amber-900',
    titleActive: 'text-amber-700',
    subtitle: 'text-amber-700',
    muted: 'text-amber-700/80',
    timeText: 'text-amber-700 font-semibold',
    ctrlActive: 'text-amber-700 bg-amber-50 border border-amber-200/75 shadow-2xs',
    ctrlIdle: 'text-amber-700/75 hover:text-amber-950 hover:bg-amber-50/80',
    favIdle: 'text-amber-700/75 hover:text-rose-600 hover:bg-amber-50/80',
    solidBtn: 'bg-amber-600 hover:bg-amber-700',
    progressBar: 'bg-amber-500',
    seekbarTrack: 'bg-amber-100/90',
    seekbarFill: 'from-amber-400 via-amber-500 to-orange-500',
    miniDiscProgress: 'bg-amber-500/90',
    miniWaveActive: 'bg-amber-600',
    subTabActive: 'bg-white/90 text-amber-700 shadow-xs border border-amber-200/80',
    subTabIdle: 'text-amber-800/65 hover:text-amber-950',
    chipActive: 'border border-amber-400 bg-amber-50/95 text-amber-700 font-semibold',
    chipIdle: 'tnhac-glass-3d-sub text-amber-800/80 hover:text-amber-700',
    rowActiveBg: 'bg-amber-100/55',
    rowHoverBg: 'hover:bg-white/45',
    searchIcon: 'text-amber-500',
    searchInput: 'text-amber-900 placeholder:text-amber-400/80 focus:border-amber-500',
    sortBtnOpen: 'border border-amber-500 bg-amber-50/95 text-amber-700 shadow-xs',
    sortBtnIdle: 'tnhac-glass-3d-sub bg-white/85 text-amber-900 hover:text-amber-700',
    sortMenuItemActive: 'bg-amber-50 text-amber-700 font-semibold',
    sortMenuItemIdle: 'text-amber-800/80 hover:bg-amber-50/70 hover:text-amber-950',
    folderCardSelected: 'border border-amber-400 bg-amber-50/90 shadow-sm ring-1 ring-amber-300/60',
    folderCardIdle: 'tnhac-glass-3d-sub hover:border-amber-300',
    folderTabSelected: 'bg-amber-500 border-amber-500',
    folderBorderSelected: 'border-amber-500',
    folderBadgeSelected: 'bg-amber-600/90 text-white',
    folderTitleSelected: 'text-amber-700',
    folderStripHeaderTab: 'bg-amber-500',
    folderStripHeaderBorder: 'border-amber-500',
    scanTextStrong: 'text-amber-900',
    scanTextSub: 'text-amber-700/90',
    accentLink: 'text-amber-700',
    accentText: 'text-amber-600',
    karaokeBox: 'border-amber-300/85 bg-amber-400/25 shadow-[0_0_12px_rgba(251,191,36,0.5)]',
    karaokeWord: 'text-amber-300 drop-shadow-[0_1px_4px_rgba(251,191,36,0.55)]',
    karaokeWordClip: 'text-amber-300 drop-shadow-[0_1px_5px_rgba(251,191,36,0.65)]',
    bottomTabIndicator: 'bg-amber-500/90',
    bottomTabActive: 'text-amber-700 font-semibold',
    bottomTabIdle: 'text-amber-800/60',
    tableHeader: 'text-amber-800/80',
    emptyIcon: 'text-amber-300',
    swatchRing: 'border-amber-500 bg-amber-50 text-amber-700 font-semibold',
  },
};

export function getUiThemePalette(color: ResolvedUiColor): UiThemePalette {
  return PALETTES[color] ?? PALETTES.pink;
}
