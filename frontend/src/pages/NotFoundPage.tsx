import { PlusIcon } from '@phosphor-icons/react';
import { Stage } from '@/components/Stage';

export function NotFoundPage() {
  return <Stage say="Nothing here." head={1} broken>
    <div className="row"><a className="primary" href="/"><PlusIcon />Send something</a></div>
  </Stage>;
}
