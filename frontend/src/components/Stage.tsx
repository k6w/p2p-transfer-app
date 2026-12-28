import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Light, type LightProps } from './Light';

interface StageProps extends Omit<LightProps, 'line'> {
  /** The one thing the screen says. */
  say: string;
  /** Bytes moved so far, as a share of all bytes. Turns the headline into the number at the tip of the light. */
  progress?: number;
  /** Raise the line to make room for controls. */
  raised?: boolean;
  children?: ReactNode;
}

const percent = (value: number) => `${Math.floor(value * 100)}%`;

export function Stage({ say, progress, raised, children, ...light }: StageProps) {
  const text = progress === undefined ? say : percent(progress);
  useEffect(() => { document.title = progress === undefined ? 'Beam' : `${text} Beam`; }, [progress, text]);
  // Long lines may break in two on a phone; the type is sized to whatever has to fit.
  const words = text.split(' ');
  const longest = Math.max(...words.map(word => word.length), Math.ceil(text.length / 2) + 1);
  const style = { '--chars': text.length, '--chars-narrow': text.length > 9 ? longest : text.length } as CSSProperties;

  return <div className={`stage ${progress === undefined ? '' : 'moving'} ${light.broken ? 'broken' : light.head === 1 ? 'full' : ''}`} style={style}>
    <Light {...light} head={progress ?? light.head} line={raised ? .4 : .6} />
    <header>
      <Link to="/" className="logo" reloadDocument>beam</Link>
      <a href="https://github.com/k6w/p2p-transfer-app">GitHub</a>
    </header>
    <main>
      <div className="above">
        <h1 key={progress === undefined ? say : 'progress'} aria-label={progress === undefined ? undefined : say}>{text}</h1>
        <div className="floor" aria-hidden="true" key={progress === undefined ? `${say}-floor` : 'progress-floor'}>{text}</div>
      </div>
      <div className="below">{children}</div>
      {progress !== undefined && <div className="sr" role="progressbar" aria-label={say} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(progress * 100)} />}
      <p className="sr" role="status">{say}</p>
    </main>
  </div>;
}
