# Drawings and drilling: still to do

Found by comparing our drawings with truhlarskakalkulacka.cz (from screenshots; the site itself could not be opened from the build environment). Section numbers refer to `PRD-designer.md`.

## Hinges (postponed)

- **Plates of parallel hinges are drilled differently.** Today one plate is used for every hinge: two 5 mm holes 32 apart, 37 from the front of the side (`DRILLING.plate`, `core/drilling.ts`). For parallel hinges the holes sit elsewhere. Needed from the Blum catalogue or the user: distance of the holes from the front of the side, their spacing, and whether the plate always goes on the cabinet side.
- **Corner hinges for a door hung on a fixed front** (Blum CLIP top BLUMOTION 95°, 79B9950). Only the cup in the door is drilled. The plates on the fixed front are not worked out: the door lands in `Drilling.unplaced` (`drilling.ts`, `onFixed`). Needed: cup distance from the door edge, plate position from the edge of the fixed front.
- **One table of hinge kinds**, each with its own cup, screws and plate measures, and a choice of kind on the door panel. The kinds already named in the hardware list (`ui/hardware.ts`): CLIP top BLUMOTION, 155° without overhang, without spring for TIP-ON, 95° corner. All four are drilled with the figures of the first.
- Do not enter figures from memory; mark any not taken from a catalogue as such.

## Drawers

- **Blum Legrabox** (all variants, with its drilling) and Tandembox are missing from `core/drawerTypes.ts`. What is known, and what is not:
  - Read on blum.com (`/gb/en/products/boxsystems/legrabox/programme/`): drawer side heights N 66.5, M 90.5, K 128.5, C 177, F 241 mm; the design variants LEGRABOX pure and LEGRABOX free; the high fronted pull-out and inner (behind a door) forms; load classes 40 kg with nominal lengths 270-600 and 70 kg with 450-650. Internal cabinet depth is at least NL + 3 mm.
  - Catalogue 2024/2025, publications.blum.com/2024/catalogue/en/N/ (N is the printed page): standard cabinet N 200-201, M 202-205, K 206-209, pure 210-217, free 218-223, cabinet profile fixing positions 248. Chipboard screws Ø 4 x 15 mm and system screws Ø 6 x 14.5 mm. Fronts are fixed with EXPANDO, EXPANDO T (thin fronts) or screwed on.
  - Still to read from the planning drawings, per height and variant: space requirement in the cabinet, the sizes of the chipboard base and back, the front fixing holes, the base holes, and which runner screws go at which nominal length (page 248 lists the positions 19, 28, 37, 69, 197, 229, 243, 261, 293, 357 but the page text does not say which belong to which length). The numbers in the 2024 page images are a separate text layer and are not in the pictures; the 2022/23 edition has them in the pictures (`publications.blum.com/2022/catalogue/en/files/assets/common/page-html5-substrates/page0NNN_4.jpg`).
  - Dimensions already in `core/blum.ts` are MERIVOBOX only. Do not copy those to LEGRABOX.
- **Board-box runners** only get a line, no hole positions (`drilling.ts`, `drawers()`).
- **ULTRABOX back and base holes** are not worked out (only MERIVOBOX has them).
- **Usable height** of each drawer ("wysokość przechowywania") is not computed for Blum or REJS; the side view shows the outer height of the drawer box.
- **Minimum cabinet depth** for the chosen drawer system is not checked.

## Drawings

- **A template option** for drilling fronts ("Używam szablonu do wiercenia frontów").
- **Front and side drawn together** for hinges, as the calculator does; the card gives the side as a list.
- **Handleless version with Gola profiles**, also with internal drawers in the side view, drilling and PDF.
- **Order codes** for hardware in the hardware list.
- **Direct PDF/SVG/DXF output.** Today only the browser's print to PDF (CNC output is out of scope, section 2).
- **Tests and screen checks** for the drilling card and the side view; the print sheets have none.
