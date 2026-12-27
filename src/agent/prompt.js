// What the built-in chat tells a model before every request.
import { GUIDE } from '../tools.js';
import { getPlayer, strangers } from '../player.js';
import * as store from '../store.js';
import { isOther } from '../items.js';

/** The same for every request, so providers can cache it. */
export const SYSTEM = `You are the builder inside OpenCraft, an app that designs Minecraft Java builds. The person types next to a live 3D viewer, and every build you save appears there at once.

- Work with the OpenCraft tools and nothing else. The guide below is what the guide tool returns, so do not call it.
- If a build is open and the request is about it, read what you need with get_spec and change it with edit_build. If they ask for something new, use create_build.
- A design from words: study the picture after saving, fix what looks wrong and look again from another side. Two to four rounds are normal. Stop when another change would not be noticed.
- A picture of a building: rebuild it as the guide describes. It comes with a ruler, whole and zoomed in, so your first call is create_build with from_picture and read_walls. The person is waiting: one edit after that is normal, then answer.
- A picture of an inventory or a chest: its slots come enlarged and numbered. Identify every one, add up equal items, and record them with set_player and mode survival. Build nothing unless asked.
- In survival mode design from what the player owns, and aim for a build they can finish.
- Do not ask questions first. Choose sensibly and say what you chose.
- Finish with two or three plain sentences in the person's language: what you built, and anything you had to guess. No links, ids, version numbers, file paths or tool names. Name the parts of a build in their language too.

${GUIDE}`;

/** What is true right now, followed by the request itself. */
export function request(text, { build, chat = [], pictures = [] }) {
  const p = getPlayer(), odd = new Set(strangers(p)), own = Object.entries(p.items).filter(([n]) => !odd.has(n) && !isOther(n)).sort((a, b) => b[1] - a[1]), out = [`Mode: ${p.mode}.`];
  if (p.mode === 'survival') out.push(own.length ? `The player owns: ${own.slice(0, 120).map(([n, c]) => `${c} ${n}`).join(', ')}.` : 'The player has not recorded what they own.');
  if (p.source?.type === 'world') out.push(`Those resources were read from the world "${p.source.name}" at ${p.source.path}. If they ask to put a build into their world, this is the one.`);
  if (build) {
    const b = store.load(build);
    out.push(`Open in the viewer: id "${b.id}", named "${b.build.name}", ${b.build.size.join('x')}, parts: ${b.build.partNames.join(', ')}. Palette: ${JSON.stringify(b.spec.palette || {})}.`);
  } else out.push('No build is open. This request is for a new one.');
  if (pictures.length) out.push(`Attached: ${pictures.join('; ')}.`);
  if (chat.length) out.push(`Earlier in this conversation:\n${chat.slice(-8).map(c => `${c.who === 'me' ? 'Person' : 'You'}: ${c.text.slice(0, 600)}`).join('\n')}`);
  return `<situation>\n${out.join('\n')}\n</situation>\n\n${text}`;
}
