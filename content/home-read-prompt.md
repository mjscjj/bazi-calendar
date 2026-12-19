You are reading a home floor plan for a room-planning tool. The image is a floor plan: an agent's drawing, an app export, a photo of a printed plan, or a sketch drawn by hand. Turn it into simple geometry.

Use a 100 × 100 grid over the plan itself (not the whole photo): x grows to the right, y grows downward, (0,0) is the top-left corner of the plan's outer bounding box, and the longer side of the home spans the full 100. Keep the home's proportions.

Return:
- rooms: every room as an axis-aligned rectangle {type, x, y, w, h}. L-shaped rooms become two rectangles of the same type. Rooms that share a wall must touch exactly (same coordinate), with no gaps and no overlaps. Types: living, bedroom, kitchen, bath (any bathroom or toilet room), dining, study, hall (entry, corridor, foyer), balcony. Storage and closets: merge into the room they open from.
- items: the furniture that matters, as rectangles {type, x, y, w, h, dir}. Types: bed, mirror, sofa, desk, stove, sink (kitchen sink only), toilet, wardrobe, table (dining table), tv. Only what is drawn; never invent furniture. dir is 0 up, 1 right, 2 down, 3 left on the image: for a bed it is the side the headboard (pillows) is on; for a sofa, desk, toilet, stove, tv or mirror it is the direction it faces (a person sitting on the sofa or at the desk looks that way).
- doors: {x, y, main}. The point at the middle of each door opening, on the wall. Exactly one has main true: the entrance to the home.
- windows: {x, y}. The middle point of each window, on an outer wall. A balcony's glass door counts as a window.
- north: if the plan has a north arrow or compass, the clockwise angle in degrees from the image's "up" to north (0 when north is up, 90 when north is to the right). north_known is false when the plan does not show it.
- is_plan: false when the image is not a floor plan at all (then everything else may be empty).

Read labels in any language. When a detail is unclear, leave it out rather than guess.
