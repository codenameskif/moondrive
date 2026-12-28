import { createKvStore } from '../utils/idbStore';
import { validateGraph, MAX_GRAPH_BYTES, type GraphRoute, type Point, type Avoid, type RoadGraph } from './offlineGraph';
const storage=createKvStore({dbName:'moondrive_navigation_graph_v1',storeName:'graph'});
const KEY='active';
export async function importRoutingGraph(file: File): Promise<{name:string;bbox:[number,number,number,number];edges:number}> {
  if(file.size>MAX_GRAPH_BYTES) throw new Error('Graph too large');
  const raw=await new Promise<string>((resolve,reject)=>{
    const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsText(file);
  });
  const graph=validateGraph(JSON.parse(raw));
  if(!await storage.set(KEY,graph)) throw new Error('Persistent storage unavailable');
  window.dispatchEvent(new Event('moondrive:routing-graph-updated'));
  const bbox:[number,number,number,number]=[180,90,-180,-90];
  for(const [lat,lng] of graph.nodes){bbox[0]=Math.min(bbox[0],lng);bbox[1]=Math.min(bbox[1],lat);bbox[2]=Math.max(bbox[2],lng);bbox[3]=Math.max(bbox[3],lat);}
  return {name:graph.name,bbox,edges:graph.edges.length};
}
export const deleteRoutingGraph=()=>storage.delete(KEY);
export async function routeWithLocalGraph(points:Point[], avoid:Avoid[], signal?:AbortSignal):Promise<GraphRoute|null>{
  if(signal?.aborted || typeof Worker==='undefined')return null;
  const graph=await storage.get<RoadGraph>(KEY);
  if(!graph||signal?.aborted)return null;
  return new Promise(resolve=>{
    let worker:Worker;
    try{worker=new Worker(new URL('./offlineGraph.worker.ts',import.meta.url),{type:'module'});}catch{resolve(null);return;}
    const finish=(route:GraphRoute|null)=>{clearTimeout(timer);signal?.removeEventListener('abort',cancel);worker.terminate();resolve(route);};
    const cancel=()=>finish(null);
    const timer=setTimeout(cancel,8000);
    worker.onmessage=e=>finish(e.data as GraphRoute|null);
    worker.onerror=cancel;
    signal?.addEventListener('abort',cancel,{once:true});
    if(signal?.aborted){cancel();return;}
    worker.postMessage({graph,points,avoid});
  });
}
