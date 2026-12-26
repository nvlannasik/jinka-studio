# User guide

The app starts in Indonesian. To follow this guide, choose **English** at the bottom left, under **Bahasa (Language)**. The app remembers it.

- [Safety](#safety)
- [The screen](#the-screen)
- [First cut](#first-cut)
- [Design](#design)
- [Material and layout](#material-and-layout)
- [Print and cut](#print-and-cut)
- [Blade, speed, and size](#blade-speed-and-size)
- [Files and shortcuts](#files-and-shortcuts)
- [Troubleshooting](#troubleshooting)

## Safety

- In an emergency, press **Offline/Pause** on the machine or switch off its power. **Cancel** in the app is slower: the machine still finishes what it has already received, usually a few seconds.
- After stopping halfway, reset the machine and connect again. The app cannot know where the head is.
- The machine does not report its position. What the app shows is counted. Do not push the head by hand while connected.
- Try new material, a new blade, or new settings on scrap first.
- Use sticker material with a backing sheet, or a cutting mat. Plain paper gets caught by the blade.

## The screen

| Place | What is there |
|---|---|
| Top | **New**, **Open**, **Save**, undo and redo, the **Material** or **3D machine** view, and **Connect machine** |
| Left | **Add picture** (also for SVG), **Add text**, **Add shape**, and the list of objects |
| Middle | The material as seen from the front of the machine. Zero is at the right front corner |
| Right | Settings in three tabs: **Objects**, **Material**, **Machine** |
| Bottom right | Length and time of the cut, and **Cut now** |

Magenta lines are cut. **Unit** at the bottom left switches between cm and mm. Fields that you type numbers in use the decimal sign of your browser, which can differ from the rest of the app. A question mark next to a heading explains that part.

## First cut

1. Load the material and put the pinch rollers down. The **3D machine** view shows where they should go.
2. Click **Connect machine** and choose `STM32 USB DEVICE`.
3. Move the head with the arrows to the right front corner of the material. **Step size** sets how far each step goes. The blade is always up here.
4. Click **Start cutting from here**.
5. Click **Test letter F**. It cuts a letter of 2 × 3 cm. Check the depth of the cut.
6. Add your design and set its size.
7. Click **Trace border**. The raised blade follows the border of the design, so you see whether it fits.
8. Click **Cut now**.

### While it cuts

The panel below the material shows how far the cut is and about how long it still takes. Lines that are already cut are strong, the rest is pale. The machine does not report its position, so all of this is calculated from the speed at **Speed on the panel**. Keep that number the same as on the machine. The design and the settings are locked until the cut ends.

### If the material gets stuck

1. Press **Offline/Pause** on the machine. This is the fastest way to stop.
2. Click **Cancel** in the app. It sends nothing more and tells the machine to lift the blade. A machine that is paused does not take that command, so the blade may still be down.
3. Take the material out. If the blade is still in it, switch the machine off first.
4. Press **Reset** on the machine and load the material again.
5. Click **Connect again** and set the start of the cut again.

### The Origin button

If you press Origin on the machine itself, click **I pressed Origin on the machine** so that the app counts from there.

## Design

### Objects

Drag an object to move it, a corner to resize it. Move the pointer just outside a corner until it becomes a curved arrow, then drag to turn. Hold Shift for steps of 15°.

Shift + click, or a box dragged over an empty area, selects several objects. They can be aligned to each other, or grouped with **Group**. The eye icon hides an object: it is then neither printed nor cut.

### Pictures

SVG files are cut along their own lines. **Outer edge only** cuts just around the whole drawing.

PNG, JPG, and WebP files are traced:

| Setting | Meaning |
|---|---|
| **What to cut** | The part that is not transparent, everything but the background color, or the dark part |
| **Sensitivity** | How much counts as part of the picture. Raise it when something is missing |
| **Outline** | How far around the picture the blade cuts |
| **Leave out specks below** | Specks smaller than this are not cut |

### Text

Choose a bundled font, upload a TTF or OTF file, or use one from the computer. **Lines to cut** sets what is cut: the letters, the letters and an outline, or only the outline.

## Material and layout

All of this is in the **Material** tab.

| Label | Meaning |
|---|---|
| **Kind of material** | Blade settings are remembered for each kind |
| **Material size** | Rolls, or sheets from A6 to A2 |
| **Margin** | Empty space between the edge of the material and the design |
| **Origin on the machine ruler** | Where zero is on the ruler of the machine. 9.5 cm unless you moved Origin |
| **Copies** | How many times the whole design is cut |
| **Sticker gap** | Distance between copies |
| **Pack tightly** | Arrange the objects so they use the least material |
| **Fill the sheet** | As many copies as fit |
| **Mirror the whole design** | Needed for heat transfer vinyl, which is cut from the back |
| **Weeding box around the design** | A box that makes the waste easier to peel off |

On a sheet, the last 1.5 cm or so may have left the rollers when it is cut, and can shift. The app shades that part. Leave it empty if you can.

After a cut on a roll, **Go on with the rest** moves the start past what was cut.

## Print and cut

Choose a sheet size first, then turn on **Print first, then cut along the print**. The app adds three + marks: right front, left front, and right back.

Pictures are printed as they are. Give text and shapes a color in the **Objects** tab. **Bleed** prints color slightly past the cut line, so a small error leaves no white edge.

### With a printer

This was not tested with a real printer yet. Start with one sheet.

1. Click **Print sheet**. In the print dialog choose scale 100%, not "fit to page", and the same paper size.
2. Load the sheet so that it lies as it does on the screen. It need not be perfectly straight.
3. Move the blade exactly above the + at the right front, then click **Record mark 1**. Use the smallest step at the end.
4. Click **Go to mark 2**, correct the last bit with the arrows, and record it. Do the same for mark 3.
5. Check the reported size and tilt. The size should be close to 100%.
6. Click **Trace border** to check, then **Cut now**.

### With a pen instead of a printer

1. Put a pen in the blade holder, and the right front corner of the sheet exactly at the start of the cut.
2. Click **Draw with pen**. It draws the marks, the design, and dashes where it will cut.
3. Wait until the machine stops, then change the pen for the blade.

If the sheet was **not** moved, one mark is enough:

4. Click **Go to mark 1**. Put the tip of the blade exactly in the middle of the +. The blade and the pen never sit in quite the same place, and this corrects for it.
5. Click **Record mark 1**, then **Sheet was not moved**.
6. Check with **Trace border**, then cut.

If you took the sheet out, record all three marks as in the steps for a printer.

### Use the rest of a sheet

1. After the cut, click **Use the rest of this sheet**. It hides what was cut and remembers that the marks are already there.
2. Add new objects and click **Pack tightly** in the **Material** tab, or drag them to an empty place yourself. Packing keeps away from everything that is hidden. **Fill the sheet** does the same with as many copies as fit, and each copy becomes an object of its own. The app warns when the weeding box would run over something hidden.
3. Draw or print them, then cut. With the pen, record the marks before drawing, so the new drawing follows the old marks.

Take care with a printer: stickers that are already cut can come off inside it.

## Blade, speed, and size

These are in the **Machine** tab.

| Label | Meaning | Default |
|---|---|---|
| **Blade offset** | Distance from the tip of the blade to its axis. Adjust it when corners come out round or with a tail | 0.25 mm |
| **Overcut** | How far the cut goes on past its start, so that shapes close | 1 mm |
| **Speed on the panel**, **Force on the panel** | Your note of what the panel of the machine says. Not sent. The speed is also used to estimate the time | |
| **Set speed and force from here** | Send speed and force from the app. Not proven yet that the machine obeys | |

For a pen, set offset and overcut to 0. Drawing a sheet with **Draw with pen** does this by itself.

To check the size, click **Test box 15 cm**, measure the box with a ruler, and fill in the result at **Size calibration** in the same tab.

## Files and shortcuts

| File | Use |
|---|---|
| `.jinka` | The whole project, with pictures and fonts. Machine settings are not in it |
| `.plt` | The HPGL commands, with **Download .plt**, for another program |
| `.svg` | The cut lines of a traced picture |

The last design is also saved in the browser by itself.

| Key (Ctrl on Windows and Linux) | Action |
|---|---|
| Cmd + Z, Cmd + Shift + Z | Undo, redo |
| Cmd + D | Duplicate |
| Cmd + G, Cmd + Shift + G | Group, ungroup |
| Cmd + A | Select everything |
| Arrows, Shift + arrows | Move the objects by 1 mm, 10 mm. Never moves the blade |
| Delete | Delete the objects |

## Troubleshooting

| Problem | What to do |
|---|---|
| The machine is not in the list | Use Chrome or Edge, and open the app from `localhost` or HTTPS. Check the cable, and close other programs that use the machine |
| **Cut now** is disabled | Read the message above it. Usually the machine is not connected, the design does not fit, or marks have to be recorded |
| The cut is shifted along the print | The marks were recorded with the blade beside the +. Click **Record again** and place the tip exactly in the middle |
| "Not on this sheet yet" | That object will be cut, but was not printed or drawn. Print or draw it first. Hide what is already cut with the eye icon |
| "The design has changed since the last print" | Print again, or undo the change |
| Sizes are off by the same percentage | Calibrate with **Test box 15 cm** |
| Corners are round or have a tail | Adjust **Blade offset** |
| Shapes do not close | Increase **Overcut** |
| The material shifts near the end of a sheet | It has left the rollers. Keep the last 1.5 cm empty |
| The position is wrong after stopping | Reset the machine, then connect again |
