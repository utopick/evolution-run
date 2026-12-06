# Design of the first playable version

Evolution Run is a calm merge puzzle about the story of life. The player places one creature at a time on a small board, and three creatures of the same kind that touch join into the next creature in the story, from a single cell to an alien across 35 stages. Around the board there is a map that follows the same story from the deep ocean to space, and growing places on that map is what slowly opens more of the board and gives lasting perks. This document describes the rules as they are built, so that anyone can change a number knowing what it does. The rules themselves live in `core.js`, which has no screen code and can be tested in Node.

## The board and a turn

The board is a grid of 7 by 7 squares, but only part of it is open. The open squares start at the bottom of the board, fourteen squares in two rows of seven, and each row opens from its middle outwards. A whole row of seven opens when the best creature ever reached gets to 6, 12, 18, 24 and 30 (`ROW_AT` in `core.js`), so the board grows with the player's record and is whole from creature 30 on. A row can open in the middle of a game, the moment the new creature appears. Habitats don't open squares; they only give perks. Closed squares show a frosted bubble with a padlock, and tapping one explains how to open it.

A turn has one step. The piece in the Next spot goes onto the empty open square the player taps. After that, the group of equal creatures that touch the new piece on their sides (up, down, left, right, never diagonally) is counted. If there are three or more, they all disappear and the next creature appears on the square that was tapped. That new creature is checked the same way, so a merge can make another merge, which is a combo. A group of four or five still makes just one new creature, but it scores more. Three creatures of the last stage disappear without making anything and give a big bonus. Because a square has four sides and each side can only be used once, a combo can be at most four merges long.

After every turn a new piece is drawn for the Next spot. The first piece of the game and the pieces of a new player are always the simplest creature. As the player reaches new creatures, the draw table slides along with them: the highest creature that can be offered is three below the best creature ever reached (and at least the first), the table holds at most seven creatures, and each lower creature is offered more often than the one above it (the weights are the squares 49, 36, 25, 16, 9, 4, 1 for a full table). So a player whose best is creature 20 gets creatures 11 to 17, the simplest ones stop coming, and every game starts further along the story and can push the best a step or two higher. `DRAW_GAP` in `core.js` sets the distance, and it is the first thing to change if playtests find the climb too slow or too fast. Once six pieces have been placed in a game and there is something on the board, there is also a five in a hundred chance of a meteor and a four in a hundred chance of a mutation instead of a creature. The mutation chance is the one thing a habitat perk can raise.

## The pocket, the meteor and the mutation

The pocket is a clam shell beside the board that keeps one spare piece. Tapping it when it is empty puts the Next piece inside and draws a new one. Tapping it when it holds something swaps the two. Putting aside a piece is free and does not use up a turn, but because the pocket then stays full, it can only be used to change the draw once at a time.

A meteor in the Next spot is dropped on any square that holds a creature and clears it. A mutation is dropped on a creature that is not yet at the last stage and turns it into the next one, which can start a merge and can count as reaching a new creature. If the player taps a square where the special piece cannot go, nothing is used up and a short message says why. The pocket can hold a special piece too, so a full board is not the end of the game while a usable meteor or mutation is in the Next spot or in the pocket.

## Reaching a new creature

The first time the player makes a creature that was never reached before, it is a new-era moment. A window opens with rays turning behind the creature, its name and one line about it, the turtle guide cheering in the corner, and the jingle plays. It also discovers that creature's habitat on the map, so it can be grown. It gives no reward of its own: DNA comes from how the player plays, as described under the economy below.

## The end of a game and the score

A game ends when no open square is free and no usable special piece is waiting. Placing a creature gives its stage number in points. Every merge gives the number of creatures joined plus two, times their stage, times six, times the combo step (1 for the first merge of a turn, 2 for the second, and so on), and doubled at the last stage. When the game ends, the player sees the score, the best score and what the game paid out, and is taken to the map. How the score turns into food, knowledge and DNA is the next section.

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

These numbers came from playing a simple greedy bot through whole games at several board sizes. On 14 squares it scored about 300 points, on 20 squares about 1,300, on 30 about 1,500 to 2,600 and on 46 about 3,700, which is 30 to 370 food and up to 25 knowledge a game. That keeps each habitat at one to three games early on and at around five to ten games near the end, and the whole curve to the 35th habitat costs about 33,600 food and 1,300 knowledge. Real players will differ, so these are the first numbers to adjust.


## The map and the habitats

The map is one wide picture scrolled sideways, with 35 round plots along its path, one for each creature. The painted panorama has 28 clearings, so the plots are placed by code at even distances along the line through those clearings, in order, and a new panorama with 35 clearings can replace that later by listing its points. Plots for creatures the player has not reached are hidden under clouds, or under sea mist in the sea. A habitat can be grown for any creature that has been reached. Growing costs food and, from the third habitat on, some knowledge too, and takes real time. While it grows, the plot shows a small sprout inside a bubble and a clock with the time left, and the player can spend DNA to finish it at once.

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

The save has a version number, 2 since the 7 by 7 board and the perks. A save of any other version is refused in the same way, which means a player coming from an older build starts fresh instead of getting a broken board. A grown habitat is stored as nothing more than "grown", because its perk is worked out from which habitats are grown, and the game also keeps the knowledge and DNA earned in the current game so the results can show them.

## The tutorial

The first game starts with a short lesson led by the old sea turtle. It is a list of steps in `app.js`. Each step has a text, an optional target that the pointer glove and a ring point at, and sometimes an event it waits for, such as placing a piece. The first game's board is arranged so that the pointed-at square makes a merge and a combo. Every step has a Next button and the whole lesson has a Skip button, and a step that waits for an event moves on when the player presses Next as well, so the lesson can never block the game. The lesson can be played again from How to play.

## Keeping room for a second mode

The rules in `core.js` work on a state object and on functions that take the random function and the time as arguments, and the screens only call them. A timed arcade mode, described in `ROADMAP.md`, can reuse the creatures, the boards and the merge rules and add its own turn clock without changing how the main game works.
