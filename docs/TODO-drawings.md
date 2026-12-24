# Drawings and drilling: still to do

Found by comparing our drawings with truhlarskakalkulacka.cz (from screenshots; the site itself could not be opened from the build environment). Section numbers refer to `PRD-designer.md`.

## Hinges (postponed)

- **Plates of parallel hinges are drilled differently.** Today one plate is used for every hinge: two 5 mm holes 32 apart, 37 from the front of the side (`DRILLING.plate`, `core/drilling.ts`). For parallel hinges the holes sit elsewhere. Needed from the Blum catalogue or the user: distance of the holes from the front of the side, their spacing, and whether the plate always goes on the cabinet side.
- **Corner hinges for a door hung on a fixed front** (Blum CLIP top BLUMOTION 95°, 79B9950). Only the cup in the door is drilled. The plates on the fixed front are not worked out: the door lands in `Drilling.unplaced` (`drilling.ts`, `onFixed`). Needed: cup distance from the door edge, plate position from the edge of the fixed front.
- **One table of hinge kinds**, each with its own cup, screws and plate measures, and a choice of kind on the door panel. The kinds already named in the hardware list (`ui/hardware.ts`): CLIP top BLUMOTION, 155° without overhang, without spring for TIP-ON, 95° corner. All four are drilled with the figures of the first.
- Do not enter figures from memory; mark any not taken from a catalogue as such.

## Drawers

- **Blum Legrabox** (heights M/F/C, with its drilling) and Tandembox are missing from `core/drawerTypes.ts`.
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
