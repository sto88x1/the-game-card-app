/**
 * Music Library registry for "The Game".
 *
 * To add future background tracks:
 * 1. Drop an .mp3 or .wav file into `assets/music/`.
 * 2. Append an entry below with a unique `id`, `title`, `subtitle`, `badge`,
 *    `type: 'file'`, and `src: 'assets/music/<filename>.mp3'`.
 */

export const DEFAULT_TRACK_ID = 'lounge-bar';

export const MUSIC_TRACKS = [
  {
    id: 'lounge-bar',
    title: 'Midnight Lounge Bar',
    subtitle: 'Smoky jazz Rhodes, brushed drums & upright bass',
    badge: 'Lyria 4',
    type: 'file',
    src: 'assets/music/lounge-bar.mp3',
  },
  {
    id: 'dark-tabletop',
    title: 'Dark Tabletop',
    subtitle: 'Moody cello pizzicato, felt piano & dark pads',
    badge: 'Lyria 4',
    type: 'file',
    src: 'assets/music/dark-tabletop.mp3',
  },
  {
    id: 'nocturne-ambient',
    title: 'Nocturne Synth',
    subtitle: 'Procedural D-minor Web Audio ambient score',
    badge: 'Synth',
    type: 'procedural',
    src: null,
  },
];
