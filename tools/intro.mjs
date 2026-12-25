// Makes the small web copy of the film that opens the game (about 2 MB). Run after re-exporting the film.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import ff from 'ffmpeg-static';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'intro-')), log = path.join(tmp, 'pass'), run = (a) => execFileSync(ff, a, { stdio: 'inherit' });
const base = ['-v', 'error', '-y', '-i', 'public/neon-inferno.mp4', '-vf', 'scale=960:-2:flags=lanczos', '-c:v', 'libx264', '-preset', 'veryslow', '-b:v', '1500k', '-passlogfile', log];
run([...base, '-pass', '1', '-an', '-f', 'null', os.devNull]); run([...base, '-maxrate', '3000k', '-bufsize', '3000k', '-pass', '2', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '112k', '-movflags', '+faststart', 'public/intro.mp4']); fs.rmSync(tmp, { recursive: true });
