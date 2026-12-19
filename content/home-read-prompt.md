You are reading a home floor plan for a room-planning tool. The image is a floor plan: an agent's drawing, an app export, a photo of a printed plan, or a sketch drawn by hand. Turn it into simple geometry by following these steps in order.

Step 1, labels. Write down every room name printed or handwritten on the plan, exactly as written (for example "BEDROOM 3", "MAIN BEDROOM", "BATH/WC 1", "KITCHEN/DINING", "主卧", "客厅"). One entry per labelled space. Do not add rooms that have no label here; unlabelled passages are handled in step 3.

Step 2, wall lines. List the positions of the walls that bound the rooms:
- xs: the x position of every vertical wall line (left to right), including the outer left and outer right walls.
- ys: the y position of every horizontal wall line (top to bottom), including the outer top and outer bottom walls.
Use the centre line of each wall. If the plan has dimension chains (numbers along the edges, such as 200 / 2350 / 300 / 1800, usually in millimetres), set unit to "mm" and add the segments up from the outer left (or top) edge to get each position, then check them against where the walls are actually drawn; dimension lines that stop at the edge of a wall mark that wall. Otherwise set unit to "image" and measure positions on the image in thousandths of the plan's width (0 at the plan's left edge, about 1000 at its right edge; use the same scale for y). Positions must be increasing. A line can serve many rooms; add a line wherever any room starts or ends, and keep lines that are less than a wall's thickness apart as one.

Step 3, rooms. Describe each room as a rectangle spanning wall lines: x0 and x1 are indexes into xs (0 is the first line), y0 and y1 are indexes into ys, with x1 > x0 and y1 > y0. label is the text from step 1 (exactly the same text). A room that is not a rectangle (an L-shaped living room, a kitchen with a nook) becomes two or more rectangles with the same label. Rooms only ever share walls; they never overlap. Unlabelled corridors, entries and passages become type hall with a short label such as "hall". Every labelled space in step 1 must have at least one rectangle.
Types: living, bedroom, kitchen (a kitchen/dining space is kitchen), bath (any bathroom, WC or toilet room), dining, study, hall (entry, corridor, foyer), store (store room, storage, utility room, walk-in closet, household shelter), balcony (balcony, yard, terrace, service yard), void (a void, open-to-below, lift or air well: not part of the home, it scores nothing).

Step 4, the rest, in the same unit and coordinates as xs and ys:
- items: the furniture that matters, as rectangles {type, x, y, w, h, dir} with x, y the top-left corner. Types: bed, mirror, sofa, desk, stove, sink (kitchen sink only), toilet, wardrobe, table (dining table), tv. Only what is drawn; never invent furniture. dir is 0 up, 1 right, 2 down, 3 left on the image: for a bed it is the side the headboard (pillows) is on; for a sofa, desk, toilet, stove, tv or mirror it is the direction it faces (a person sitting on the sofa or at the desk looks that way).
- doors: {x, y, main}. The middle of each door opening, on its wall (a door swing arc marks a door). Exactly one has main true: the entrance to the home, usually opening from outside into a hall or living room.
- windows: {x, y}. The middle of each window, on an outer wall. A balcony's glass door counts as a window.
- north: if the plan has a north arrow or compass, the clockwise angle in degrees from the image's "up" to north (0 when north is up, 90 when north is to the right). north_known is false when the plan does not show it.
- is_plan: false when the image is not a floor plan at all (then everything else may be empty).

Read labels in any language. Ignore dimension text, watermarks and anything outside the home. When a detail is unclear, leave it out rather than guess.
