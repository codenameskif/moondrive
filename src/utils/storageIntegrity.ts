/** Accidental-corruption checksum, not authentication or encryption. */
export function storageDigest(raw:string):string{
  let hash=2166136261;
  for(let i=0;i<raw.length;i++)hash=Math.imul(hash^raw.charCodeAt(i),16777619);
  return (hash>>>0).toString(16).padStart(8,'0')+':'+raw.length;
}
export function validCheckpoint(raw:string|null,now=Date.now()):unknown|null{
  if(!raw)return null;
  try{
    const o=JSON.parse(raw);
    if(!o||!Number.isFinite(o.createdAt)||o.createdAt>now+60_000||now-o.createdAt>90*86400_000||!o.backup)return null;
    if(o.schema!==undefined&&o.schema!==2)return null;
    if(o.schema===2&&(typeof o.checksum!=='string'||storageDigest(JSON.stringify(o.backup))!==o.checksum))return null;
    return o.backup;
  }catch{return null;}
}
