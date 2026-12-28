import { FileArchiveIcon, FileAudioIcon, FileCodeIcon, FileDocIcon, FileIcon as FileAnyIcon, FileImageIcon, FilePdfIcon, FilePptIcon, FileTextIcon, FileVideoIcon, FileXlsIcon, type Icon } from '@phosphor-icons/react';

/* Browsers often leave the type empty, so the file extension decides first. */
const KINDS: [Icon, RegExp, RegExp?][] = [
  [FileImageIcon, /^(jpe?g|png|gif|webp|avif|heic|heif|svg|bmp|tiff?|raw|dng|cr[23]|nef|arw|psd)$/, /^image\//],
  [FileVideoIcon, /^(mp4|mov|mkv|webm|avi|m4v)$/, /^video\//],
  [FileAudioIcon, /^(mp3|wav|flac|aac|m4a|ogg|aiff?)$/, /^audio\//],
  [FilePdfIcon, /^pdf$/, /pdf$/],
  [FileArchiveIcon, /^(zip|rar|7z|tar|gz|bz2|xz|dmg|iso)$/, /zip|compressed|x-tar/],
  [FileDocIcon, /^(docx?|pages|odt|rtf)$/],
  [FileXlsIcon, /^(xlsx?|csv|numbers|ods)$/],
  [FilePptIcon, /^(pptx?|key|odp)$/],
  [FileCodeIcon, /^([cm]?[jt]sx?|json|html?|css|py|rb|go|rs|c|h|cpp|java|swift|kt|php|sh|ya?ml|toml|xml|sql|lua)$/],
  [FileTextIcon, /^(txt|md|log)$/, /^text\//],
];

export function FileIcon({ name, type }: { name: string; type: string }) {
  const extension = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  const kind = KINDS.find(([, byName]) => byName.test(extension)) ?? KINDS.find(([, , byType]) => byType?.test(type));
  const Kind = kind?.[0] ?? FileAnyIcon;
  return <Kind size={24} weight="regular" />;
}
