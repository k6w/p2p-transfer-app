import type { ReactNode } from 'react';
import { formatSize } from '@/lib/format';
import type { FileMeta } from '@/lib/transfer';
import { FileIcon } from './FileIcon';

export function FileList<T extends FileMeta>({ files, action }: { files: T[]; action?: (file: T, index: number) => ReactNode }) {
  return <ul className="files" tabIndex={files.length > 4 ? 0 : undefined} aria-label="Files">
    {files.map((file, index) => <li key={`${index}-${file.name}`}>
      <FileIcon name={file.name} type={file.type} /><span title={file.name}>{file.name}</span><small>{formatSize(file.size)}</small>{action?.(file, index)}
    </li>)}
  </ul>;
}
