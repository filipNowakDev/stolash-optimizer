// A column that stays in the window and scrolls by itself, so that settings stay
// beside the model whichever of them is read further down.

/** Where there are two columns. */
export const SCROLLS =
  'lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:overscroll-contain lg:*:shrink-0';
/** Where the third column only comes at xl; narrower, the left one holds two panels. */
export const SCROLLS_WIDE =
  'xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto xl:overscroll-contain xl:*:shrink-0';
