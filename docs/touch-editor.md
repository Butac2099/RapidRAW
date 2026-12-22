# Photo editing on touch screens

The Android photo view uses TouchWorkspace with a coarse primary pointer and a viewport up to 800 × 1120 CSS pixels in either orientation. The same mounted viewer and panel rotate with CSS. Larger tablets, desktop and video keep their existing workspaces. This breakpoint is a viewport heuristic. Check display scaling and split screen on hardware.

## Interaction references

Reviewed the linked Open UI guides and sampled both recordings. No source media, code or runtime dependencies are included.

- [AgBr, shot 1878](https://github.com/21ar/open-ui/blob/main/guides/shots/1878/DESIGN.md) keeps the photograph in place while a moving selector changes the preview and highlights the current choice. In src/components/views/TouchWorkspace.tsx, useToneGesture locks direction after 9 CSS pixels. A vertical drag reveals the six choices over the image and highlights one every 36 pixels. Release leaves the chosen label visible. A horizontal drag adjusts the live value relative to its starting point. Editor.tsx hands multi-touch back to the viewer. Releasing commits one history step even after a pause.
- [Plasma, shot 2126](https://github.com/21ar/open-ui/blob/main/guides/shots/2126/DESIGN.md) reveals details above a dimmed, stationary screen. In TouchWorkspace, Tools opens a modal grid from the bottom or the right. The preview stays mounted. The short entrance in touch.css settles without bounce and respects reduced motion. Choosing a tool closes the grid and opens the existing panel. Backdrop click and Escape dismiss the grid.

## Regression checks

Use the React entry point with Chromium and simulated native IPC, photo and histogram data. Confirm contain fit and inspect both orientations at 390 × 844, 515 × 683, 687 × 910, 773 × 1024 and 800 × 1280. Check desktop at 1536 × 864. Test rotation, pinch, history and the Basic slider route. In Curves add two points, double tap one, undo, drag both ends, switch channels and use the labelled reset. Empty space must never clear a channel. Test mouse, touch and pen input separately.

Native Android WebView, actual RAW rendering, export output, physical stylus and fold transitions still require device testing.
