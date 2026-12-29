# Design

Evolution Run is a calm merge puzzle about the story of life. It has two ways to play on the same board: Slide, the main one, where the player drags creatures across the board, and Drop, where the player places one creature at a time. In both, three creatures of the same kind that touch join into the next creature in the story, from a single cell to an alien across 35 stages. Around the board there is a map that follows the same story from the deep ocean to space, and growing places on that map is what slowly opens more of the board and gives lasting perks. This document describes the rules as they are built, so that anyone can change a number knowing what it does. The rules themselves live in `core.js`, which has no screen code and can be tested in Node.

## The board

The board is a grid of 7 by 7 squares, but only part of it is open, and in both modes it is always a square in the middle. The order in which squares open is one fixed list, `OPEN_ORDER` in `core.js`. It starts with the middle 3 by 3 (9 squares), then the 16 squares of the 5 by 5 ring, then the 24 of the 7 by 7 ring. Inside a ring the squares open from the middle of each side outwards, taking the four sides in turn, and the corners come last. Closed squares show a frosted bubble with a padlock, and tapping one explains how to open it.

The two modes decide differently how far along that list the board has opened, and the two rules are kept apart in `openCount(s, mode)`:

- Drop opens a whole ring when the best creature ever reached gets to 6 (the 5 by 5 ring, 25 squares) and 18 (the 7 by 7 ring, 49 squares). The numbers are in `RING_AT`. A ring can open in the middle of a game, the moment the new creature appears, and the game then plays the unlock sound and shows a message. Habitats don't open squares in Drop.
- Slide opens one square for every habitat that has grown, so 9 plus the number of grown habitats, and then one more square when the best creature ever reached gets to 31, 32, 33, 34 and 35. With all 35 habitats that is 44 squares, so the last five squares wait for creatures 31 to 35 and the board is full at the end. The 25th square, the end of the 5 by 5 ring, is reached at 16 habitats. A habitat that is still growing opens nothing.

## Drop: a turn

A turn in Drop has one step. The piece in the Next spot goes onto the empty open square the player taps. After that, the group of equal creatures that touch the new piece on their sides (up, down, left, right, never diagonally) is counted. If there are three or more, they all disappear and the next creature appears on the square that was tapped. That new creature is checked the same way, so a merge can make another merge, which is a combo. A group of four or five still makes just one new creature, but it scores more. Three creatures of the last stage disappear without making anything and give a big bonus. Because a square has four sides and each side can only be used once, a combo can be at most four merges long.

After every turn a new piece is drawn for the Next spot. The first piece of the game and the pieces of a new player are always the simplest creature. As the player reaches new creatures, the draw table slides along with them, the spawn table of Human Age turned into a formula: the floor rises one step every five creatures and the highest creature on offer stays two below the best ever reached, so a player whose best is creature 20 gets creatures 3 to 18. The draw scans down from the top of the table and takes each creature with the odds Human Age uses, one in ten g plus one for creature g, so the floor comes about five times in six and every creature above it is rarer. The simplest ones stop coming once the floor has risen past them — creature 1 leaves the table for good at best 11 — and every game starts further along the story and can push the best a step or two higher. `drawRange` in `core.js` is the whole table, and the five-creature step of the floor is the first thing to change if playtests find the climb too slow or too fast. Once six pieces have been placed in a game and there is something on the board, there is also a five in a hundred chance of a meteor and a four in a hundred chance of a mutation instead of a creature. The mutation chance is the one thing a habitat perk can raise.

## The pocket, the meteor and the mutation

The pocket is a clam shell beside the board that keeps one spare piece. Tapping it when it is empty puts the Next piece inside and draws a new one. Tapping it when it holds something swaps the two. Putting aside a piece is free and does not use up a turn, but because the pocket then stays full, it can only be used to change the draw once at a time.

A meteor in the Next spot is dropped on any square that holds a creature and clears it. A mutation is dropped on a creature that is not yet at the last stage and turns it into the next one, which can start a merge and can count as reaching a new creature. If the player taps a square where the special piece cannot go, nothing is used up and a short message says why. The pocket can hold a special piece too, so a full board is not the end of the game while a usable meteor or mutation is in the Next spot or in the pocket.

## Reaching a new creature

The first time the player makes a creature that was never reached before, it is a new-era moment. A window opens with rays turning behind the creature, its name and one line about it, the turtle guide cheering in the corner, and the jingle plays. It also discovers that creature's habitat on the map, so it can be grown. It gives no reward of its own: DNA comes from how the player plays, as described under the economy below.

## The end of a Drop game and the score

A Drop game ends when no open square is free and no usable special piece is waiting. Placing a creature gives its stage number in points. Every merge gives the number of creatures joined plus two, times their stage, times six, times the combo step (1 for the first merge of a turn, 2 for the second, and so on), and doubled at the last stage. When the game ends, the player sees the score, the best score and what the game paid out, and is taken to the map. How the score turns into food, knowledge and DNA is the next section.

## Slide

The state keeps Drop's game in its own fields and Slide's game in `s.slide` (its board, eggs, pocket, score, best score, `placed`, `over`, `last` and run totals). Everything else is shared: food, knowledge, DNA, habitats, the best creature ever reached, the settings and the lesson flags. `s.mode` remembers the last mode played.

A move is a drag on a creature in one of four directions. The dragged creature and the creatures right in front of it with no gap between them form a line, and the whole line slides as far as it can, until the one in front reaches the edge of the board, a closed square or another creature (`slideLine`). A drag shorter than a quarter of a square, or one that moves nothing, does nothing and costs nothing. There is no energy and no limit on moves.

After the slide, every group of three or more equal creatures that touch along rows and columns merges into the next creature (`slideMerges`). A group puts its new creature on the square of the group that moved in this move, the one furthest along the drag if several moved, and for a group made by hatching, where nothing was dragged, on the hatched square nearest the middle of the group (a tie goes to the lower square). The new creatures are checked again, and each round of checking is one more step of the combo, scored like Drop: a merge gives the number of creatures joined plus two, times the stage, times six, times the combo step, doubled at the last stage, with the same knowledge rules and the same last-stage rule. Dragging gives no points of its own, and putting a creature from the pocket gives its stage, as in Drop. A combo of three merges gives 1 DNA and each extra step one more. In Slide a combo can be longer than four steps, because the new creature can start another group anywhere.

Eggs show which creatures will hatch after the next move. Each one is drawn as a small, grey, half-see-through picture of the creature that will really hatch there (`eggLv` in the save keeps the levels next to `eggs`), on an empty open square, and it blocks nothing, so a slide can pass over an egg or stop on it. The creature is drawn when the egg is planned, from the same sliding table as Drop's pieces, so the lowest creatures come most often. A save from before this change has no levels, and its eggs become creature 1. After a move and its merges, an egg whose square has been taken moves to a random empty open square that has no egg (it is shown there for a moment), and then every egg hatches. The hatchlings are checked for groups like anything else: three or more equal creatures that touch merge at once, with the same scoring, knowledge, DNA and combo rules, and the combo of that second round is counted on its own. The order in a move is the slide, the merges, the eggs that move, the hatching, the hatch merges, and then the new eggs. The lesson's hint (`hint`) only looks at what the drag itself merges, so the first lesson step does not depend on the eggs. After hatching, new eggs are planned: two, or three once 25 or more squares are open, and never more than the empty squares. A new game starts with two or three creatures chosen from the two lowest stages of the table, on squares that don't touch, and with eggs already planned.

The pocket and the shop work as in Drop, but the pocket is dragged onto the board: a creature onto an empty open square, a meteor onto a creature, a mutation onto a creature that can still grow, with the same checks as Drop. Placing from the pocket is a move, so merges are checked and the eggs hatch afterwards. Meteors and mutations never hatch from eggs. Instead a combo of three or more steps in one move puts a mutation into the pocket when the pocket is empty, and the mutation perk also gives a combo of two the chance to do the same: four times the perk's per mille, so from 2% for one habitat up to 12% at the cap. The pocket perk, the food perk, the shop perk and the knowledge perk work as in Drop.

A Slide game ends when every open square is full, no slide can move anything and nothing usable is in the pocket (a creature needs a free square, a meteor needs a creature, a mutation needs a creature that can grow). Because hatchlings merge at once, a group of three can no longer sit still waiting for a move. The results window then opens and play goes to the map, as in Drop, and the score turns into food, knowledge and DNA by the same rules, with Slide's own best score.

On a phone the creature follows the finger a little while it is dragged. The move is shown in steps: the line slides with a short spring and a soft sound, the merges play, any egg that had to move shows where it went, the eggs hatch, what the hatchlings make merges, and the new eggs appear. An open empty square is drawn with a light dish and a dashed edge so it reads as free whatever the board's tint, and a closed one keeps its padlock. A mouse drag works the same way, and there are no keyboard controls. The slide sound is made with the browser's audio and not from a file.

## The board background

The board background follows the best creature on the board, so the game travels from the sea floor to space as the player climbs. The creatures 1 to 4 use the deep sea, 5 to 11 the reef, 12 to 15 the shore, 16 to 21 the jungle, 22 to 28 the savanna, 29 and 30 the town and 31 to 35 space. Phones use the tall pictures and wide windows use the wide ones, and when the best creature on the board moves into a new part the old picture fades into the new one. The empty squares are tinted for each part. The sea parts also show a few bubbles rising.

## The economy

There are three currencies and each comes from playing. Nothing is produced while the game is closed, and nothing is collected.

Food pays for growing habitats and for the shop. At the end of a game the score is turned into food: one food for every 10 points, rounded down, then raised by the food perk. There is no food per merge any more.

Knowledge pays for growing habitats from the third one on, and it arrives as the player merges. A merge of creature 3 or higher gives the stage divided by 3, rounded down, so a merge of creature 3 gives 1, creature 6 gives 2 and creature 9 gives 3. A merge of four or more creatures also gives the knowledge perk on top. The knowledge a game gave is shown on the board while playing and again in the results.

DNA is rare and only finishes a habitat early. It comes from two kinds of play. A combo of three merges in one move gives 1 DNA and a combo of four gives 2. Ending a game with a score above the best score gives 2 DNA, but only once a best score exists, so the very first game does not count. Reaching a creature for the first time gives none, and there is no way to boost a habitat.

A new player starts with no food, no knowledge and no DNA. The first habitat costs 30 food, and a first real game scores around 300 points, so it is affordable after one game or two. The costs after that rise smoothly:

- Food for habitat n is 30 times 1.16 to the power n minus 1, rounded. That is 30 for the first, 114 for the tenth, 503 for the twentieth, 2,220 for the thirtieth and 4,663 for the last.
- Knowledge for habitat n is 0 for the first two and then 2 times 1.15 to the power n minus 3, rounded, so 5 for the tenth, 22 for the twentieth, 87 for the thirtieth and 175 for the last.
- Growing takes 15 times n to the power 1.35 seconds, from 15 seconds for the first to about 30 minutes for the last (1,822 seconds). Two habitats can grow at once, and finishing early costs 1 DNA for every five minutes that remain, at least one.

These numbers came from playing a simple greedy bot through whole games at several board sizes. On 14 squares it scored about 300 points, on 20 squares about 1,300, on 30 about 1,500 to 2,600 and on 46 about 3,700, which is 30 to 370 food and up to 25 knowledge a game. That keeps each habitat at one to three games early on and at around five to ten games near the end, and the whole curve to the 35th habitat costs about 33,600 food and 1,300 knowledge. Those figures were measured on the earlier row-by-row board in Drop, so they should be measured again for the square rings and for Slide, where the board starts at 9 squares and grows one square per habitat. Real players will differ, so these are the first numbers to adjust.


## The map and the habitats

The map is one wide picture, 3072 by 1024 map units, with 35 round plots along its path, one for each creature. The painted panorama has 28 clearings, so the plots are placed by code at even distances along the line through those clearings, in order, and a new panorama with 35 clearings can replace that later by listing its points. Plots for creatures the player has not reached are hidden under clouds, or under sea mist in the sea. A habitat can be grown for any creature that has been reached. Growing costs food and, from the third habitat on, some knowledge too, and takes real time. While it grows, the plot shows a small sprout inside a bubble and a clock with the time left, and the player can spend DNA to finish it at once.

The map has two zoom levels, drawn by setting the size of the picture in pixels (`setView` in `app.js`) while everything on it is placed in percent of the picture, so plots, badges, clouds and mist stay together at any size and in the middle of the animation. In the overview the whole width of the picture fits the screen, so all 35 plots are visible, small, and on a phone the picture is a strip in the middle of the screen over a dimmed copy of itself. In the close view a habitat is about 110 to 150 pixels wide. Opening the map shows the overview for 0.4 seconds and then eases in to the close view over 0.9 seconds, centred on the newest habitat that can be grown, else one that is growing, else the last one grown. The round button, ctrl and the wheel, and a two-finger pinch (which snaps to the nearer of the two levels) all switch with the same animation, a plain wheel pans sideways, and a tap on a plot in the overview zooms to it instead of opening it. The level is only kept while the page is open, and people who ask for reduced motion get the close view straight away with no animation.

Habitats never overlap because they are sized from the spacing of the plots. The 35 plots are spread evenly along the path, and the two closest are 79 map units apart in x, so a habitat picture is 76 units wide (80% of a plot), with the rest of the plot's look unchanged. The close view then only needs a scale at which 76 units is a comfortable size, which is about 1.5 to 2 pixels per unit, and the panorama is left as painted and is not repeated or stretched. At that scale the painted picture is shown larger than its own pixels, which looks a little soft on a wide screen.

A habitat that has grown gives a small perk for good. Habitats give no resources. The perk kind follows the creature number and repeats every five: creature 1, 6, 11 and so on give the pocket perk, 2, 7, 12 the food perk, 3, 8, 13 the shop perk, 4, 9, 14 the mutation perk and 5, 10, 15 the knowledge perk. Seven habitats of each kind exist in the full game. Perks of the same kind stack, and every kind has a cap that keeps the late game balanced:

- Pocket: every new game starts with a creature already in the pocket, of stage 1 plus one for every two pocket habitats, up to stage 4, and never above the best creature the player has reached. The lesson game does not use it.
- Food: 5% more food from the score at the end of a game for each habitat, up to 30%.
- Shop: everything in the shop costs 4% less for each habitat, up to 20% off, and never less than 1 food.
- Mutation: the chance of a mutation piece goes up by half a point for each habitat (from 4% towards 7%), up to 3 points.
- Knowledge: a merge of four or more creatures gives 1 extra knowledge for each habitat, up to 3.

The habitat window shows the sentence of its perk with the numbers, and for a ready habitat also what the perks of that kind give in total right now. A habitat that is still growing gives nothing yet.

## The shop

The shop sells things for food and puts them into the pocket, so it only works when the pocket is empty. The player can choose a creature (any creature they have reached, up to the twelfth), a meteor or a mutation. A creature costs 8 food for the first and half as much again for every stage after it. A meteor costs 40 food and a mutation 80. The shop perk lowers every price by a percentage.

## Saving, importing and the clock

The game is saved on the device after every turn and when the page is closed. Settings are saved with it. The player can export their progress as text or a file and import it again. An imported file is checked field by field, with every number inside its limits, and refused as a whole if anything is wrong, so a damaged or hostile file cannot change the game. A growing habitat's finishing time is limited so that a file cannot hide one far in the future. Every text the game shows is put on the screen as plain text, never as markup.

The save has a version number, 3 since Slide. A version 2 save is migrated: food, knowledge, DNA, habitats, the best creature, the settings and the best score (which becomes Drop's best) are kept after the same field-by-field checks, the Drop game that was running is dropped and Slide starts empty, and the Slide lesson is still to be seen. Any other version is refused, so a player coming from a much older build starts fresh instead of getting a broken board. A saved board is checked against the squares that are open for its mode, and the eggs against the empty open squares. A grown habitat is stored as nothing more than "grown", because its perk is worked out from which habitats are grown, and the game also keeps the knowledge and DNA earned in the current game so the results can show them.

## The tutorial

The first Slide game starts with a short lesson led by the old sea turtle. It is a list of steps in `app.js`. Each step has a text, an optional target that the pointer glove and a ring point at, and sometimes an event it waits for, such as a drag. The lesson board is fixed, inside the middle 3 by 3 (`newSlide` with `tutorial`): the first drag, which the glove shows moving one square the way to drag with an arrow beside it, makes a merge, and the second makes a combo. The second drag is not fixed in the code but asked of `hint()`, which tries every drag on a copy of the game and returns the one with the longest combo, so the lesson still works if the player did something else first. Every step has a Next button and the whole lesson has a Skip button, and a step that waits for an event moves on when the player presses Next as well, so the lesson can never block the game. The lesson can be played again from How to play.

Drop has no lesson. The first time it is played, a window explains it in three steps, and the game remembers that it was shown (`dropIntroDone`). Drop's own lesson board still exists in `core.js` (`newGame` with `tutorial`), inside the middle 3 by 3, and is tested, in case a lesson is wanted again.

## Keeping room for more modes

The rules in `core.js` work on a state object and on functions that take the random function and the time as arguments, and the screens only call them. Both modes share the creatures, the board, the merge scoring, the perks and the economy, and each keeps its own game, so another mode (the timed arcade mode in `ROADMAP.md`) can be added the same way, as one more game object and a few functions.
