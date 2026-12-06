# Evolution Run

Evolution Run is a merge game about the history of life. Cute, glossy slime creatures climb the story from a single cell to a being of light in 35 stages, and a map that follows the same story, from the deep ocean up to space, gives every creature its own home. The game runs in a web browser on a phone or a computer, it works offline once it has been opened, and it needs no account, no internet connection while you play, and no money.

## How to play

There are two ways to play, and the Play button asks which one you want. Slide is the main one and the first card. Drop is the original game and the second.

In Slide you press a creature and drag it up, down, left or right. It slides as far as it can, and the creatures lined up right in front of it slide along with it, until the one in front reaches the edge of the open squares, a closed square or another creature. When three or more of the same creature touch side by side after a slide, they join into the next creature in the story, and if that new creature now touches two more of its own kind, they join again, which is called a combo. Faint grey pictures on empty squares show which creatures will hatch there after your next move, and if those hatchlings make three of a kind they join at once too. An empty open square has a light dashed edge, and a closed one has a padlock. The pocket, the pink shell beside the board, keeps one piece, and you drag it onto the board: a creature onto an empty square, a meteor onto a creature to clear it, or a mutation onto a creature to turn it into the next one. A combo of three or more merges in one move puts a mutation in an empty pocket. A Slide game ends when every open square is full and nothing can slide.

In Drop the creature in the Next spot goes onto any empty open square you tap, and three or more that touch join in the same way. Tap the pocket to put the Next piece aside or to swap it. Sometimes a meteor or a mutation turns up as the Next piece. A Drop game ends when there is no free open square left.

Both modes use a board of 7 by 7 squares that starts as the middle 3 by 3. In Slide one more square opens for every habitat you grow, ring by ring from the middle, and the last five squares open when you reach creatures 31 to 35. In Drop the 5 by 5 ring opens all at once when you first reach creature 6 and the whole board when you reach creature 18. Making a creature for the first time unlocks that creature's home on the map.

The two modes share your best creature, your habitats, your perks, your food, your knowledge and your DNA, but each one keeps its own game in progress and its own best score, so you can switch without losing anything. Your score turns into food when a game ends, and merging bigger creatures gives you knowledge while you play. The game then takes you to the map, where you spend food and knowledge to grow a habitat for a creature you have reached. Habitats take some time to grow, and DNA can finish one at once. You earn DNA from combos of three or more merges in one move and from beating your best score.

Every habitat that has grown gives a small perk that lasts: a creature waiting in your pocket at the start of a game, a little more food at the end of one, cheaper shop items, a better chance of a mutation, or more knowledge from big merges. The shop sells creatures, meteors and mutations for food. The old turtle in your first Slide game explains the basics step by step, and you can see it again in Settings, under How to play. The first time you play Drop, a short window explains it in three steps.

The game is available in English and Spanish and follows your browser's language at first. In Settings you can change the language, turn the sound and the music on or off, export your progress as text or a file, import it again, or erase it.

## Running it

The game is plain HTML, CSS and JavaScript with nothing to install and nothing to build. A browser needs a web server to run the offline part, so start one in this folder. On a Mac you can double-click `Evolution Run.command`, which starts a small server on port 8098 and opens the game. Anywhere else, run this in the folder and open http://localhost:8098/ in the browser:

    python3 -m http.server 8098

To play on a phone, open the same address through your computer's address on the local network, or put the folder on any web host. The browser's menu then offers to add the game to the home screen.

## Testing it

The rules are in `core.js` and are tested without a browser:

    node --test tests/

The screens are tested in a real headless Chrome with Selenium. The test plays the Slide lesson with real mouse drags, a whole Drop game to the end, the mode picker, switching between the two games, the map, the shop, the settings, the language switch, export and import, reloading, the wide layout and going offline, and it fails on any console error. You need Chrome and a Python with Selenium installed (`pip install selenium`):

    python3 tests/e2e.py

Set `SHOTS=some/folder` to keep a screenshot of each screen at phone size and at 1400 by 700. Adding `?seed=5` to the address makes the pieces come in the same order every time, which is what the tests do.

## The map

The map has two zoom levels. When you open it you see the whole path for a moment, and then it zooms in by itself to the habitat that matters most, which is the newest one you can still grow, or one that is growing, or the last one you grew. In the close view you drag sideways (or use the mouse wheel) to look along the path. The round magnifier button, a pinch on a phone, or ctrl and the wheel on a computer switch between the close view and the overview, and a tap on a plot in the overview zooms into it. The zoom level is not saved, so every visit to the map starts with the zoom-in.

## Rebuilding the art

The pictures in `art/` are the full-size masters. The game does not load them directly. It loads the small WebP files in `assets/img/`, which `tools/pack_art.py` makes from the masters, together with the app icons in `icons/` and the list in `assets/manifest.json`, which also lists the sound files that exist. You need Python with Pillow and NumPy:

    python3 tools/pack_art.py

Run it again whenever a picture in `art/` or a file in `assets/audio/` changes. A creature or habitat whose picture is not in `art/` yet gets a soft numbered placeholder, so the game always works, and the real picture replaces it the next time you run the packer. Right now creatures and habitats 4, 11, 19, 29, 32, 34 and 35 are placeholders; the prompts for them are in `docs/ART-PROMPTS.md`. The packer also paints out the 28 round clearings that are drawn on the map panorama (the game draws its own under each of the 35 plots), only in the small copy and never in `art/`. If a future panorama has clearings that should stay, set `ERASE_CLEARINGS = False` in `tools/pack_art.py` and run it again, which also stops the game from drawing its rings. The pictures are named by their number in the story (`art/creatures/01.png` to `35.png`, `art/habitats/01.png` to `35.png`). Two of the delivered pictures could not be used as they are. `art/fx/rays.png` has a lineup of creatures drawn into it, so the packer draws its own sun rays instead, and `art/ui/window.png` is not an empty frame, so the windows are drawn in CSS.

## Where things are

- `core.js` holds the rules and has no screen code. `texts.js` has all the words in English and Spanish. `app.js` draws the screens, plays the sounds and runs the lesson. `index.html` holds the screens and the styles.
- `docs/DESIGN.md` explains the rules, the perks and the economy with all its numbers, `docs/ART-PROMPTS.md` lists the art, and `docs/ROADMAP.md` has the plans for later.
- `sw.js` and `manifest.webmanifest` make the game installable and offline. Saved progress is kept in the browser's local storage under the key `evorun.save`. The save has a version, now 3. A save from version 2, made before Slide existed, is carried over: your food, knowledge, DNA, habitats, best creature, settings and best score (which becomes Drop's best) are kept, and only the game that was running is dropped. Anything older starts fresh.

## Licenses and credits

Evolution Run is released under the MIT License (see `LICENSE`), which covers the code, the pictures, the music and the texts made for it.

All of it was made with AI. The code, the texts, the rules and the music were written with Claude, and the music is played on the free recorded instruments listed below. Every picture was made with OpenAI's image model from the prompts in `docs/ART-PROMPTS.md`, and the full-size masters still carry the model's signed note saying so. No art, sound, text or code from another game was used or shown to the tools as a reference. Some countries don't recognise copyright in AI-made work, so in those places the pictures and music may simply be free for anyone to use.

Fonts: Fredoka and Nunito, both under the SIL Open Font License 1.1. The licence texts are next to the fonts in `fonts/`.

Music and sounds: see `assets/audio/CREDITS.md`.
