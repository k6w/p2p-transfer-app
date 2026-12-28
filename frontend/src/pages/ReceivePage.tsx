import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ArrowCounterClockwiseIcon, ArrowUUpLeftIcon, DownloadSimpleIcon, PlusIcon } from '@phosphor-icons/react';
import { FileList } from '@/components/FileList';
import { Stage } from '@/components/Stage';
import { receiveDemo } from '@/lib/demo';
import { currentFile, formatSize, share } from '@/lib/format';
import { totalOf } from '@/lib/transfer';
import { ReceiveSession, type ReceiveState } from '@/services/session';

const EMPTY: ReceiveState = { step: 'finding', files: [], saved: [], received: 0 };

function save(file: File) {
  const url = URL.createObjectURL(file);
  Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// Browsers drop downloads that start in the same instant.
const PAUSE = 300;

export function ReceivePage() {
  const { roomId = '' } = useParams();
  const [demo] = useState(receiveDemo);
  const [state, setState] = useState<ReceiveState>(demo ?? EMPTY);
  const [code, setCode] = useState('');
  // Files from an attempt that broke stay available while another one runs.
  const [kept, setKept] = useState<File[]>([]);
  const [taken, setTaken] = useState<ReadonlySet<File>>(new Set());
  const session = useRef<ReceiveSession | null>(null);

  const open = useCallback(() => {
    session.current?.close();
    setState(EMPTY);
    setCode('');
    session.current = new ReceiveSession(roomId, setState);
    void session.current.start();
  }, [roomId]);

  useEffect(() => {
    if (demo) return;
    open();
    return () => session.current?.close();
  }, [demo, open]);

  const { step, files, received, checking, wrong, reason } = state;
  const saved = state.saved.length >= kept.length ? state.saved : kept;
  const unsaved = !demo && (step === 'receiving' || saved.some(file => !taken.has(file)));
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const take = (chosen: File[]) => {
    chosen.forEach((file, index) => setTimeout(() => save(file), index * PAUSE));
    setTaken(current => new Set([...current, ...chosen]));
  };
  const retry = () => { setKept(saved); open(); };
  useEffect(() => { if (wrong) setCode(''); }, [wrong]);

  const again = <a className="secondary" href="/" target="_blank" rel="noopener"><ArrowUUpLeftIcon />Send something back</a>;
  const total = totalOf(files);
  const list = <FileList files={saved} action={file => <button aria-label={`Save ${file.name}`} onClick={() => take([file])}><DownloadSimpleIcon /></button>} />;

  if (step === 'finding') return <Stage say="Hold on." head={.04} reach={1} />;
  if (step === 'connecting') return <Stage say="Hold on." head={.12} reach={1}><div className="row"><p>Connecting you both.</p></div></Stage>;
  if (step === 'code') return <Stage say="The code?" head={.3} reach={1} raised>
    <form className="handover" onSubmit={event => { event.preventDefault(); if (code.length === 6 && !checking) session.current?.enter(code); }}>
      <div className="slots"><input className="digits" aria-label="Six-digit passcode" aria-invalid={wrong} aria-describedby="code-note" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} readOnly={checking}
        onChange={event => {
          const next = event.target.value.replace(/\D/g, '').slice(0, 6);
          setCode(next);
          if (next.length === 6) session.current?.enter(next);
        }} />{[0, 1, 2, 3, 4, 5].map(slot => <i key={slot} className={slot === code.length ? 'next' : slot < code.length ? 'lit' : ''}>{code[slot]}</i>)}</div>
      <p id="code-note" role="status" className={wrong && !code ? 'problem' : ''}>{checking ? 'Checking…' : wrong && !code ? 'Wrong code. Try again.' : 'The sender has it.'}</p>
    </form>
  </Stage>;
  if (step === 'receiving') return <Stage say="Receiving" head={0} progress={share(received, total)} reach={1}>
    <div className="row ends"><p className="now">{currentFile(files, received)?.name}</p><p className="count">{formatSize(received)} of {formatSize(total)}</p></div>
  </Stage>;
  if (step === 'done') return <Stage say="It’s yours." head={1} power={1.25} pulse={1} raised>
    <div className="split">{list}<div className="side"><div className="row">
      <button className="primary" onClick={() => take(saved)}><DownloadSimpleIcon />{saved.length > 1 ? 'Save all' : 'Save'}</button>{again}
    </div></div></div>
  </Stage>;
  if (step === 'gone') return <Stage say="Link’s gone." head={1} broken raised={saved.length > 0}>
    <div className={saved.length ? 'split' : ''}>{saved.length > 0 && list}<div className="side"><div className="row">
      <a className="primary" href="/"><PlusIcon />Send something</a><p>Ask them for a new one.</p>
    </div></div></div>
  </Stage>;
  return <Stage say="It broke." head={1} broken raised={saved.length > 0}>
    <div className={saved.length ? 'split' : ''}>{saved.length > 0 && list}<div className="side"><div className="row">
      <button className="primary" onClick={retry}><ArrowCounterClockwiseIcon />Try again</button><p>{reason}</p>
    </div></div></div>
  </Stage>;
}
