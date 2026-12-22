import Sleigh from './Sleigh';
import { memo } from 'react';

const trees = (count: number, y: number, color: string) => (
  <g fill={color}>
    {Array.from({ length: count }, (_, i) => {
      const x = i * 1640 / count - 16;
      const height = 32 + (i * 53 % 69);
      return <use key={i} href="#ny-fir" transform={`translate(${x} ${y + Math.sin(i * 0.17) * 18}) scale(${height / 100})`} />;
    })}
  </g>
);

function Pine({ x, y, scale = 1 }: { x: number; y: number; scale?: number }) {
  return <use href="#ny-pine" transform={`translate(${x} ${y}) scale(${scale})`} />;
}

function ChristmasTree() {
  return (
    <g transform="translate(682 315)">
      <ellipse rx="112" ry="12" fill="#23596a" opacity=".16" />
      <rect x="-11" y="-56" width="22" height="56" rx="4" fill="#754637" />
      {[3, 2, 1, 0].map(i => {
        const w = 40 + i * 20;
        return (
          <g key={i} transform={`translate(0 ${-166 + i * 44})`}>
            <path d={`M0 -72 Q${-w * .5} -25 ${-w} 4 Q0 40 ${w} 4 Q${w * .5} -25 0 -72`} fill="url(#ny-evergreen)" />
            <path d={`M${-w} 4 Q${-w * .55} -22 0 -72 Q${w * .5} -25 ${w} 4 Q${w * .6} 15 ${w * .46} 1 Q${w * .15} 12 0 -5 Q${-w * .2} 15 ${-w * .49} 4 Q${-w * .7} 15 ${-w} 4`} fill="var(--ny-snow)" />
            <path d={`M${-w * .78} -11 Q0 -30 ${w * .65} -20`} fill="none" stroke="#ffd28a" strokeWidth="1.7" />
            {Array.from({ length: i + 4 }, (_, j) => {
              const t = j / (i + 3);
              return <use key={j} href="#ny-bulb" x={w * (t * 1.43 - .78)} y={-11 - 38 * t + 29 * t * t} />;
            })}
            {[-1, 1].map(side => <circle key={side} cx={side * w * .29} cy={side === 1 ? -10 : -31} r="6.5" fill="url(#ny-red)" />)}
          </g>
        );
      })}
      <circle className="ny-star-glow" cy="-237" r="48" fill="url(#ny-glow)" />
      <path className="ny-star" d="M0 -263 6 -247 24 -246 10 -234 15 -217 0 -227 -15 -217 -10 -234 -24 -246 -6 -247Z" fill="#ffce55" stroke="#fff5bc" strokeWidth="3" />
      {[-70, 28, 62].map((x, i) => (
        <g key={x} transform={`translate(${x} ${i === 1 ? -32 : -21}) scale(${i === 1 ? 1.3 : 1})`}>
          <rect width="33" height="26" rx="3" fill={i === 1 ? '#e4a034' : '#c93344'} />
          <path d="M16 0V26 M0 7H33 M16 0Q-1 -15 8 -12Q15 -10 16 0Q20 -16 27 -12Q33 -8 16 0" fill="none" stroke="#fff0b8" strokeWidth="4" />
        </g>
      ))}
    </g>
  );
}

function Cabin() {
  return (
    <g transform="translate(826 201)">
      <path className="ny-static-smoke" d="M141 -32 C87 -54 183 -74 133 -94 S117 -128 141 -142" fill="none" stroke="white" strokeWidth="13" opacity=".36" strokeLinecap="round" />
      {[0, 1, 2, 3, 4, 5].map(i => (
        <circle className="ny-smoke" key={i} cx="139" cy="-40" r="8" fill="white"
          style={{ animationDelay: `-${i * 1.2}s` }} />
      ))}
      <path fill="#804539" d="M130 -39H150V14H130Z" />
      <rect x="126" y="-43" width="28" height="10" rx="5" fill="var(--ny-snow)" />
      <path d="M0 49 54 -10 109 49V112H0Z" fill="#b55740" />
      <path d="M109 48H209V112H109Z" fill="#7e3a37" />
      {[60,72,84,96,108].map(y => <path key={y} d={`M0 ${y}h209`} stroke="#4b2833" strokeWidth="3" opacity=".33" />)}
      <path d="M52 -17H160L223 51H101Z" fill="#84b2c7" />
      <path d="M52 -21H161L220 39H106Z" fill="var(--ny-snow)" />
      <path d="M-12 54 53 -15 111 53H220" stroke="#512e32" strokeWidth="12" fill="none" />
      <path d="M-13 47 53 -22 112 45H220" stroke="var(--ny-snow)" strokeWidth="14" fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M16 111V71Q16 62 25 62H36Q43 62 43 71V111Z" fill="#58313a" />
      <circle cx="37" cy="86" r="2" fill="#ffd792" />
      <circle cx="54" cy="27" r="12" fill="#ffdc7d" stroke="#763933" strokeWidth="4" />
      <path d="M54 16v22M43 27h22" stroke="#9b4532" strokeWidth="3" />
      {[74,138,182].map(x => <g key={x} transform={`translate(${x} 80)`}>
        <circle className="ny-window" r="42" fill="url(#ny-glow)" />
        <rect x="-14" y="-17" width="28" height="34" rx="3" stroke="#572d34" strokeWidth="4" fill="#ffe292" />
        <path d="M-13 0h26M0 -16v32" stroke="#af5135" strokeWidth="3" />
        <rect x="-18" y="16" width="36" height="6" rx="3" fill="var(--ny-snow)" />
      </g>)}
      {Array.from({ length: 8 }, (_, i) => <use key={i} href="#ny-bulb" x={115 + i * 14} y={57} />)}
    </g>
  );
}

export default memo(function Landscape() {
  return (
    <div className="ny-landscape" aria-hidden="true">
      <svg viewBox="0 0 1600 400" preserveAspectRatio="none">
        <defs>
          <linearGradient id="ny-sky" x2="0" y2="1">
            <stop stopColor="var(--ny-sky)" stopOpacity="0" />
            <stop offset=".32" stopColor="var(--ny-sky)" />
            <stop offset=".61" stopColor="var(--ny-horizon)" />
          </linearGradient>
          <linearGradient id="ny-evergreen" x2=".9" y2=".4">
            <stop stopColor="#148476" /><stop offset="1" stopColor="#03443f" />
          </linearGradient>
          <radialGradient id="ny-glow">
            <stop stopColor="#ffdf75" /><stop offset="1" stopColor="#ffb444" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="ny-red" cx=".32" cy=".28" r=".75">
            <stop stopColor="#ffcbc0" /><stop offset=".4" stopColor="#ef4c43" /><stop offset="1" stopColor="#b42235" />
          </radialGradient>
          <g id="ny-bulb"><circle r="12" fill="url(#ny-glow)" /><circle r="3.5" fill="#fff4b8" /></g>
          <path id="ny-fir" d="M0 -100 -14 -61 -9 -63 -22 -34 -14 -37 -30 -3 Q0 3 30 -3 L14 -37 22 -34 9 -63 14 -61Z" />
          <g id="ny-pine">
            <path d="M-6 -40H6V0H-6Z" fill="#623f36" />
            {[3,2,1,0].map(i => (
              <g key={i} transform={`translate(0 ${i * 45 - 170}) scale(${.55 + i * .21} 1)`}>
                <path d="M0 -85 Q-24 -26 -64 0 Q0 28 64 0 Q23 -29 0 -85" fill={i % 2 ? 'var(--ny-branches)' : 'var(--ny-light)'} />
                <path d="M0 -85 Q-24 -26 -64 0 Q-48 9 -26 -7 Q-15 1 2 -17 Q28 4 33 -7 Q48 5 64 0 Q23 -29 0 -85" fill="var(--ny-snow)" />
              </g>
            ))}
          </g>
        </defs>
        <path fill="url(#ny-sky)" d="M0 0H1600V400H0Z" />
        <circle cx="864" cy="90" r="65" fill="url(#ny-glow)" opacity=".4" />
        <path d="M868 60a32 32 0 1 0 24 45 32 32 0 0 1-24-45" fill="#fff8cc" />
        {Array.from({length: 68}, (_,i) => <path key={i} transform={`translate(${i * 137 % 1600} ${16 + i * 53 % 193}) scale(${.35 + i % 3 * .35})`} d="M0 -8 1.6 -1.6 7 0 1.6 1.6 0 8 -1.6 1.6 -7 0 -1.6 -1.6Z" fill="white" />)}
        <path d="M0 220 175 93 278 162 409 88 598 209 730 122 849 198 1050 95 1230 200 1440 118 1600 174V400H0Z" fill="var(--ny-far)" opacity=".55" />
        <Sleigh />
        {trees(94, 268, 'var(--ny-far)')}
        {trees(75, 296, 'var(--ny-mid)')}
        <path d="M0 225Q301 204 606 278T1200 246Q1350 212 1600 237V400H0Z" fill="var(--ny-drift)" />
        {[90,210,367,458,531,773,1051,1136,1260,1400,1520].map((x,i) => <Pine key={x} x={x} y={303} scale={.48 + i * 7 % 5 * .123} />)}
        <path d="M0 313Q299 236 623 298T1250 288L1600 235V400H0Z" fill="var(--ny-snow)" />
        <Cabin />
        <path d="M720 340Q855 282 1010 311T1600 270V400H720Z" fill="var(--ny-snow)" />
        <path d="M849 312Q748 334 865 349T864 400H1024Q1056 362 888 344T860 312Z" fill="var(--ny-drift)" />
        <ChristmasTree />
        <Pine x={1106} y={355} scale={1.25} /><Pine x={1038} y={365} scale={.65} />
        <Pine x={513} y={386} scale={1.24} /><Pine x={575} y={365} scale={.52} />
        <path d="M0 280Q340 340 820 403H0ZM981 400Q1262 276 1600 287V400Z" fill="var(--ny-drift)" />
        <Pine x={342} y={412} scale={1.54} /><Pine x={1250} y={405} scale={1.55} />
      </svg>
    </div>
  );
});
