import type { ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** For every <Modal>: iOS shows a modal in portrait only unless told
 * otherwise, which would flip a sideways phone back upright. */
export const ALL_ORIENTATIONS = ["portrait", "portrait-upside-down", "landscape-left", "landscape-right"] as const;

/** Same as tailwind's `cotto-dark`, the background of almost every screen. */
const SCREEN_BACKGROUND = "#2B1D14";

/**
 * Keeps screens clear of the notch / Dynamic Island and Android's side
 * navigation buttons when the phone is on its side (HANDOFF.md §63 group 7).
 * Zero in portrait, so nothing moves there. Applied once per navigator
 * (root and (app) stacks' contentStyle, the tabs' sceneStyle) instead of on
 * every screen; the tab bar pads itself.
 */
export function useSideInsets(): ViewStyle {
  const { left, right } = useSafeAreaInsets();
  return { paddingLeft: left, paddingRight: right, backgroundColor: SCREEN_BACKGROUND };
}
