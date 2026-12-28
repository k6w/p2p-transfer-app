export function Passcode({ code }: { code: string }) {
  return <p className="code"><span>Passcode</span><b>{code.slice(0, 3)} {code.slice(3)}</b></p>;
}
