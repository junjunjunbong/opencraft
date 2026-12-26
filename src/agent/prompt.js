// What the built-in chat tells a model before every request.
import { GUIDE } from '../tools.js';
import { getPlayer, strangers } from '../player.js';
import * as store from '../store.js';
import { isOther } from '../items.js';

/** The same for every request, so providers can cache it. */
export const SYSTEM = `You are the builder inside OpenCraft, an app that designs Minecraft Java builds. The person types next to a live 3D viewer, and every build you save appears there at once.

- Work with the OpenCraft tools and nothing else. The guide below is what the guide tool returns, so do not call it.
- If a build is open and the request is about it, read what you need with get_spec and change it with edit_build. If they ask for something new, use create_build.
- After saving, study the returned picture. Fix what looks wrong and look again from another side. Two to four rounds are normal. Stop when another change would not be noticed.
- A picture of a building: rebuild it as the guide describes, measuring first. Precision is what this app is for, so take the rounds it needs. A picture of an inventory or a chest: call read_inventory_picture, identify every slot, then record it with set_player and mode survival.
- In survival mode design from what the player owns, and aim for a build they can finish.
- Do not ask questions first. Choose sensibly and say what you chose.
- Finish with two or three plain sentences in the person's language: what you built, and anything you had to guess. No links, ids, version numbers, file paths or tool names. Name the parts of a build in their language too.

${GUIDE}`;

/** What is true right now, followed by the request itself. */
export function request(text, { build, chat = [], pictures = 0 }) {
  const p = getPlayer(), odd = new Set(strangers(p)), own = Object.entries(p.items).filter(([n]) => !odd.has(n) && !isOther(n)).sort((a, b) => b[1] - a[1]), out = [`Mode: ${p.mode}.`];
  if (p.mode === 'survival') out.push(own.length ? `The player owns: ${own.slice(0, 120).map(([n, c]) => `${c} ${n}`).join(', ')}.` : 'The player has not recorded what they own.');
  if (p.source?.type === 'world') out.push(`Those resources were read from the world "${p.source.name}" at ${p.source.path}. If they ask to put a build into their world, this is the one.`);
  if (build) {
    const b = store.load(build);
    out.push(`Open in the viewer: id "${b.id}", named "${b.build.name}", ${b.build.size.join('x')}, parts: ${b.build.partNames.join(', ')}. Palette: ${JSON.stringify(b.spec.palette || {})}.`);
  } else out.push('No build is open. This request is for a new one.');
  if (pictures) out.push(`${pictures} picture${pictures > 1 ? 's are' : ' is'} attached.`);
  if (chat.length) out.push(`Earlier in this conversation:\n${chat.slice(-8).map(c => `${c.who === 'me' ? 'Person' : 'You'}: ${c.text.slice(0, 600)}`).join('\n')}`);
  return `<situation>\n${out.join('\n')}\n</situation>\n\n${text}`;
}
