/* Fixed states for screenshots and design work: `?state=sending`. Development builds only. */
import type { ReceiveState, SendState } from '@/services/session';

const FILES = [
  { name: 'Lisbon, last night.mov', size: 212_400_000, type: 'video/quicktime' },
  { name: 'Contact sheet.pdf', size: 18_600_000, type: 'application/pdf' },
  { name: 'Stems.zip', size: 96_200_000, type: 'application/zip' },
];
const TOTAL = 327_200_000;
const state = () => import.meta.env.DEV ? new URLSearchParams(location.search).get('state') : null;
const fake = ({ name, size, type }: typeof FILES[number]) => Object.defineProperty(new File([], name, { type }), 'size', { value: size });

export function sendDemo(): { files: File[]; code: string | null; url: string; send: SendState | null } | null {
  const step = state();
  if (!step) return null;
  const files = FILES.map(fake), code = '482731', url = 'https://beam.example/receive/0d9f6c1e-54b7-4c0e-9a54-2f7f1f0b8c3a';
  if (step === 'many') return { files: Array.from({ length: 24 }, (_, i) => fake({ name: [`DSC_${4210 + i}.jpg`, `Final final cut with the good audio and the corrected colour, take ${i + 1}.mov`, `Invoice ${i}.pdf`, `Master ${i}.wav`, `Stems ${i}.zip`, `notes-${i}.md`, `unknown-${i}`][i % 7], size: 4_100_000 + i * 830_000, type: '' })), code, url: '', send: null };
  if (step === 'ready') return { files, code, url: '', send: null };
  const reason = step === 'broken' ? 'They left. The same link still works.' : undefined;
  return { files, code, url, send: { step: step as SendState['step'], received: step === 'done' ? TOTAL : TOTAL * .68, reason } };
}

export function receiveDemo(): ReceiveState | null {
  const step = state();
  if (!step) return null;
  const known = ['receiving', 'done', 'broken'].includes(step);
  return {
    step: (step === 'wrong' ? 'code' : step) as ReceiveState['step'], wrong: step === 'wrong',
    files: known ? FILES : [], saved: step === 'done' ? FILES.map(fake) : step === 'broken' ? [fake(FILES[0])] : [],
    received: TOTAL * .68, reason: step === 'broken' ? 'They left before it finished.' : undefined,
  };
}
