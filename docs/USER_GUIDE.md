# User guide

The interface is in Indonesian. This guide writes each label as it is on the screen, followed by its meaning.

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

- In an emergency, press **Offline/Pause** on the machine or switch off its power. **Batalkan** (Cancel) in the app is slower: the machine still finishes what it has already received, usually a few seconds.
- After stopping halfway, reset the machine and connect again. The app cannot know where the head is.
- The machine does not report its position. What the app shows is counted. Do not push the head by hand while connected.
- Try new material, a new blade, or new settings on scrap first.
- Use sticker material with a backing sheet, or a cutting mat. Plain paper gets caught by the blade.

## The screen

| Place | What is there |
|---|---|
| Top | **Baru** new, **Buka** open, **Simpan** save, undo and redo, **Bahan** (material) or **Mesin 3D** view, **Hubungkan mesin** connect |
| Left | **Tambah gambar** add a picture or SVG, **Tambah teks** add text, **Tambah bentuk** add a shape, and the list of objects |
| Middle | The material as seen from the front of the machine. Zero is at the right front corner |
| Right | Settings in three tabs: **Objek** object, **Bahan** material, **Mesin** machine |
| Bottom right | Length and time of the cut, and **Potong sekarang** (Cut now) |

Magenta lines are cut. **Satuan** at the bottom left switches between cm and mm. A question mark next to a heading explains that part.

## First cut

1. Load the material and put the pinch rollers down. **Mesin 3D** shows where they should go.
2. Click **Hubungkan mesin** (Connect machine) and choose `STM32 USB DEVICE`.
3. Move the head with the arrows to the right front corner of the material. **Langkah geser** sets the size of each step. The blade is always up here.
4. Click **Mulai potong dari sini** (Start cutting from here).
5. Click **Tes huruf F** (Test letter F). It cuts a letter of 2 × 3 cm. Check the depth of the cut.
6. Add your design and set its size.
7. Click **Keliling desain** (Go around the design). The raised blade follows the border of the design, so you see whether it fits.
8. Click **Potong sekarang** (Cut now).

### While it cuts

The panel below the material shows how far the cut is and about how long it still takes. Lines that are already cut are strong, the rest is pale. The machine does not report its position, so all of this is calculated from the speed at **Kecepatan di panel** (Speed on the panel). Keep that number the same as on the machine. The design and the settings are locked until the cut ends.

### If the material gets stuck

1. Press **Offline/Pause** on the machine. This is the fastest way to stop.
2. Click **Batalkan** (Cancel) in the app. It sends nothing more and tells the machine to lift the blade. A machine that is paused does not take that command, so the blade may still be down.
3. Take the material out. If the blade is still in it, switch the machine off first.
4. Press **Reset** on the machine and load the material again.
5. Click **Hubungkan lagi** (Connect again) and set the start of the cut again.

### The Origin button

If you press Origin on the machine itself, click **Saya sudah tekan Origin di mesin** (I pressed Origin on the machine) so that the app counts from there.

## Design

### Objects

Drag an object to move it, a corner to resize it. Move the pointer just outside a corner until it becomes a curved arrow, then drag to turn. Hold Shift for steps of 15°.

Shift + click, or a box dragged over an empty area, selects several objects. They can be aligned to each other, or grouped with **Jadikan grup**. The eye icon hides an object: it is then neither printed nor cut.

### Pictures

SVG files are cut along their own lines. **Tepi luar saja** (Outer edge only) cuts just around the whole drawing.

PNG, JPG, and WebP files are traced:

| Setting | Meaning |
|---|---|
| **Yang dipotong** | What to cut: the part that is not transparent, everything but the background color, or the dark part |
| **Kepekaan** | Sensitivity |
| **Garis tepi** | Distance of the outline around the picture |
| **Buang bintik di bawah** | Leave out specks smaller than this |

### Text

Choose a bundled font, upload a TTF or OTF file, or use one from the computer. **Garis yang dipotong** sets what is cut: the letters, the letters and an outline, or only the outline.

## Material and layout

All of this is in the **Bahan** (Material) tab.

| Label | Meaning |
|---|---|
| **Jenis bahan** | Kind of material. Blade settings are remembered for each kind |
| **Ukuran bahan** | Size: rolls, or sheets from A6 to A2. *Tegak* is portrait, *rebah* is landscape |
| **Jarak dari tepi bahan** | Margin |
| **Origin di penggaris mesin** | Where zero is on the ruler of the machine. 9.5 cm unless you moved Origin |
| **Jumlah** | Number of copies |
| **Jarak antar-stiker** | Distance between copies |
| **Susun hemat** | Pack the objects so they use the least material |
| **Penuhi lembar** | Fill the sheet with copies |
| **Cermin seluruh desain** | Mirror everything. Needed for heat transfer vinyl (*polyflex*) |
| **Kotak weeding** | A box around the design that makes the waste easier to peel off |

On a sheet, the last 2 cm or so has already left the rollers when it is cut, and may shift. The app shades that part. Leave it empty if you can.

After a cut on a roll, **Lanjut di sisa bahan** (Go on with the rest) moves the start past what was cut.

## Print and cut

Choose a sheet size first, then turn on **Cetak dulu, lalu potong mengikuti cetakan** (Print first, then cut along the print). The app adds three + marks: right front, left front, and right back.

Pictures are printed as they are. Give text and shapes a color in the **Objek** tab. **Lebihan warna** (Bleed) prints color slightly past the cut line, so a small error leaves no white edge.

### With a printer

This was not tested with a real printer yet. Start with one sheet.

1. Click **Cetak lembar** (Print sheet). In the print dialog choose scale 100%, not "fit to page", and the same paper size.
2. Load the sheet so that it lies as it does on the screen. It need not be perfectly straight.
3. Move the blade exactly above the + at the right front, then click **Catat tanda 1** (Record mark 1). Use the smallest step at the end.
4. Click **Geser ke tanda 2** (Go to mark 2), correct the last bit with the arrows, and record it. Do the same for mark 3.
5. Check the reported size and tilt. The size should be close to 100%.
6. Click **Keliling desain** to check, then **Potong sekarang**.

### With a pen instead of a printer

1. Put a pen in the blade holder, and the right front corner of the sheet exactly at the start of the cut.
2. Click **Gambar dengan pulpen** (Draw with pen). It draws the marks, the design, and dashes where it will cut.
3. Wait until the machine stops, then change the pen for the blade.

If the sheet was **not** moved, one mark is enough:

4. Click **Geser ke tanda 1** (Go to mark 1). Put the tip of the blade exactly in the middle of the +. The blade and the pen never sit in quite the same place, and this corrects for it.
5. Click **Catat tanda 1**, then **Lembar tidak dipindah** (The sheet was not moved).
6. Check with **Keliling desain**, then cut.

If you took the sheet out, record all three marks as in the steps for a printer.

### Use the rest of a sheet

1. After the cut, click **Pakai sisa lembar ini** (Use the rest of this sheet). It hides what was cut and remembers that the marks are already there.
2. Add new objects in the empty places.
3. Draw or print them, then cut. With the pen, record the marks before drawing, so the new drawing follows the old marks.

Take care with a printer: stickers that are already cut can come off inside it.

## Blade, speed, and size

These are in the **Mesin** (Machine) tab.

| Label | Meaning | Default |
|---|---|---|
| **Offset pisau** | Distance from the tip of the blade to its axis. Adjust it when corners come out round or with a tail | 0.25 mm |
| **Overcut** | How far the cut goes on past its start, so that shapes close | 1 mm |
| **Kecepatan di panel**, **Tekanan di panel** | Your note of what the panel of the machine says. Not sent. The speed is also used to estimate the time | |
| **Atur kecepatan dan tekanan dari sini** | Send speed and force from the app. Not proven yet that the machine obeys | |

For a pen, set offset and overcut to 0. Drawing a sheet with **Gambar dengan pulpen** does this by itself.

To check the size, click **Tes kotak 15 cm** (Test box 15 cm), measure the box with a ruler, and fill in the result at **Kalibrasi ukuran** (Size calibration) under **Pengaturan mesin** (Machine settings).

## Files and shortcuts

| File | Use |
|---|---|
| `.jinka` | The whole project, with pictures and fonts. Machine settings are not in it |
| `.plt` | The HPGL commands, with **Unduh .plt** (Download .plt), for another program |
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
| **Potong sekarang** is disabled | Read the message above it. Usually the machine is not connected, the design does not fit, or marks have to be recorded |
| The cut is shifted along the print | The marks were recorded with the blade beside the +. Click **Catat ulang** (Record again) and place the tip exactly in the middle |
| "… belum ada di lembar ini" (not on this sheet yet) | That object will be cut, but was not printed or drawn. Print or draw it first. Hide what is already cut with the eye icon |
| "Desain berubah sejak terakhir dicetak" (changed since the last print) | Print again, or undo the change |
| Sizes are off by the same percentage | Calibrate with **Tes kotak 15 cm** |
| Corners are round or have a tail | Adjust **Offset pisau** |
| Shapes do not close | Increase **Overcut** |
| The material shifts near the end of a sheet | It has left the rollers. Keep the last 2 cm empty |
| The position is wrong after stopping | Reset the machine, then connect again |
