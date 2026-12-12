import type { ScheduleImportSlot } from '@pulse/shared';

const model = 'Qwen/Qwen3-VL-235B-A22B-Instruct';
const time = { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' };
const name = { type: 'string', minLength: 1 };
const properties = { stage: name, artist: name, startsAt: time, endsAt: time, endGuessed: { type: 'boolean' } };
const schema = {
  type: 'object', additionalProperties: false, required: ['slots'],
  properties: {
    slots: {
      type: 'array',
      items: { type: 'object', additionalProperties: false, required: Object.keys(properties), properties },
    },
  },
};
const instructions = `Read every stage and every act. Copy names as printed. Never invent an act.
Leave out anything unreadable. Use HH:MM in 24-hour time. Set endGuessed to false for printed ends.
If an end is missing, use the next start on that stage and set endGuessed to true.
If neither is available, omit the act.`;

export function validSlot(slot: ScheduleImportSlot) {
  const validTime = (value: string) => typeof value === 'string' && new RegExp(time.pattern).test(value);
  return slot && Object.keys(slot).length === Object.keys(properties).length &&
    typeof slot.stage === 'string' && slot.stage.trim() &&
    typeof slot.artist === 'string' && slot.artist.trim() &&
    validTime(slot.startsAt) && validTime(slot.endsAt) && typeof slot.endGuessed === 'boolean';
}

export async function readProgram(token: string, image: string): Promise<ScheduleImportSlot[]> {
  const response = await fetch('https://api.deepinfra.com/v1/openai/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, temperature: 0.1, max_tokens: 8000,
      messages: [{ role: 'user', content: [
        { type: 'text', text: instructions },
        { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + image } },
      ] }],
      response_format: { type: 'json_schema', json_schema: { name: 'program', strict: true, schema } },
    }),
  });
  if (!response.ok) throw new Error(`DeepInfra returned ${response.status}`);
  const [choice] = (await response.json()).choices;
  if (choice?.finish_reason === 'length') throw new Error('DeepInfra cut the schedule short.');
  const result = JSON.parse(choice?.message?.content ?? 'null');
  if (!Array.isArray(result?.slots) || Object.keys(result).length !== 1 || !result.slots.every(validSlot))
    throw new Error('DeepInfra returned an invalid schedule.');
  if (!result.slots.length) throw new Error('No readable acts found.');
  return result.slots;
}
