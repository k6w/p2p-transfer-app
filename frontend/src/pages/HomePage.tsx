import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, Copy, File as GenericFile, FileArchive, FileImage, FileText, Link2, Loader2, Lock, Plus, RotateCcw, ShieldCheck, UploadCloud, X, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import { Progress } from '@/components/ui/progress';
import { toast } from 'sonner';
import { ApiService } from '@/services/api';
import { WebRTCService } from '@/services/webrtc';
import type { MultipleFileInfo, TransferProgress } from '@/services/webrtc';
import { formatFileSize } from '@/lib/utils';

function TypeIcon({ type }: { type: string }) {
  if (type.startsWith('image/')) return <FileImage />;
  if (type.includes('zip') || type.includes('compressed')) return <FileArchive />;
  if (type.includes('text') || type.includes('pdf')) return <FileText />;
  return <GenericFile />;
}

export function HomePage() {
  const demo = new URLSearchParams(window.location.search).get('demo');
  const demoFiles = demo ? [
    new File([new Uint8Array(4_800_000)], 'Brand guidelines.pdf', { type: 'application/pdf' }),
    new File([new Uint8Array(2_400_000)], 'Product photos.zip', { type: 'application/zip' }),
    new File([new Uint8Array(860_000)], 'Launch notes.txt', { type: 'text/plain' }),
  ] : [];
  const [files, setFiles] = useState<File[]>(demoFiles);
  const [shareUrl, setShareUrl] = useState(demo && demo !== 'ready' ? 'http://beam.local/r/7C4K-QP9M' : '');
  const [creating, setCreating] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [protectedTransfer, setProtectedTransfer] = useState(Boolean(demo));
  const [passcode, setPasscode] = useState(demo ? '482731' : '');
  const [copied, setCopied] = useState(false);
  const [participants, setParticipants] = useState(demo === 'transfer' || demo === 'complete' ? 2 : 1);
  const [connection, setConnection] = useState<RTCPeerConnectionState>(demo === 'transfer' || demo === 'complete' ? 'connected' : 'new');
  const [progress, setProgress] = useState<TransferProgress | null>(demo === 'transfer' || demo === 'complete' ? { transferred: demo === 'complete' ? 2_400_000 : 1_632_000, total: 2_400_000, percentage: demo === 'complete' ? 100 : 68, currentFileName: 'Product photos.zip' } : null);
  const [complete, setComplete] = useState(demo === 'complete');
  const [transferring, setTransferring] = useState(demo === 'transfer');
  const [waitingForCode, setWaitingForCode] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const rtcRef = useRef<WebRTCService | null>(null);
  useEffect(() => () => rtcRef.current?.disconnect(), []);

  const totalSize = files.reduce((sum, file) => sum + file.size, 0);
  const addFiles = (incoming: File[]) => setFiles(current => {
    const known = new Set(current.map(file => `${file.name}:${file.size}:${file.lastModified}`));
    return [...current, ...incoming.filter(file => !known.has(`${file.name}:${file.size}:${file.lastModified}`))];
  });
  const begin = (rtc: WebRTCService) => {
    setWaitingForCode(false); setTransferring(true);
    if (files.length === 1) void rtc.sendFile(files[0]); else void rtc.sendMultipleFiles(files);
  };
  const createLink = async () => {
    if (!files.length || (protectedTransfer && passcode.length !== 6)) return;
    setCreating(true);
    try {
      const room = await ApiService.createRoom(1);
      setShareUrl(room.shareUrl);
      const rtc = new WebRTCService(); rtcRef.current = rtc;
      if (protectedTransfer) rtc.setSenderPasscode(passcode, files);
      rtc.onUserJoined = setParticipants; rtc.onUserLeft = setParticipants;
      rtc.onConnectionStateChange = state => {
        setConnection(state);
        if (state === 'connected') {
          if (protectedTransfer) setWaitingForCode(true);
          else begin(rtc);
        }
      };
      rtc.onPasscodeAccepted = () => begin(rtc);
      rtc.onTransferProgress = value => { setProgress(value); if (files.length === 1 && value.percentage >= 100) { setTransferring(false); setComplete(true); } };
      rtc.onFileTransferStateChanged = state => { if (state.totalFiles && state.completedFiles === state.totalFiles) { setTransferring(false); setComplete(true); } };
      rtc.onError = toast.error;
      await rtc.joinRoom(room.roomId, true);
      const info: MultipleFileInfo = { files: files.map((file, index) => ({ id: `file-${index}`, name: file.name, size: file.size, type: file.type })), totalSize, passcode: protectedTransfer ? passcode : undefined };
      rtc.setMultipleFilesInfo(info);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Could not create a share link'); }
    finally { setCreating(false); }
  };
  const copyLink = async () => { try { await navigator.clipboard.writeText(shareUrl); setCopied(true); toast.success('Share link copied'); setTimeout(() => setCopied(false), 1800); } catch { toast.error('Copy failed — select the link manually'); } };
  const reset = () => { rtcRef.current?.disconnect(); rtcRef.current = null; setFiles([]); setShareUrl(''); setPasscode(''); setProtectedTransfer(false); setProgress(null); setComplete(false); setTransferring(false); setConnection('new'); setParticipants(1); if (inputRef.current) inputRef.current.value = ''; };

  return <div className="home-page">
    <section className="hero"><div className="eyebrow">Direct transfer</div><h1>Move files<br />between devices.</h1><p>Choose your files, share one temporary link, and keep this page open. The data moves directly between browsers.</p><div className="trust-row"><span><ShieldCheck /> Encrypted</span><span><Zap /> Peer to peer</span><span><Lock /> No storage</span></div><div className="session-note"><b>How it works</b><p>The signaling service introduces both browsers. After that, file data travels over a private WebRTC connection.</p></div></section>
    <section className="transfer-card" aria-live="polite">
      {!shareUrl ? <>
        <button className={`drop-zone ${dragging ? 'is-dragging' : ''} ${files.length ? 'has-files' : ''}`} onClick={() => inputRef.current?.click()} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); addFiles(Array.from(event.dataTransfer.files)); }}>
          <input ref={inputRef} type="file" multiple hidden onChange={event => addFiles(Array.from(event.target.files ?? []))} /><span className="upload-orbit"><UploadCloud /></span><strong>{dragging ? 'Drop to add files' : files.length ? 'Add more files' : 'Drop files here'}</strong><span>{files.length ? 'or choose more from your device' : 'or click to browse your device'}</span>{!files.length && <small>Any file type · Any size · Multiple files</small>}
        </button>
        {files.length > 0 && <div className="file-panel">
          <div className="section-heading"><div><strong>Ready to send</strong><span>{files.length} {files.length === 1 ? 'file' : 'files'} · {formatFileSize(totalSize)}</span></div><button onClick={() => inputRef.current?.click()}><Plus /> Add files</button></div>
          <div className="file-list">{files.map((file, index) => <div className="file-row" key={`${file.name}-${file.size}-${file.lastModified}`}><span className="file-icon"><TypeIcon type={file.type} /></span><div><strong>{file.name}</strong><span>{formatFileSize(file.size)} · {file.type || 'File'}</span></div><button aria-label={`Remove ${file.name}`} onClick={() => setFiles(current => current.filter((_, i) => i !== index))}><X /></button></div>)}</div>
          <div className="security-option"><div><Checkbox id="protect" checked={protectedTransfer} onCheckedChange={value => setProtectedTransfer(value === true)} /><label htmlFor="protect"><Lock /><span><strong>Protect with a passcode</strong><small>The recipient must enter a 6-digit code</small></span></label></div>{protectedTransfer && <InputOTP maxLength={6} value={passcode} onChange={setPasscode}><InputOTPGroup>{[0,1,2,3,4,5].map(index => <InputOTPSlot key={index} index={index} />)}</InputOTPGroup></InputOTP>}</div>
          <Button className="primary-action" onClick={createLink} disabled={creating || (protectedTransfer && passcode.length !== 6)}>{creating ? <><Loader2 className="animate-spin" /> Creating secure room…</> : <>Create secure link <ArrowRight /></>}</Button><p className="action-note"><ShieldCheck /> Your files never touch our server</p>
        </div>}
      </> : <div className="share-state">
        <div className={`state-icon ${complete ? 'success' : ''}`}>{complete ? <CheckCircle2 /> : <Link2 />}</div><div className="state-copy"><span>{complete ? 'Transfer complete' : 'Your link is ready'}</span><h2>{complete ? 'Delivered, directly.' : 'Share it with your recipient'}</h2><p>{complete ? `${files.length} ${files.length === 1 ? 'file has' : 'files have'} arrived safely.` : 'Keep this tab open while your files transfer.'}</p></div>
        {!complete && <div className="link-box"><span>{shareUrl}</span><Button onClick={copyLink}>{copied ? <Check /> : <Copy />}{copied ? 'Copied' : 'Copy link'}</Button></div>}
        {protectedTransfer && !complete && <div className="code-callout"><Lock /><span>Passcode</span><strong>{passcode.slice(0,3)} {passcode.slice(3)}</strong><small>Share this separately</small></div>}
        <div className="connection-panel"><div className="connection-top"><i className={connection === 'connected' ? 'connected' : ''} /><div><strong>{complete ? 'Transfer finished' : transferring ? 'Sending files…' : waitingForCode ? 'Recipient connected' : 'Waiting for recipient'}</strong><span>{waitingForCode ? 'Waiting for the passcode' : participants > 1 ? 'Secure connection established' : 'They’ll connect when they open the link'}</span></div><b>{progress ? `${Math.round(progress.percentage)}%` : ''}</b></div>{progress && <Progress value={progress.percentage} />}{progress && <div className="progress-meta"><span>{progress.currentFileName}</span><span>{formatFileSize(progress.transferred)} / {formatFileSize(progress.total)}</span></div>}</div>
        <Button variant="outline" className="reset-action" onClick={reset}><RotateCcw /> {complete ? 'Send more files' : 'Start over'}</Button>
      </div>}
    </section>
  </div>;
}
