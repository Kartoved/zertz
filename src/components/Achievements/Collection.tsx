import { useRef, useState } from 'react';
import { Check, Star, X } from 'lucide-react';
import catalogue from '../../../shared/achievements.json';
import { useI18n } from '../../i18n';
import Medal, { type Emblem } from './Medal';
import type { MarbleColor } from '../../game/types';
import './collection.css';

export type Preferences = { favorites: string[]; title: string | null };
export type Results = Preferences & {
  earned: Record<string, {at: string; room?: number; tournament?: number}>;
  stats: Record<string, number>;
  counts: Record<string, number>;
  total: number;
  localized: boolean;
};
type Props = {
  data: Results;
  save?: (prefs: Preferences) => Promise<void>;
  close?: () => void;
  preview?: boolean;
};
export const medals = catalogue as (typeof catalogue[number] & { id: Emblem; color: MarbleColor })[];
type Item = typeof medals[number];
export function useLabels() {
  const { language, locale } = useI18n();
  const k = {ru:0,en:1,eo:2}[language];
  const tr = (ru:string,en:string,eo:string) => [ru,en,eo][k];
  const groups = [
    tr('Первые шаги','First steps','Unuaj paŝoj'),
    tr('Искусство взятия','Captures','Kaptoj'),
    tr('Изоляция','Isolation','Izolado'),
    tr('Палитра побед','Ways to win','Venkoformoj'),
    tr('Соперничество','Competition','Konkurado'),
    tr('Турниры','Tournaments','Turniroj'),
    tr('Секретные','Secret','Sekretaj'),
    tr('Особые','Special','Specialaj'),
  ];
  return { k, tr, groups, locale, heading:tr('Достижения','Achievements','Atingoj'),
    unavailable:tr('Не удалось загрузить достижения','Could not load achievements','Ne eblis ŝargi atingojn') };
}

export function progress(data: Results) {
  const core = medals.filter(m=>m.group!==7);
  return core.filter(m=>data.earned[m.id]).length+' / '+core.length;
}

export function Collection({data, save, close, preview}: Props) {
  const {k,tr,groups,locale,heading} = useLabels();
  const [filter,setFilter] = useState(0);
  const [selected,select] = useState<Item>(medals.find(m=>data.earned[m.id]) ?? medals[0]);
  const [busy,setBusy] = useState(false);
  const [failed,setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const fav = tr('Избранное','Favorites','Plej ŝatataj');
  const filters = [tr('Все','All','Ĉiuj'),tr('Полученные','Earned','Ricevitaj'),tr('В процессе','In progress','Progresantaj'),groups[7],fav+' · '+data.favorites.length+'/3'];
  const isSecret = (m: Item) => m.group === 6 && !data.earned[m.id];
  const amount = (m: Item) => Math.min(data.stats[m.metric] || 0, m.target);
  const list = medals.filter(m=> !filter || (filter===1 ? data.earned[m.id] :
    filter===2 ? !isSecret(m) && !data.earned[m.id] && amount(m)>0 : filter===3 ? m.group===7 : data.favorites.includes(m.id)));
  const item = list.includes(selected) ? selected : list[0];
  const unnamed = tr('Секретное достижение','Secret achievement','Sekreta atingo');
  const closeText = tr('Закрыть','Close','Fermi');
  const finish = data.earned[item?.id];
  const favorite = data.favorites.includes(item?.id);
  const active = data.title===item?.id;
  const stone = {black:tr('Обсидиан','Obsidian','Obsidiano'),gray:tr('Гранит','Granite','Granito'),white:tr('Мрамор','Marble','Marmoro')};
  const image = (m:Item) => isSecret(m) ? <div className="secret">?</div> : <Medal emblem={m.id} color={m.color}/>;
  async function change(prefs:Preferences) {
    if (!save || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await save(prefs);
      if (filter===4 && !prefs.favorites.includes(item.id)) dialog.current?.close();
    } catch { setFailed(true); } finally { setBusy(false); }
  }
  const details = item && <>
    <small>{groups[item.group]}{!isSecret(item) && ' · '+stone[item.color]}</small>
    <div className="hero" key={item.id}>{image(item)}</div>
    <h2>{isSecret(item)?unnamed:item.name[k]}</h2>
    <p>{isSecret(item)?tr('Условие откроется после получения.','Unlock to reveal the condition.','La kondiĉo aperos post ricevo.'):item.condition[k]}</p>
    {item.group>0 && item.id!=='pioneer' && <span className="rule">
      {['podium','champion','legend'].includes(item.metric)
        ? tr('Рейтинговый турнир · от 6 участников','Rated tournament · 6+ players','Rangita turniro · 6+ ludantoj')
        : tr('Только рейтинговые партии','Rated games only','Nur rangitaj partioj')}
    </span>}
    <div className="facts">
      {item.title.length>0 && <div>{tr('Титул','Title','Titolo')}<b>{item.title[k]}</b></div>}
      {!finish && !isSecret(item) && item.target>1 && <div>{tr('Прогресс','Progress','Progreso')}<b>{amount(item)} / {item.target}</b></div>}
      {finish && !preview && <div>{tr('Получено','Earned','Ricevita')}<b>{new Date(finish.at).toLocaleDateString(locale)}</b></div>}
      {!!data.total && !preview && <div>{tr('Доля игроков','Players','Ludantoj')}<b>{((data.counts[item.id]||0)/data.total).toLocaleString(locale,{style:'percent',maximumFractionDigits:2})}</b></div>}
      {finish?.room && <a href={'/room/'+finish.room}>{tr('Посмотреть партию','View game','Vidi partion')} ↗</a>}
      {finish?.tournament && <a href={'/tournaments/'+finish.tournament}>{tr('Турнир','Tournament','Turniro')} ↗</a>}
    </div>
    {finish && save && <>
      <button className="fav" aria-pressed={favorite} disabled={busy || (!favorite && data.favorites.length>=3)}
        onClick={()=>change({favorites:favorite?data.favorites.filter(id=>id!==item.id):[...data.favorites,item.id], title:data.title})}>
        {favorite?<Check size={17}/>:<Star size={17}/>}
        {favorite?tr('В избранном','Favorited','Ŝatata'): data.favorites.length>=3?fav+' 3 / 3':tr('В избранное','Add to favorites','Aldoni al ŝatataj')}
      </button>
      {item.title.length>0 && <button className="choose" disabled={busy} onClick={()=>change({favorites:data.favorites,title:active?null:item.id})}>
        {active?tr('Снять титул','Remove title','Forigi titolon'):tr('Выбрать титул','Use title','Elekti titolon')}
      </button>}
    </>}
    {failed && <p role="alert">{tr('Не удалось сохранить','Save failed','Konservado malsukcesis')}</p>}
  </>;
  return <div className="zz-collection">
    <div className="intro">
      <h1>{heading} <span>{preview?'· '+medals.length:progress(data)}</span></h1>
      {close && <button aria-label={closeText} onClick={close}><X/></button>}
    </div>
    <div className="filters">
      {filters.map((label,i)=><button key={i} aria-pressed={filter===i} onClick={()=>setFilter(i)}>{label}</button>)}
    </div>
    {!list.length ? <p>{tr('Здесь пока нет медалей','No medals yet','Ankoraŭ neniuj medaloj')}</p> :
    <div className="layout">
      <div className="shelf">
        {groups.map((name,index)=>{
          const entries = list.filter(m=>m.group===index);
          if(!entries.length) return null;
          return <section key={name}>
            <h3>{name} <span>{entries.filter(m=>data.earned[m.id]).length} / {entries.length}</span></h3>
            <div className="grid">
              {entries.map(m=>{
                const locked=!data.earned[m.id];
                return <button key={m.id} aria-pressed={m===item}
                  className={'tile'+(locked?' unavailable':'')}
                  onClick={()=>{
                    select(m);setFailed(false);
                    if(matchMedia('(max-width:760px)').matches) dialog.current?.showModal();
                  }}>
                  {data.favorites.includes(m.id) && <Star className="star" size={15} fill="currentColor"/>}
                  <div className="art">
                    {image(m)}
                    {locked && !isSecret(m) && amount(m)>0 && <svg viewBox="0 0 100 100" className="progress">
                      <circle cx="50" cy="50" r="49" pathLength="100" strokeDasharray={100*amount(m)/m.target+' 100'} stroke="currentColor" strokeWidth="2" fill="none"/>
                    </svg>}
                  </div>
                  <b>{isSecret(m)?unnamed:m.name[k]}</b>
                  <span>{locked && !isSecret(m) && m.target>1?amount(m)+' / '+m.target: isSecret(m)?'· · ·':stone[m.color]}</span>
                </button>;
              })}
            </div>
          </section>;
        })}
      </div>
      <aside>{details}</aside>
      <dialog ref={dialog}>
        <button className="close" aria-label={closeText} onClick={()=>dialog.current?.close()}><X/></button>
        {details}
      </dialog>
    </div>}
  </div>;
}
