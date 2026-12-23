import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Moon, Sun } from 'lucide-react';
import { Collection, medals, useLabels, type Results } from './Collection';

function Preview() {
  const [dark,setDark] = useState(false);
  const {tr}=useLabels();
  const [data,setData]=useState<Results>(()=>({
    earned:Object.fromEntries(medals.map(m=>[m.id,{at:''}])), stats:{}, counts:{}, total:0, localized:true, favorites:[], title:null,
  }));
  return <div className={dark?'dark':''}>
    <div className="zz-preview">
      <div className="zz-preview-bar">
        <img src="/logo.png" width="32" height="32" alt=""/>
        <strong>ZÈRTZ</strong>
        <span>{tr('Пример коллекции','Sample collection','Ekzempla kolekto')}</span>
        <button onClick={()=>setDark(!dark)} aria-label={tr('Сменить тему','Switch theme','Ŝanĝi etoson')}>{dark?<Sun/>:<Moon/>}</button>
      </div>
      <Collection data={data} preview save={async prefs=>setData({...data,...prefs})}/>
    </div>
  </div>;
}
createRoot(document.getElementById('root')!).render(<Preview/>);
