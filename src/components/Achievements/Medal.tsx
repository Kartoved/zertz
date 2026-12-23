import { useId } from 'react';
import { Marble, MarbleDefs } from '../Board/marbleStyle';
import type { MarbleColor } from '../../game/types';

const symbols = {
  blood: <><path d="M0-40C-6-21-27-7-27 9a27 27 0 0 0 54 0C27-7 6-21 0-40ZM-15 8q0 13 13 15"/></>,
  taste: <><path d="M-34-23L0 33 34-23M-20-26L0 7 20-26M-15 36h30"/><circle cx="0" cy="-23" r="8"/></>,
  large: <><path d="M0-41L36-21V21L0 41-36 21V-21ZM0-27L23-14V14L0 27-23 14V-14ZM0-41v14M0 27v14M23 14l13 7M-23 14l-13 7M23-14l13-7M-23-14l-13-7"/><circle cx="0" cy="0" r="10"/></>,
  slow: <><path d="M-23-35h46M-23 35h46M-18-34C-18 5 18-5 18 34M18-34C18 5-18-5-18 34M-11-20h22M-10 27L0 18 10 27Z"/></>,
  explorer: <><path d="M-11-10L25-32 11 10-25 32ZM-11-10L11 10M0-42v8M0 42v-8M-42 0h8M42 0h-8"/><circle cx="0" cy="0" r="35"/></>,
  triple: <><path d="M-37 18L-12-25 13 18 37-25M26-22l11-3 3 11"/><circle cx="-24" cy="13" r="6"/><circle cx="0" cy="-19" r="6"/><circle cx="26" cy="13" r="6"/></>,
  devour: <><path d="M-37-10Q-15-47 18-26T26 18Q7 45-19 24T-18-9Q-4-22 9-9T0 9"/><circle cx="-35" cy="-11" r="5"/><circle cx="19" cy="-25" r="5"/><circle cx="25" cy="18" r="5"/><circle cx="-18" cy="24" r="5"/></>,
  chain: <><path d="M-30 17L-17-20 20-27 32 10 0 31-30 17 20-27 0 31-17-20 32 10Z"/><circle cx="-30" cy="17" r="6"/><circle cx="-17" cy="-20" r="6"/><circle cx="20" cy="-27" r="6"/><circle cx="32" cy="10" r="6"/><circle cx="0" cy="31" r="6"/></>,
  island: <><path d="M-39 10Q-17-24 0 4Q17 31 39-8M-29 23q13-17 25-2T23 27"/><circle cx="17" cy="-20" r="13"/><circle cx="-21" cy="-27" r="5"/></>,
  archipelago: <><path d="M-35-16l14-10 12 8-2 15-18 6-8-8ZM4-18l19-12 13 14-12 11-16-2ZM-8 12l16-8 19 14-7 12-22 4-9-8Z"/><circle cx="-21" cy="-11" r="4"/><circle cx="8" cy="20" r="5"/></>,
  last: <><path d="M-33-18a38 38 0 1 0 66 0M-22-12a25 25 0 1 0 44 0M0-37v30m-9-8L0-6l9-9"/><circle cx="0" cy="9" r="5"/></>,
  splendid: <><path d="M-36 19q9-7 18 0t18 0 18 0 18 0M-29 31q7-5 14 0t15 0 15 0 14 0M0-43v7M-23-34l5 6M23-34l-5 6M-34-12h8M34-12h-8"/><circle cx="0" cy="-10" r="15"/></>,
  lord: <><path d="M-34-17l7 26h54l7-26L15-4 0-28-15-4ZM-24 17h48M-27 29q7-6 14 0t13 0 13 0 14 0"/><circle cx="0" cy="-37" r="4"/></>,
  ivory: <><path d="M0-42v18M0 42v-18M-42 0h18M42 0H24M-16 0L0-16 16 0 0 16Z"/><circle cx="-20" cy="-20" r="7"/><circle cx="20" cy="-20" r="7"/><circle cx="-20" cy="20" r="7"/><circle cx="20" cy="20" r="7"/></>,
  shades: <><path d="M-32 0L-23-10M-10-23L0-34 10-23M23-10L32 0 23 10M10 23L0 34-10 23M-23 10L-32 0"/><circle cx="-16" cy="-17" r="8"/><circle cx="16" cy="-17" r="8"/><circle cx="0" cy="0" r="8"/><circle cx="-16" cy="17" r="8"/><circle cx="16" cy="17" r="8"/></>,
  shadow: <><path d="M0-18L16-9V9L0 18-16 9V-9Z"/><circle cx="0" cy="-32" r="7"/><circle cx="28" cy="-16" r="7"/><circle cx="28" cy="16" r="7"/><circle cx="0" cy="32" r="7"/><circle cx="-28" cy="16" r="7"/><circle cx="-28" cy="-16" r="7"/></>,
  roads: <><path d="M-34 28L0-37 34 28ZM-28 16h56M-17-5h34M-10 28V13a10 10 0 0 1 20 0v15M-40 35h80"/></>,
  mage: <><path d="M-35 33L8-10M-27 38L13-4M17-37l5 13 13 5-13 5-5 13-5-13-13-5 13-5ZM-20-28v16M-28-20h16M23 11v14M16 18h14"/></>,
  cardinal: <><path d="M0-37Q-34-13-26 9L-19 21H19L26 9Q34-13 0-37ZM0-34V3M-17 31h34M-26 8L0-2 26 8M-19 21l-8 15M19 21l8 15"/></>,
  ruler: <><path d="M-29 32H29L23 20H-23ZM-21 18L-31-23H-17V-9H-7V-29H7V-9H17V-23H31L21 18ZM-3 18V6h6v12"/></>,
  perfect: <><path d="M0-30V30M-17 33H17M-32-18H32M-25-17L-39 8H-11ZM25-17L11 8H39ZM-39 8q14 18 28 0M11 8q14 18 28 0"/><circle cx="0" cy="-32" r="6"/></>,
  wave: <><path d="M-40 9Q-8-55 29-19Q3-27 1 0T37 11M-35 21Q-16-9-9 9T30 25M-22 32Q-16 23-5 32T16 34"/></>,
  unstoppable: <><path d="M-33-20L-12 0-33 20M-15-29L14 0-15 29M5-32L37 0 5 32"/></>,
  unbeaten: <><path d="M0-38Q14-28 31-27V-2Q31 21 0 39Q-31 21-31-2V-27Q-14-28 0-38ZM-16-2L-4 11 18-13"/></>,
  odds: <><path d="M-38 22L-12-18 0 0 15-29 39 22ZM-22 22L0 0M7-13L16-6 23-13M-22 32H22"/></>,
  giant: <><path d="M-36 24L-17-1-3 18 11-30 35 24ZM-37 33H36M-33 4Q-28-32-3-30M-11-36l10 6-8 8"/><circle cx="10" cy="-17" r="3"/></>,
  tough: <><path d="M0-34C-36-34-44 7-19 25L0 37 19 25C44 7 36-34 0-34ZM0-33L-6-17 3-5-4 9 0 35M-18-15q-11 18 2 29M18-15q11 18-2 29"/></>,
  thousand: <><path d="M0-42v9M-39 20l8-4M39 20l-8-4"/><circle cx="0" cy="-15" r="23"/><circle cx="-15" cy="12" r="23"/><circle cx="15" cy="12" r="23"/></>,
  arena: <><path d="M-38-10V11Q0 45 38 11V-10M-26 0v18M-9 4v22M9 4v22M26 0v18M-38-10a38 16 0 1 0 76 0a38 16 0 1 0-76 0M-22-6q22-14 44 0"/></>,
  risk: <><path d="M7-40L-29 8H-5L-12 40 31-12H6Z"/></>,
  sand: <><path d="M-28 32L20-23M28 32L-20-23M-33 12l23 19M33 12L10 31M11-27L29-37 23-18M-11-27L-29-37-23-18"/><circle cx="0" cy="-25" r="6"/></>,
  podium: <><path d="M-39 24V0H-14V-18H14V8H39V24ZM-14 0V24M14 8V24M-29 32H29"/><circle cx="0" cy="-31" r="7"/></>,
  legend: <><path d="M0-42L10-14 40-12 17 7 24 36 0 20-24 36-17 7-40-12-10-14ZM0-22V20M-21-6L0 8 21-6"/></>,
  thread: <><path d="M-28-17A33 33 0 1 0 28-17M0-33v31l18 9M-9-40h18M-32-27l-6 7M32-27l6 7"/><circle cx="0" cy="0" r="5"/></>,
  pioneer: <><path d="M-28 36L-10-38M-11-33Q-2-40 10-29T36-22L29 5Q19 13 5 2T-18-5M-39 36h25"/><circle cx="0" cy="24" r="4"/><circle cx="16" cy="30" r="4"/><circle cx="30" cy="21" r="4"/></>,
  newyear: <><path d="M0-42V42M-36-21L36 21M36-21L-36 21M-11-34L0-24 11-34M-11 34L0 24 11 34M-35-8L-21-12-24-26M35 8L21 12 24 26M35-8L21-12 24-26M-35 8L-21 12-24 26"/><circle cx="0" cy="0" r="13"/></>,
};
export type Emblem = keyof typeof symbols | 'debut' | 'double' | 'rift' | 'balance' | 'champion' | 'night';
type Props = { emblem: Emblem; color: MarbleColor };

function engraving(emblem: Emblem) {
  switch (emblem) {
    default: return symbols[emblem];
    case 'debut': return <>
      <ellipse cy="14" rx="34" ry="13"/>
      <path d="M-34 14v7a34 13 0 0 0 68 0v-7M0-36v6"/>
      <circle cy="-10" r="15"/>
      <path d="M-8-11q1-6 7-7"/>
    </>;
    case 'double': return <g transform="rotate(-32)">
      <path d="M-37 12Q-18-41 0 12Q18-41 37 12M27 8l10 5 3-11"/>
      <circle cx="-18" cy="8" r="8"/><circle cx="18" cy="8" r="8"/>
    </g>;
    case 'rift': return <>
      <path d="M-4-38l-30 17v39l20 12 10-16-8-6L0-7l-9-8zM8 38l28-17v-39L14-31 6-17l10 8L2 6l9 7z"/>
      <circle cx="-21" cy="-8" r="5"/><circle cx="24" cy="0" r="5"/><circle cx="19" cy="16" r="5"/>
    </>;
    case 'balance': return <>
      <path d="M-28 7l16-27M12-20L28 7M-14 24h28"/>
      <circle cy="-23" r="13"/><circle cx="-24" cy="18" r="13"/><circle cx="24" cy="18" r="13"/>
    </>;
    case 'champion': return <>
      <path d="M-19-24h38C19 12 9 13 0 15c-9-2-19-3-19-39ZM-19-17h-12q0 22 18 22M19-17h12q0 22-18 22M0 15v11m-13 4h26M-11-15v6"/>
      <path d="M-7 38Q-39 32-40 1M7 38Q39 32 40 1" strokeWidth="2"/>
      {[-1,1].map(d=><g key={d} transform={`scale(${d} 1)`} fill="currentColor" stroke="none">
        <path d="M17 35Q5 32 7 21q9 4 10 14M27 29Q14 23 19 14q7 5 8 15M34 21Q25 14 31 6q5 7 3 15M37 17Q37 7 46 3q0 10-9 14M29 29q6-11 16-10-4 10-16 10M15 37q11-8 21-4-8 7-21 4"/>
      </g>)}
    </>;
    case 'night': return <>
      <path d="M5-34A35 35 0 1 0 34 13A28 28 0 0 1 5-34Z"/>
      <path d="M21-27l3 9 9 3-9 3-3 9-3-9-9-3 9-3Z" fill="currentColor" strokeWidth="1"/>
      <circle cx="-15" cy="12" r="6"/>
    </>;
  }
}

const materials = {
  black: ['#465462','#202c39','#0b1420','#dbe4ec'],
  gray: ['#d5d9da','#a3acb1','#76838e','#24313b'],
  white: ['#fffef8','#f2efe6','#ccc9c0','#364047'],
};

export default function Medal({ emblem, color }: Props) {
  const id = 'medal'+useId().replace(/:/g,'');
  const paint = (part: string) => `url(#${id}-${part})`;
  const [light, mid, dark, ink] = materials[color];
  const mark = engraving(emblem);
  return <svg viewBox="-100 -100 200 200" aria-hidden="true" className="medal">
    {emblem === 'balance' || color !== 'white' ? <MarbleDefs prefix={id}/> : null}
    <defs>
      <linearGradient id={id+'-rim'} x2=".75" y2="1">
        {['#121f29','#54616a','#263641','#101b24','#070f16','#394751'].map((c,i)=>
          <stop key={i} offset={i/5} stopColor={c}/>)}
      </linearGradient>
      <linearGradient id={id+'-edge'} x2=".4" y2="1">
        <stop stopColor="#fff" stopOpacity=".78"/><stop offset=".45" stopColor="#fff" stopOpacity=".05"/>
        <stop offset=".85" stopOpacity=".65"/><stop offset="1" stopOpacity=".9"/>
      </linearGradient>
      <radialGradient id={id+'-face'} cx=".32" cy=".22" r=".85">
        <stop stopColor={light}/><stop offset=".68" stopColor={mid}/><stop offset="1" stopColor={dark}/>
      </radialGradient>
      <g id={id+'-art'} stroke="currentColor" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="3.5">
        {mark}
      </g>
    </defs>
    <circle r="94" cy="2" fill="#09141c"/>
    <circle r="93" fill={paint('rim')} stroke={paint('edge')} strokeWidth="2"/>
    <circle r="86" fill="none" stroke={paint('edge')} strokeWidth="1.2"/>
    <circle r="78" stroke={paint('edge')} strokeWidth="3" transform="rotate(180)" fill="#0a1117"/>
    <circle r="73" fill={paint('face')} stroke={paint('edge')} strokeWidth="2"/>
    {color!=='white' && <g opacity={color === 'gray' ? 0.23 : 0.32} transform="scale(.45)">
      <circle r="161" fill={paint('mb-'+color+'-speck')}/>
    </g>}
    <g fill="none" stroke={ink} opacity=".48">
      <circle r="63" strokeWidth=".9"/>
      {Array.from({length:6},(_,i)=><path key={i} transform={`rotate(${60*i})`} d="M0-67v8" strokeWidth="2"/>)}
    </g>
    <g transform="scale(1.12)">
      <use href={'#'+id+'-art'} y="1" color="#fff" opacity=".55"/>
      <use href={'#'+id+'-art'} color={ink}/>
      {emblem==='balance' && (['white','gray','black'] as const).map((c,i)=>
        <g key={c} transform={['translate(0 -23)','translate(-24 18)','translate(24 18)'][i]}>
          <Marble prefix={id} color={c} r={11.6}/>
        </g>)}
    </g>
  </svg>;
}
