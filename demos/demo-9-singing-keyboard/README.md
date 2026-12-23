# Singing keyboard

A synthesizer with long hair, round glasses and a mouth, which sings every note you play in a high, piercing 1970s rock voice. It is a fan's tribute to that style of singing. Nothing in it is a recording or a copy of anyone's voice, and no singer is involved in it.

- **A S D F G H J K L ; '** are the white keys and **W E T Y U O P** the black ones. **Z** and **X** move down and up an octave, and **Space** holds notes like a piano's pedal. You can also click, touch or slide along the piano keys.
- Each new note sings the next syllable of a verse written for this demo. Notes pressed together share a syllable and make a choir. Hold a note and vibrato grows on it.
- **Sings** swaps the verse for a single sound. **Shriek** makes the voice smaller and more cutting, **Grit** adds rasp, and **Bass** puts a deep pedal note under whatever you play.
- **Play a song** performs the whole verse.

Many computer keyboards cannot report certain combinations of three or more letters at once, so some chords may drop a note.

## How the voice works

A voice is a buzz shaped by a throat. `voice.js` makes the buzz, one puff of air at a time, then runs it through six resonances. The lowest three move to make each vowel and consonant. A separate boost around 3000 Hz gives the nasal edge. On high notes the lowest resonance rises to meet the note, which is what singers do by opening the jaw.

The rasp is every second puff coming out weaker. The slide into each note, the late vibrato and the small wobbles in pitch are what stop it from sounding like an organ.

The same numbers that shape the sound move the lips, teeth and tongue. The rings in the glasses are the sound wave, drawn in a circle.

## Files

- `phonemes.js` describes each speech sound: its resonances, its noise and its mouth shape.
- `voice.js` is one voice, and the choir of ten. `singer.worklet.js` runs it in the audio thread.
- `songs.js` has the words and the tune. `player.js` decides which syllable a key sings and plays the song.
- `audio.js` adds the doubled takes, the echo, the hall and the bass pedals.
- `synth.js` builds the instrument, `mouth.js` the mouth, `glasses.js` the eyes and `hair.js` the hair.
- `stage.js` is the hall, with a laser for every key and tumble dryers standing in for amplifiers.
- `main.js` is the view, the keys and the controls.
