// The background track of each project page, selected by the project uid (owner's request, 2026-11-21: one original
// composition per project instead of the shared project.mp3). Files, loop points and provenance: scripts/audio
// (compose.mjs renders them, tracks.json records the loop of each file, README.md describes the music). A project
// without an entry here plays the shared original `project` loop.
import tracks from '@/content/project-tracks.json';
import type { LoopDef } from './audioEngine';

interface TrackEntry {
  src: string;
  loopStart?: number | null;
  loopEnd?: number | null;
}

export const PROJECT_TRACKS: Readonly<Record<string, LoopDef>> = Object.fromEntries(
  Object.entries(tracks.projects as Record<string, TrackEntry>).map(([uid, t]) => [
    uid,
    { id: `project:${uid}`, src: t.src, loopStart: t.loopStart ?? undefined, loopEnd: t.loopEnd ?? undefined, modulation: 'none' } satisfies LoopDef,
  ]),
);
