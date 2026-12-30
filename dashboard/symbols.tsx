// The eight department symbols of the brand book, in two tones of their color, and three for the businesses.
const S = {
  sales: <><path className="b" d="M4 34h8v10H4zM18 28h8v16h-8zM32 20h8v24h-8z" /><path className="l" d="M5 22l9-9 6 6L36 6M27 5h10v10" /></>,
  marketing: <><path className="b" d="M4 15h10v15H6a2 2 0 0 1-2-2zM10 34h8l4 10h-8z" /><path className="a" d="M18 14 38 4a2 2 0 0 1 2 2v33a2 2 0 0 1-2 2L18 31z" /></>,
  support: <><path className="l" d="M10 26v-6a14 14 0 0 1 28 0v6" /><path className="b" d="M4 25h12v18H7a3 3 0 0 1-3-3zM32 25h12v15a3 3 0 0 1-3 3h-9z" /></>,
  finance: <><path className="a" d="M4 17 24 4l20 13zM3 39h42v5H3z" /><path className="b" d="M9 21h7v14H9zM20.500 21h7v14h-7zM32 21h7v14h-7z" /></>,
  people: <><circle className="a" cx="19" cy="14" r="9" /><path className="a" d="M3 44c0-10 6-16 16-16s16 6 16 16z" /><path className="b" d="M36 8h5v7h7v5h-7v7h-5v-7h-7v-5h7z" transform="translate(-1 0)" /></>,
  dev: <><path className="l" d="M14 12 4 24l10 12M34 12l10 12-10 12" /><path className="m" d="M28 6 20 42" /></>,
  ops: <><path className="m" d="M5 11h38M5 24h38M5 37h38" /><circle className="a" cx="31" cy="11" r="6" /><circle className="a" cx="15" cy="24" r="6" /><circle className="a" cx="27" cy="37" r="6" /></>,
  legal: <><path className="l" d="M24 5v36M14 43h20M10 13h28" /><path className="b" d="M2 29h17a8.500 8.500 0 0 1-17 0zM29 29h17a8.500 8.500 0 0 1-17 0z" /><path className="t" d="M10.500 14 4 29M10.500 14 17 29M37.500 14 31 29M37.500 14 44 29" /></>,
  // The building of Agent Office: each floor is a department
  office: <><path className="b" d="M3 17 27 5v8L3 23zM3 26l24-9v8L3 32zM3 35l24-6v8l-24 3z" /><path className="a" d="M30 5l14 9v7l-14-8zM30 17l14 7v7l-14-6zM30 29l14 5v7l-14-3z" /></>,
  energy: <><path className="b" d="M6 6h22v38H6z" /><path className="a" d="M31 20 19 38h10l-3 9 15-20H30l5-10z" transform="translate(1 -3)" /></>,
  holding: <><path className="a" d="M16 4h16v13H16z" /><path className="b" d="M3 31h16v13H3zM29 31h16v13H29z" /><path className="t" d="M24 17v7M11 31v-7h26v7" /></>,
  book: <><path className="b" d="M5 7h17v35H5z" /><path className="a" d="M26 7h17v35H26z" /></>,
} as const;

export type SymbolName = keyof typeof S;
export const Mark = ({ name }: { name: SymbolName }) => <svg className="bd-symbol" viewBox="0 0 48 48" aria-hidden>{S[name] ?? S.book}</svg>;
