# Art prompts, first iteration

Evolution Run is a merge game about the history of life. Three creatures of the same kind merge into the next one, from a single cell to an alien. The map follows the same story, from the deep ocean to the coast, the land, cities and finally space.

Make the pieces in the order below. The style sheet comes first, because every later prompt attaches it as the reference, and that's what keeps the 35 creatures looking like one family. Paste the style brief before every prompt.

## The style brief

```
Art for a cute casual mobile puzzle game about evolution. Every creature is a soft, glossy, squishy slime-like toy: rounded shapes, a jelly-like translucent body with a bright highlight in the upper left, two big shiny eyes and a small happy mouth, short stubby limbs when it has limbs, thick dark outlines, flat cel shading with one soft shadow tone. Bright candy colours that change along the story: teals and blues in the sea, greens and yellows on land, warm oranges for mammals, skin tones and denim for humans, chrome and cyan for robots, purple and lime for aliens. Each creature is centred, seen from the front or three-quarter front, and fills most of a square frame. Transparent background; if transparency is impossible, use a flat pure white background with nothing else on it. No text, letters, numbers, logos, watermarks or signatures.
```

## 1. The style sheet (do this first)

```
A character lineup sheet of eight cute slime creatures standing in one row on a white background, all in exactly the same style, showing the story of evolution from left to right: a round single-cell slime with a visible nucleus, a jellyfish slime, a trilobite slime, a fish slime, a frog slime, a little dinosaur slime, a monkey slime, and a human slime in a T-shirt. Same size, same outline weight, same lighting on all of them.
```

Deliver it as `art/style-sheet.png`. If one creature looks off, ask again until the eight look like one family, because every other prompt is matched to this sheet.

## 2. The 35 creatures

The board is a square of 7 × 7. It opens with two rows of seven, and each habitat opens one more square, so 35 creatures fill it exactly. Numbers 4, 11, 19, 29, 32, 34 and 35 were added on 2026-12-06, and the pictures already made were renumbered to make room for them, so only those seven creatures and their seven habitats still need drawing.

One picture each, square, at least 1024 × 1024, transparent. Attach the style sheet and use this prompt, filling in the description:

```
One cute slime creature in exactly the same style as the attached sheet: [DESCRIPTION]. Centred, filling most of the square, transparent background, nothing else in the image.
```

Save them as `art/creatures/01.png` to `art/creatures/35.png`:

1. A tiny round single-cell slime with a nucleus and a few dots inside, pale teal.
2. Two cell slimes still joined in the middle, splitting in two and smiling at each other.
3. A cluster of six small cell slimes stuck together like a bunch of grapes.
4. A sea sponge slime, a soft porous vase shape with little holes, sunny yellow.
5. A jellyfish slime with a dome bell and four curly short tentacles, pink and translucent.
6. A sea worm slime, plump and segmented, with tiny bristles, coral red.
7. A trilobite slime with a segmented oval shell, three lobes and little antennae, sandy brown.
8. A nautilus slime peeking out of a spiral striped shell, cream and orange.
9. A sea scorpion slime with two small pincers and a paddle tail, purple.
10. An armoured fish slime with a bony helmet plate on its head, steel blue.
11. A small early shark slime with a round nose and a shy toothy smile, grey-blue.
12. A lobe-finned fish slime with chunky fleshy fins like little legs, olive green.
13. A fish slime crawling out of the water on its front fins, half wet, half on mud.
14. A frog-like early amphibian slime with a wide smile, bright green with spots.
15. A giant dragonfly slime with four shiny wings, emerald and gold.
16. A small lizard slime with a curled tail, the first reptile, orange-brown.
17. A sail-backed reptile slime with a tall fan on its back, rust red.
18. A small running dinosaur slime on two legs, lime green.
19. A long-necked sauropod dinosaur slime, huge and gentle, nibbling a leaf, mossy green.
20. A big tyrannosaur slime with tiny arms and a toothy but friendly grin, dark green.
21. A feathered raptor slime turning into a bird, with colourful feathers.
22. A tiny shrew-like early mammal slime with whiskers and big ears, light brown.
23. A lemur slime with huge round eyes and a ringed tail, grey and white.
24. A monkey slime holding a banana, warm brown.
25. A big friendly ape slime sitting with its long arms crossed, dark brown.
26. An early human-like slime walking upright for the first time, a little hairy.
27. A slime holding a chipped stone hand-axe, proud of its tool.
28. A slime holding a small torch with a friendly flame.
29. A farmer slime with a straw hat holding a bundle of wheat.
30. A modern human slime in a T-shirt and jeans, waving.
31. A cute round robot slime with a chrome body, a screen face and a small antenna.
32. A big friendly walking robot slime with chunky legs, orange and chrome, carrying the small robot on its shoulder.
33. A cute alien slime with three eyes on stalks and a tiny ray-gun, purple and lime.
34. The alien slime riding in a small glass-domed flying saucer, waving.
35. A glowing star-being slime made of soft light, with tiny stars floating around it, the last step of evolution.

## 3. The habitats on the map (one per creature)

Each creature unlocks a place on the map, which then produces resources. One picture each, at least 1024 × 1024, transparent, in an isometric view seen from above at an angle. Attach the style sheet:

```
A small isometric diorama tile for a cute casual game, in the same colourful, glossy, thick-outlined style as the attached sheet: [PLACE]. Seen from above at an angle, sitting on its own small round patch of ground or sea floor, no characters, transparent background.
```

Save them as `art/habitats/01.png` to `art/habitats/35.png`:

1. A glowing hydrothermal vent on the deep sea floor with bubbles.
2. A warm shallow pool with stromatolite mounds.
3. A soft mat of green algae on rocks.
4. A sponge garden on a rocky slope of the sea floor.
5. A field of tall sea pens and anemones.
6. A sandy burrow mound with tunnels.
7. A small coral reef.
8. A spiral shell garden on a rocky ledge.
9. A kelp forest.
10. A rocky reef with caves.
11. The open blue sea at the edge of a reef drop-off.
12. A river delta meeting the sea.
13. A muddy shore with footprints.
14. A swamp pond with lily pads.
15. A giant fern forest.
16. A sun-warmed rock with ferns.
17. A dry red desert with rocks.
18. A conifer forest clearing.
19. A lake shore with tall tree ferns and conifers.
20. A volcano with a lava stream.
21. A tall tree with a big nest.
22. A burrow under tree roots.
23. A tropical treetop canopy.
24. A banana grove.
25. A grassy savanna with an acacia tree.
26. A rock shelter under a cliff.
27. A stone workshop with tools.
28. A campfire with tents of hides.
29. A small farm with a wheat field and a thatched hut.
30. A small modern town with houses and a park.
31. A robot factory with gears and a conveyor belt.
32. A robot city with charging towers and glowing pipes.
33. A spaceport with a flying saucer landing pad.
34. A moon base in a crater with round domes.
35. A floating island in a colourful nebula with crystal trees.

## 4. The boards, one for each part of the story

The board's background changes as the player's best creature moves on, so the game feels like it travels from the sea floor to space. There are seven boards, each one used for a stretch of eras:

1. `deep-sea` (creatures 1 to 4): a dark blue deep sea floor with glowing specks and a faint vent glow at one edge.
2. `reef` (5 to 11): a bright shallow sea floor of light sand with sun ripples, shells and bits of coral at the edges.
3. `shore` (12 to 15): a wet muddy shore with shallow puddles, reeds and ferns at the edges.
4. `jungle` (16 to 21): a forest floor of soft moss and earth with ferns, roots and a few big footprints at the edges.
5. `savanna` (22 to 28): dry golden grass, flat stones and a few acacia shadows at the edges.
6. `town` (29 and 30): a sunny town square of light paving stones with flower beds at the edges.
7. `space` (31 to 35): the smooth metal floor of a space station, with lights and a window to the stars at the edges.

Each one comes in two shapes: `art/board/<name>.png` at least 1080 × 2340 (portrait, for phones) and `art/board/<name>-wide.png` at least 2560 × 1440 (landscape, for computers), no transparency. Attach the style sheet and the first board you made, so all seven match:

```
A top-down background for the play area of a cute casual puzzle game, in the same colourful style as the attached sheet and matching the attached board in light and detail: [BOARD], seen from directly above. The centre is plain and calm so game pieces can sit on it, and the details stay near the edges. No characters, no text.
```

For the wide one, add "a wide landscape picture" to the prompt.

## 5. The map

One very wide picture, `art/map/panorama.png`, at the widest shape the bot allows (3 to 1 or wider), no transparency:

```
One very wide panoramic side-view landscape for a cute casual game, in the same colourful style as the attached sheet, telling the story of life from left to right as one continuous scene: the deep dark ocean on the far left, then a bright shallow sea with a reef, a shore and swamp, a fern forest, a land of volcanoes and dinosaur-age trees, a green savanna, a modern town, a high-tech city with robots' factories, and on the far right a starry night sky with a spaceport. A winding path runs along the bottom from left to right, with 35 empty round clearings evenly spread along it. No characters, no buildings on the clearings, no text.
```

If the bot can only make shapes near square, make it in steps, attaching the last picture each time and asking it to extend the image to the right with the next part of the story, the left half identical to the right half of the attached image. Save them as `art/map/01.png`, `02.png` and so on.

## 6. The interface

All on a transparent background, in the style of the sheet, as glossy jelly buttons. Each square button is at least 512 × 512.

```
A single round glossy jelly game button in the same style as the attached sheet, [COLOUR], with a bold white [SYMBOL] drawn as a solid shape in the centre, not as a letter or emoji. Transparent background, nothing else.
```

- `art/ui/btn-ok.png`: green, a tick.
- `art/ui/btn-close.png`: red, a cross.
- `art/ui/btn-menu.png`: yellow, three horizontal bars.
- `art/ui/btn-map.png`: teal, a folded map.
- `art/ui/btn-play.png`: yellow, a play triangle.
- `art/ui/btn-sound.png`: blue, a speaker.
- `art/ui/btn-music.png`: blue, two joined music notes.
- `art/ui/btn-restart.png`: blue, a circular arrow.

Plus these resource icons, each at least 256 × 256, square and transparent:

- `art/ui/icon-dna.png`: a small DNA helix, the game's rare currency.
- `art/ui/icon-food.png`: a juicy berry.
- `art/ui/icon-energy.png`: a lightning bolt.
- `art/ui/icon-knowledge.png`: a glowing light bulb.

The window frame, `art/ui/window.png`, at least 1024 × 1024, transparent:

```
An empty rounded window frame for a cute casual game, in the same glossy jelly style as the attached sheet: a thick soft aqua jelly border with a highlight, a pale cream inside, and an empty title bar across the top. No text, transparent background.
```

## 7. The guide

`art/ui/guide.png`, at least 1024 × 1024, transparent. This is the friendly character who explains the game in the tutorial. It's a wise old sea turtle, chosen because turtles have lived through most of this story.

```
A friendly wise old sea turtle slime character in the same style as the attached sheet, wearing small round glasses and holding a little pointer stick, smiling and pointing to the side as if explaining something. Transparent background.
```

## 8. Logo and icon

- `art/ui/logo.png`, at least 2048 × 1024, transparent: the words "Evolution Run" in a chunky, bubbly, glossy jelly lettering, with a tiny cell slime sitting on the E and a tiny alien slime on the n. This is the only prompt that asks for text.
- `art/ui/app-icon.png`, at least 1024 × 1024, no transparency: the single-cell slime from creature 1 looking up at a tiny alien slime, on a teal circle. No text.

## 9. Everything else the game needs

This is the complete list of the remaining pieces, so nothing else should be needed for the first playable version. Attach the style sheet to every one, and keep the transparent background unless a piece says otherwise. Sounds and music aren't on this list, because I make them from free recorded instruments and in code.

### Pieces on the board

- `art/board/cell.png`, at least 512 × 512: one empty board square, a soft rounded square of clear jelly, slightly darker at the edges, so the board shows through it. The game tints it for each era.
- `art/board/cell-locked.png`, at least 512 × 512: the same square, covered by a cloudy, frosted jelly bubble with a tiny padlock shape inside, for a square that hasn't opened yet.
- `art/board/pocket.png`, at least 512 × 512: the holder beside the board that keeps one spare piece, a round clam shell lying open and empty.
- `art/board/meteor.png`, at least 1024 × 1024: a cute small meteor with a happy face and a short fiery tail. Dropped on a square, it clears whatever is there.
- `art/board/mutation.png`, at least 1024 × 1024: a sparkling, spinning DNA star with a happy face. Dropped on a creature, it turns it into the next one.

### Effects

- `art/fx/pop.png`, at least 1024 × 1024: a burst of glossy jelly drops and little stars flying outwards from the centre, for a merge.
- `art/fx/bubbles.png`, at least 512 × 512: a few round see-through bubbles of different sizes, for rising bubbles in the sea eras.
- `art/fx/rays.png`, at least 2048 × 2048: soft golden sun rays shining out from the centre, fading towards the edges, for the new-era celebration.
- `art/fx/sparkle.png`, at least 256 × 256: one four-pointed white sparkle.

### The map

- `art/map/habitat-growing.png`, at least 1024 × 1024, isometric like the habitats: a round patch of earth with a small sprout growing inside a big clear bubble and a few floating sparkles, for a habitat that is still growing.
- `art/map/cloud-1.png`, `cloud-2.png` and `cloud-3.png`, each at least 1024 × 512: three different soft fluffy white clouds, for the parts of the map not discovered yet.
- `art/map/mist.png`, at least 1024 × 512: a soft band of blue-green sea mist, for the undiscovered parts in the ocean.

### The main menu

- `art/menu/menu.png` (at least 1080 × 2340, portrait) and `art/menu/menu-wide.png` (at least 2560 × 1440, landscape), no transparency: a calm, sunny scene where the sea meets a beach and green hills, with a city and a rocket far away on the horizon and a few stars in the sky. The middle is open, so the logo, the creatures and the buttons can sit there. No characters.
- `art/menu/cast.png`, at least 2048 × 1024: a cheerful group of nine creatures from the game standing together and waving at the viewer, in exactly the style of the attached sheet: the single cell, the jellyfish, the trilobite, the frog, the T. rex, the monkey, the human, the robot and the alien.

### More buttons

Use the round button prompt from section 6:

- `art/ui/btn-help.png`: purple, a question mark drawn as a shape.
- `art/ui/btn-info.png`: blue, a small letter i drawn as a shape (a dot over a bar).
- `art/ui/btn-back.png`: blue, an arrow pointing left.
- `art/ui/btn-settings.png`: grey, a gear.
- `art/ui/btn-collect.png`: teal, an open hand.
- `art/ui/btn-grow.png`: green, a sprout with two leaves, for starting a habitat.
- `art/ui/btn-boost.png`: orange, a small rocket, for making a habitat produce faster.
- `art/ui/btn-shop.png`: yellow, a woven basket, for the shop where you spend food.
- `art/ui/btn-plus.png`: green, a plus sign.

And these, which hold a word the game writes on top, so they have no symbol:

- `art/ui/pill-green.png`, `pill-yellow.png`, `pill-blue.png` and `pill-red.png`, each at least 1024 × 384: one wide rounded pill-shaped glossy jelly button in that colour, empty, with no symbol and no text.
- `art/ui/switch-on.png` and `art/ui/switch-off.png`, each at least 512 × 256: a rounded on-off switch, green with its round knob on the right for on, grey with the knob on the left for off.
- `art/ui/bar.png`, at least 1024 × 192: an empty rounded progress bar, a soft dark jelly groove with a light rim. The game fills it with colour.
- `art/ui/tag.png`, at least 512 × 256: a small rounded price tag of cream jelly, empty, for showing a cost.

### Small icons

Each at least 256 × 256, in the style of the resource icons:

- `art/ui/icon-lock.png`: a padlock.
- `art/ui/icon-clock.png`: a round alarm clock.
- `art/ui/icon-trophy.png`: a gold trophy cup with a star on it.
- `art/ui/icon-star.png`: a fat golden star.

### The tutorial

- `art/ui/pointer.png`, at least 512 × 512: a cute white cartoon glove pointing with one finger, tilted, for the tutorial to show where to tap.
- `art/ui/guide-happy.png`, at least 1024 × 1024: the sea turtle guide from section 7, cheering with both arms up, for the end of a lesson. Attach the first guide picture too.

Before an open release, check the image bot's terms, because some don't let you publish what they make under an open licence.
