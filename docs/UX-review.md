# UI/UX review, 2026-11-29

Based on the code and a walk through the main flows in a 1400 × 1000 browser. Not checked: small screens, the English interface, drag gestures by hand, and nobody was watched using it.

## 1. Things that are wrong now

1. **Re-sending a design to the cut lists drops your choices.** Elements you unticked come back ticked, and materials changed per element on the Elements tab revert. The source is replaced whole.
2. **The same composition gets two names.** Listed as "Zestawienie 1", it arrives in the cut lists as "Zestawienie: bryła" from its own button, and as "Zestawienie: Zestawienie 1" from the ticked list. Two unnamed compositions look identical there.
3. **The box you edit from a composition is not named anywhere.** The banner says only that you edit a copy; the name field is hidden with the library.
4. **While editing such a box, the "Projekt" button swaps boxes.** It is already highlighted, and pressing it shows the library draft instead.
5. **The hardware on screen can differ from the printout.** The screen uses the default joint; the print window lets you pick another, which changes the confirmats and dowels, and forgets it on closing.
6. **The cut-list job is lost on reload**, with the choice of boards you cut yourself and the doubled strips. Designs and compositions survive. This was decided early on, when a job was one imported file.

## 2. Changing a box in a composition and in the library

Today a composition holds an independent copy. To change both you edit the placed copy, then open the library box and repeat the edit by hand. Duplicates inside the composition are separate too. The copy remembers which library box it came from, but nothing uses that.

Proposed, on the placed box:

- Under its name: "From the library: Szafa A", and whether the two differ.
- **Save to library**: replace the library box with this copy, or save as a new one.
- **Update from library**: replace this copy with the library box. Position, links and name stay.
- **Apply to the other copies** (n): the same for boxes that came from the same one.
- Before replacing, list what differs (size, material, handles, elements).

Replacing the whole box avoids merging two edits. To say *which* side changed, the copy also has to remember the box as it was when placed.

The alternative is live instances (edit once, every placing changes, "make unique" to break away). It is cleaner to use, but changes how compositions are stored, and old projects change when the library does. I recommend the explicit buttons.

Related gaps:

- No **Add to composition** on the design screen; you save, switch tab, open a dialog and pick.
- No way to set **material, handles, thickness or gaps for a whole composition**. Parameters link only width, height and depth, and Default settings reach only new boxes. A change of decor means opening every box.

## 3. Duplicates and look-alikes

| Where | Problem | Suggestion |
|---|---|---|
| Menu | "Ustawienia domyślne…" (new designs) and "Przywróć ustawienia domyślne" (resets cut-list settings, no confirmation, no undo) | Move the reset into the cut-list settings, name it for what it resets, add undo |
| Menu and import card | "Wyczyść sesję" and "Usuń wszystkie" do the same | Keep the one by the sources |
| Composition, left column | Cards "Zestawienia" and "Zestawienie"; "Usuń zestawienie" and "Usuń wszystko" both red | One card: a picker with rename, copy and delete; drop "Usuń wszystko" into it |
| Design screen | Drawing board and 3D view stacked, with two sets of view buttons ("Od przodu / Z boku" and "Przód / Bok") | One viewing area with tabs, or side by side on wide screens |
| Design screen | Elements list on the left and parts table below name things differently ("Bok 1, Bok 2" against "Bok × 2") | Keep both, but selecting in one should highlight the other, both ways |
| Results | "Zamówienie pasów", "Zamówienie wg płyt", "Dla hurtowni" are three views of one order | Say who each is for; consider "For the wholesaler" and "For me" as the top level |
| Results | Radio "Print for me / for the wholesaler" and the "For the wholesaler" tab switch each other | One print button for each audience |
| New box | Five start buttons in the library, four in "Add a box"; the names do not say what differs | One shared picker with a small picture and a line each |
| Two editors | A template box (sliders, no drawing board) and a custom box work quite differently; converting is one way | Say so in the picker; longer term, one editor |

## 4. Flows that take too much work

**Finding the main buttons.** "Utwórz listy cięcia" and "Rysunki do wydruku" sit under the 3D view and the tables, a screen or more down. Put them in a bar that stays in view, as "Generuj" does.

**Knowing the cut lists are out of date.** The job holds a snapshot. After editing a design nothing says so. Mark the source "changed since added" with a refresh button. Also warn when a box is in the job both alone and inside a composition, which orders it twice.

**Buying everything.** The cut-list page orders boards and banding but not hardware, though the designs know it. Add a hardware tab for the job.

**Cut lists page.** Import, a long element table, Generate, variants, options, print settings, then the results: results begin about 1200 px down. Collapse Import and Settings once generated, and move printing next to the results it prints.

**Saving.** Compositions save themselves; library boxes need "Zapisz", and opening another box asks to discard. Either autosave saved boxes (undo exists) or show an obvious "unsaved" mark by the name.

**Deleting.** Inconsistent: some ask, some undo, some neither way back. Deleting a library box or a composition cannot be undone. Use one rule: act at once, offer undo in the notice.

**Backup.** Everything lives in one browser, and the workspace file is deep in the menu. Show when it was last saved. The planned cloud storage would replace this.

## 5. Easier to use and view

- Double-click a box in the composition (front or top view) to edit it.
- Click a board in the 3D view to select it.
- Delete key removes the selection; arrow keys nudge it (1 mm, 10 mm with Shift).
- Show dimensions on the composition view: widths, heights, gaps to the wall and between boxes. Today there is a name and size per box.
- In the composition's right panel, hide the three "from parameter" menus until a parameter exists.
- Keep drawing options (joint, 32 mm grid, extra pin holes) with the project.
- Print only some sheets (one box, or only element sheets). A composition set can be 40 pages.
- Name generic materials earlier: "Płyta korpusowa" reaches the order unless a decor was chosen. Warn before ordering.

## Suggested order

1. The six faults in section 1 (small, except keeping the job).
2. Library ↔ composition buttons, and "Add to composition".
3. Material and handles for a whole composition.
4. Bar with the main actions; "changed since added" on sources.
5. Naming and menu clean-up from section 3.
6. Section 5, as wanted.
