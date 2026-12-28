import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowCounterClockwiseIcon, CheckIcon, CopyIcon, LinkSimpleIcon, LockSimpleIcon, LockSimpleOpenIcon, PlusIcon, ShareNetworkIcon, XIcon } from '@phosphor-icons/react';
import { FileList } from '@/components/FileList';
import { Passcode } from '@/components/Passcode';
import { Stage } from '@/components/Stage';
import { sendDemo } from '@/lib/demo';
import { countFiles, currentFile, formatSize, share } from '@/lib/format';
import { totalOf } from '@/lib/transfer';
import { SendSession, type SendState } from '@/services/session';

const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
const identity = (file: File) => `${file.name}:${file.size}:${file.lastModified}`;
const canShare = typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;

export function HomePage() {
  const [demo] = useState(sendDemo);
  const [files, setFiles] = useState<File[]>(demo?.files ?? []);
  const [code, setCode] = useState<string | null>(demo?.code ?? null);
  const [url, setUrl] = useState(demo?.url ?? '');
  const [sent, setSent] = useState<SendState | null>(demo?.send ?? null);
  const [creating, setCreating] = useState(false);
  const [problem, setProblem] = useState('');
  const [over, setOver] = useState(false);
  const [pulse, setPulse] = useState(0);
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const session = useRef<SendSession | null>(null);
  const total = totalOf(files);
  const choosing = !url && !creating;

  useEffect(() => () => session.current?.close(), []);

  const active = Boolean(url) && sent?.step !== 'done';
  useEffect(() => {
    if (!active || demo) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [active, demo]);

  // The whole window takes files: dropped or pasted.
  useEffect(() => {
    const add = (incoming: File[]) => {
      if (!incoming.length) return;
      setProblem('');
      setPulse(value => value + 1);
      setFiles(current => {
        const known = new Set(current.map(identity));
        return [...current, ...incoming.filter(file => !known.has(identity(file)))];
      });
    };
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files');
    const dragover = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer!.dropEffect = choosing ? 'copy' : 'none';
      setOver(choosing);
    };
    const dragleave = (event: DragEvent) => { if (!event.relatedTarget) setOver(false); };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(false);
      if (!choosing) return;
      const items = Array.from(event.dataTransfer!.items);
      const folders = items.filter(item => item.webkitGetAsEntry?.()?.isDirectory);
      add(items.filter(item => item.kind === 'file' && !folders.includes(item)).map(item => item.getAsFile()!).filter(Boolean));
      if (folders.length) setProblem('Folders can’t be sent. Zip it first.');
    };
    const paste = (event: ClipboardEvent) => { if (choosing) add(Array.from(event.clipboardData?.files ?? [])); };
    const field = input.current;
    const change = () => { add(Array.from(field?.files ?? [])); if (field) field.value = ''; };
    addEventListener('dragover', dragover);
    addEventListener('dragleave', dragleave);
    addEventListener('drop', drop);
    addEventListener('paste', paste);
    field?.addEventListener('change', change);
    return () => {
      removeEventListener('dragover', dragover);
      removeEventListener('dragleave', dragleave);
      removeEventListener('drop', drop);
      removeEventListener('paste', paste);
      field?.removeEventListener('change', change);
    };
  }, [choosing]);

  const create = async () => {
    setCreating(true);
    setProblem('');
    const next = session.current = new SendSession(files, code, state => {
      setSent(state);
      if (state.step === 'done') setPulse(value => value + 1);
    });
    try {
      const link = await next.start();
      if (session.current === next) setUrl(link);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Something went wrong. Try again.');
    } finally { setCreating(false); }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setProblem('');
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch { setProblem('Copying is blocked here. Select the link instead.'); }
  };

  const reset = () => {
    session.current?.close();
    session.current = null;
    setFiles([]); setCode(null); setUrl(''); setSent(null); setProblem('');
  };

  const choose = () => input.current?.click();
  const picker = <input ref={input} type="file" multiple hidden />;
  const error = problem && <p className="problem" role="alert">{problem}</p>;
  const step = url ? sent?.step ?? 'link' : null;

  let stage: ReactNode;
  if (!files.length) {
    stage = <Stage say={over ? 'Let go.' : 'Drop it.'} head={.16} follow power={over ? 2.1 : 1} pulse={pulse}>
      <div className="row"><button className="primary" onClick={choose}><PlusIcon />Choose files</button><p>Straight to them. Nothing uploaded.</p></div>{error}
    </Stage>;
  } else if (!step) {
    stage = <Stage say={over ? 'Let go.' : `${countFiles(files.length)}.`} head={.3} raised follow={over} power={over ? 2.1 : 1} pulse={pulse}>
      <div className="split">
        <FileList files={files} action={(file, index) => <button disabled={creating} aria-label={`Remove ${file.name}`} onClick={() => setFiles(current => current.filter((_, i) => i !== index))}><XIcon /></button>} />
        <div className="side">
          {code && <Passcode code={code} />}
          <div className="row">
            <button className="primary" onClick={create} disabled={creating}><LinkSimpleIcon />{creating ? 'Creating…' : 'Create link'}</button>
            <button className="secondary" onClick={choose} disabled={creating}><PlusIcon />Add files</button>
            <button className="secondary" onClick={() => setCode(code ? null : newCode())} disabled={creating}>{code ? <LockSimpleOpenIcon /> : <LockSimpleIcon />}{code ? 'Remove passcode' : 'Add passcode'}</button>
          </div>{error}
        </div>
      </div>
    </Stage>;
  } else if (step === 'link') {
    stage = <Stage say="Send the link." head={.3} reach={1} raised>
      <div className="handover">
        <div className="tray">
          <input className="link" readOnly value={url} aria-label="Link" onFocus={event => event.target.select()} />
          <button className="primary" onClick={copy}>{copied ? <CheckIcon /> : <CopyIcon />}{copied ? 'Copied' : 'Copy link'}</button>
        </div>
        <div className="row">
          {canShare && <button className="secondary" onClick={() => { navigator.share({ url }).catch(() => {}); }}><ShareNetworkIcon />Share</button>}
          <button className="secondary" onClick={reset}><XIcon />Cancel</button>
          <p>Keep this tab open.</p>
          {code && <Passcode code={code} />}
        </div>{error}
      </div>
    </Stage>;
  } else if (step === 'code') {
    stage = <Stage say="They’re here." head={.5} reach={1} raised>
      <div className="handover"><Passcode code={code!} /><p>Waiting for them to enter it.</p></div>
    </Stage>;
  } else if (step === 'sending') {
    const received = sent!.received;
    stage = <Stage say="Sending" head={0} progress={share(received, total)} reach={1}>
      <div className="row ends"><p className="now">{currentFile(files, received)?.name}</p><p className="count">{formatSize(received)} of {formatSize(total)}</p></div>
    </Stage>;
  } else if (step === 'done') {
    stage = <Stage say="They have it." head={1} power={1.25} pulse={pulse}>
      <div className="row"><button className="primary" onClick={reset}><PlusIcon />Send more</button></div>
    </Stage>;
  } else {
    stage = <Stage say="It broke." head={1} broken>
      <div className="row"><button className="primary" onClick={reset}><ArrowCounterClockwiseIcon />Start over</button><p>{sent?.reason}</p></div>
    </Stage>;
  }
  return <>{picker}{stage}</>;
}
