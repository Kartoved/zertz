import { useEffect, useRef, useState } from 'react';
import { Award, ChevronRight } from 'lucide-react';
import { API_BASE, authHeaders, safeJson } from '../../db/apiClient';
import { Collection, medals, progress, useLabels, type Preferences, type Results } from './Collection';
import Medal from './Medal';

async function update(url:string, body:Preferences | {zone:string}) {
  const response = await fetch(url,{method:'PUT',headers:authHeaders(),body:JSON.stringify(body)});
  if (!response.ok) throw new Error('Failed to update achievements');
}

export default function ProfileAchievements({id, own}:{id:number; own:boolean}) {
  const { heading, k, unavailable, tr } = useLabels();
  const [data,setData] = useState<Results>();
  const [error,setError] = useState(false);
  const [attempt,retry] = useState(0);
  const [open,setOpen] = useState(false);
  const modal = useRef<HTMLDialogElement>(null);
  const url = API_BASE+'/api/players/'+id+'/achievements';
  useEffect(()=>{
    const controller = new AbortController();
    const read = async () => {
      const response = await fetch(url,{signal:controller.signal});
      if (!response.ok) throw new Error('Achievements unavailable');
      return safeJson<Results>(response);
    };
    async function load() {
      setError(false);
      setData(undefined);
      const results = await read();
      if (controller.signal.aborted) return;
      setData(results);
      if (!own || results.localized) return;

      // Local-time medals are optional. A failed sync must not hide the collection.
      try {
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        if (!zone) return;
        await update(url,{zone});
        const refreshed = await read();
        if (!controller.signal.aborted) {
          setData(current => current && {
            ...refreshed, favorites: current.favorites, title: current.title,
          });
        }
      } catch {
        // Retry on the next profile visit.
      }
    }
    load().catch(()=>{if (!controller.signal.aborted) setError(true);});
    return ()=>controller.abort();
  },[url,own,attempt]);
  const title = medals.find(m=>m.id===data?.title)?.title[k];
  const save = async (prefs:Preferences) => {
    await update(url,prefs);
    setData(prev=>prev && {...prev,...prefs});
  };
  return <>
    {title && <div className="text-sm italic text-gray-600 dark:text-gray-300">{title}</div>}
    <button className="w-full rounded-xl px-3 py-2 flex items-center gap-2 text-sm bg-gray-50 dark:bg-gray-700 hover:ring-1 hover:ring-indigo-400"
      onClick={()=>{if(error) retry(n=>n+1); else if(data){setOpen(true);modal.current?.showModal();}}}>
      <Award className="text-indigo-600 dark:text-indigo-300 shrink-0" size={19}/>
      <span className="font-semibold">{heading}</span>
      <span className="text-xs text-gray-500 dark:text-gray-300">{data?progress(data):error?tr('Повторить','Retry','Reprovi'):'…'}</span>
      <span className="ml-auto flex">
        {data?.favorites.map(key=>{
          const m = medals.find(m=>m.id===key);
          return m && <span key={key} className="w-6 sm:w-8" title={m.name[k]}><Medal emblem={m.id} color={m.color}/></span>;
        })}
      </span>
      <ChevronRight size={16}/>
    </button>
    {error && <div className="text-xs text-red-500">{unavailable}</div>}
    <dialog ref={modal} className="zz-medals-window" aria-label={heading} onClose={event=>{if(event.target===event.currentTarget) setOpen(false);}}>
      {open && data && <Collection data={data} save={own?save:undefined} close={()=>modal.current?.close()}/>}
    </dialog>
  </>;
}
