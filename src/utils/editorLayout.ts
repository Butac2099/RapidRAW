export function photoEditorLayout(width: number, height: number) {
  if (width < 680 || (width <= 1024 && width <= height)) return 'compact';
  return width < 1400 ? 'wide' : 'full';
}
