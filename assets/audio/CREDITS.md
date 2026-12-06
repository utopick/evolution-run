# Audio credits

All the music and sound effects in this folder were made by `tools/compose_audio.py` from recorded instruments that are released under CC0 1.0 (public domain), plus a little synthesis that is this project's own code. Nothing was downloaded while building them and nothing here asks for attribution, but the sources are named so that they get their due.

The recorded notes come from three CC0 libraries. From the Versilian Community Sample Library by Versilian Studios (https://github.com/sgossner/VCSL) we use the marimba, kalimba, vibraphone, glockenspiel, tubular bells, concert harp, tambourine, triangle, conga, claves, woodblock and shaker. From the Versilian Studios Chamber Orchestra 2, Community Edition (https://github.com/sgossner/VSCO-2-CE) we use the flute, clarinet, French horn, trumpet, the staccato trumpet, the violin section (bowed and plucked) and the solo contrabass played pizzicato. The kick drum is from the Acoustic Kit Two Handed instrument by crash noise division, also CC0 (https://files.renoise.com/forum/downloads/Instruments/Crash_noise_division-Acoustic_Kit_Two_Handed/). From FreePats (https://freepats.zenvoid.org), also CC0, we use the electric piano (the FM Synthesized Piano #1, recorded from the Hexter synth), which plays the soft Rhodes-like chords. The samples were prepared and shared by the lofi-lounge project, and they were not changed beyond being resampled to pitch. The tool measures every recording against the note it is filed under and corrects the playback pitch, because some recorded tines and bars, the kalimba's especially, are 20 to 40 cents out of tune.

The instruments heard in each file are these.

- music-board.ogg: flute, clarinet, vibraphone, marimba, electric piano, violin pizzicato, violin section, upright bass, glockenspiel, kick, conga, shaker, claves, woodblock and tambourine.
- music-map.ogg: flute, harp, vibraphone, electric piano, violin section, upright bass, glockenspiel and tubular bells.
- jingle-results.ogg: flute, marimba, violin pizzicato, violin section, horn, upright bass, glockenspiel, tubular bells and triangle.
- jingle-new-era.ogg: flute, vibraphone, marimba, violin section, upright bass, glockenspiel, tubular bells, triangle and tambourine.
- sfx-place: marimba. sfx-merge: marimba and glockenspiel. sfx-combo: kalimba, glockenspiel and tubular bells. sfx-button: claves. sfx-window: marimba. sfx-collect: marimba, kalimba and glockenspiel. sfx-grow: marimba, vibraphone and glockenspiel. sfx-grown: vibraphone, glockenspiel, tubular bells and harp. sfx-meteor: woodblock. sfx-mutation: vibraphone, glockenspiel and tubular bells. sfx-unlock: marimba, glockenspiel and tubular bells. sfx-buy: triangle, marimba, kalimba and glockenspiel. sfx-pocket: woodblock. sfx-error uses no recorded instrument.

The melodies and arrangements are original to this project, and so are the synthesized parts of the effects: the sine bubbles and pitch sweeps, the filtered-noise whooshes and the low thud, the reverb and the limiter. All of that is this project's own code and is covered by the project's licence.

To rebuild the audio, run the tool with Python 3 (with numpy and scipy installed) and ffmpeg (with libopus) on the path, and give it the folder that holds `samples.json` and the FLAC files:

    python3 -I tools/compose_audio.py path/to/samples

It writes every file into `assets/audio/`. Add `--only music-board sfx-merge` to render just some of them, and `-v` to see how loud each instrument is in the mix. Each run starts with a small self-check of how notes are matched to recorded zones, and it prints the length, peak and loudness of every file it writes, plus the size of the jump at the join for the two loops.
